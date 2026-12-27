"""Danh sách công cụ, chạy một lời gọi công cụ (run_tool) và mô tả công cụ gửi cho mô hình."""

from __future__ import annotations

import inspect
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

from pydantic import BaseModel, ValidationError

from ..schemas import Op
from .base import MAX_OPS, Ctx, tool_error
from .common import OWN_DRAFTS_NOTE, duplicate_draft, own_drafts_in_the_way
from .read import (
    FindFreeSlotsArgs,
    GetCalendarArgs,
    GetDayBriefArgs,
    GetTasksArgs,
    find_free_slots_tool,
    get_calendar,
    get_day_brief,
    get_tasks,
)
from .remember import ProposeForgetArgs, ProposeRememberArgs, propose_forget, propose_remember
from .review import ReviewArgs, get_review
from .series import (
    AddSeriesArgs,
    MoveSeriesArgs,
    RescheduleSeriesArgs,
    UpdateSeriesArgs,
    propose_add_series,
    propose_move_series,
    propose_reschedule_series,
    propose_update_series,
)
from .tasks import (
    ProposeAddTaskArgs,
    ProposeCompleteArgs,
    ProposeScheduleArgs,
    ProposeUpdateTaskArgs,
    mergeable_draft,
    propose_add_task,
    propose_complete,
    propose_schedule,
    propose_update_task,
)
from .week import MissedArgs, WeekLoadArgs, WeekPlanArgs, get_missed, get_week_load, propose_week_plan
from .when import ResolveWhenArgs, resolve_when_tool
from .withdraw import WithdrawArgs, withdraw_pending

# ------------------------------------------------------------------ đăng ký


@dataclass(frozen=True)
class ToolSpec:
    name: str
    args: type[BaseModel]
    fn: Callable[[Ctx, Any], dict[str, Any]]


TOOLS: list[ToolSpec] = [
    ToolSpec("get_tasks", GetTasksArgs, get_tasks),
    ToolSpec("get_calendar", GetCalendarArgs, get_calendar),
    ToolSpec("get_day_brief", GetDayBriefArgs, get_day_brief),
    ToolSpec("find_free_slots", FindFreeSlotsArgs, find_free_slots_tool),
    ToolSpec("get_review", ReviewArgs, get_review),
    ToolSpec("resolve_when", ResolveWhenArgs, resolve_when_tool),
    ToolSpec("propose_schedule", ProposeScheduleArgs, propose_schedule),
    ToolSpec("propose_add_series", AddSeriesArgs, propose_add_series),
    ToolSpec("propose_move_series", MoveSeriesArgs, propose_move_series),
    ToolSpec("propose_reschedule_series", RescheduleSeriesArgs, propose_reschedule_series),
    ToolSpec("propose_update_series", UpdateSeriesArgs, propose_update_series),
    ToolSpec("propose_add_task", ProposeAddTaskArgs, propose_add_task),
    ToolSpec("propose_complete", ProposeCompleteArgs, propose_complete),
    ToolSpec("propose_update_task", ProposeUpdateTaskArgs, propose_update_task),
    ToolSpec("propose_remember", ProposeRememberArgs, propose_remember),
    ToolSpec("propose_forget", ProposeForgetArgs, propose_forget),
    ToolSpec("withdraw_pending", WithdrawArgs, withdraw_pending),
    ToolSpec("get_week_load", WeekLoadArgs, get_week_load),
    ToolSpec("get_missed", MissedArgs, get_missed),
    ToolSpec("propose_week_plan", WeekPlanArgs, propose_week_plan),
]
BY_NAME = {t.name: t for t in TOOLS}


def _drop_empty(model: type[BaseModel], raw: dict[str, Any]) -> dict[str, Any]:
    """Bỏ các tham số TÙY CHỌN model gửi kèm mà để trống (null, "", [], {}): model hay điền đủ mọi ô của lược đồ bằng giá trị
    rỗng, như skip_dates=[] khi chỉ muốn dừng chuỗi, và một ô rỗng không được coi là một yêu cầu. Chuỗi rỗng giữ nguyên ở ô mà
    mô tả nói '' có nghĩa (bỏ ngày kết thúc, bỏ hạn). Tham số bắt buộc giữ nguyên để lỗi kiểm tra vẫn nói đúng ô sai."""
    out: dict[str, Any] = {}
    for key, value in raw.items():
        field = model.model_fields.get(key)
        if field is not None and not field.is_required():
            if value is None or (isinstance(value, (list, dict)) and not value):
                continue
            if isinstance(value, str) and not value.strip() and "''" not in (field.description or ""):
                continue
        out[key] = value
    return out


# Gọi lại cho cùng một việc trong lượt: bản mới thay bản nháp cũ. Xếp, dời và sửa trường là các phần của CÙNG một thay đổi
# ("dời sang thứ 6, kéo dài 2 tiếng, hạn thứ 7"), nên công cụ gộp phần còn đúng của bản cũ (ctx.earlier) vào bản mới, gọi theo
# thứ tự nào cũng được. Thao tác trái nhau (xếp giờ và xóa, bỏ giờ, chuyển Để sau, đánh dấu xong) thì vẫn từ chối.
_SAME_DRAFT_KINDS = {
    "propose_schedule": ("schedule", "move", "update_task"),
    "propose_complete": ("complete",),
    "propose_update_task": ("update_task", "schedule", "move"),
}


def _removal(a: Any) -> str | None:
    """Thao tác gỡ việc khỏi chỗ đang có: xóa, bỏ giờ, hay chuyển Để sau / Hộp việc."""
    return next((k for k in ("discard", "clear_time", "status") if (a.get(k) if isinstance(a, dict) else getattr(a, k, None))), None)


def _opposed(prior: Op, args: BaseModel) -> bool:
    """Bản sửa trước và lời gọi này không cùng nằm trong một đề xuất được (xóa với sửa trường, Để sau với bỏ giờ): lời gọi này bị
    từ chối kèm tên bản nháp, thay vì trộn hai bên thành một yêu cầu không ai nói."""
    old, new = _removal(prior.args), _removal(args)
    return old != new and ("discard" in (old, new) or None not in (old, new))


def _prior_update(ctx: Ctx, args: BaseModel) -> Op | None:
    task_id = getattr(args, "task_id", None)
    return next((op for op in ctx.ops if op.type == "update_task" and op.args.get("task_id") == task_id), None)


def _merged_update(ctx: Ctx, spec: ToolSpec, args: BaseModel) -> BaseModel:
    """Sửa cùng một việc lần nữa trong lượt ("90 phút" rồi "hạn thứ 6"): gộp với bản nháp sửa trước, trường mới thắng khi trùng,
    để bản thay thế không làm mất thay đổi cũ."""
    prior = _prior_update(ctx, args)
    if not prior or _opposed(prior, args):
        return args
    fields = spec.args.model_fields.keys()
    try:
        return spec.args.model_validate({k: v for k, v in prior.args.items() if k in fields} | args.model_dump(exclude_unset=True))
    except ValidationError:
        return args


def _series_kind(a: dict[str, Any]) -> str:
    return "stop" if a.get("stop") else "skip" if a.get("skip_dates") else "edit"


def _same_series_update(ctx: Ctx, args: UpdateSeriesArgs) -> Op | None:
    """Bản nháp sửa cùng chuỗi, cùng kiểu (sửa trường, nghỉ thêm ngày, dừng) và cùng mốc: lời gọi này gộp vào đó."""
    prior = next((op for op in ctx.ops if op.type == "update_series" and op.args.get("series_id") == args.series_id), None)
    if not prior or _series_kind(prior.args) != _series_kind(args.model_dump()):
        return None
    if _series_kind(prior.args) == "edit" and args.from_date and args.from_date != prior.args["from_date"]:
        return None  # hai mốc khác nhau: gộp thì đổi mất ngày bắt đầu của phần trước
    return prior


def _merged_series(ctx: Ctx, args: UpdateSeriesArgs) -> UpdateSeriesArgs:
    """Đổi tên rồi đổi độ dài, hay nghỉ thêm một ngày: một đề xuất đủ mọi phần, vì app chỉ áp một thay đổi cho mỗi chuỗi."""
    prior = _same_series_update(ctx, args)
    if not prior or _series_kind(prior.args) == "stop":
        return args
    if _series_kind(prior.args) == "skip":
        return args.model_copy(update={"skip_dates": [*prior.args["skip_dates"], *(args.skip_dates or [])]})
    keys = ("from_date", "title", "duration", "label_id", "until", "remind_before")
    return args.model_copy(
        update={k: prior.args[k] for k in keys if k in prior.args} | {k: getattr(args, k) for k in keys if getattr(args, k) is not None}
    )


def _take_earlier_drafts(ctx: Ctx, name: str, args: BaseModel) -> list[tuple[int, Op]]:
    """Gỡ (và trả về, kèm vị trí) bản nháp cũ mà lời gọi này sẽ thay."""
    if isinstance(args, ProposeAddTaskArgs):
        same = duplicate_draft(ctx, args.title, args.date, args.start)
        hit = lambda op: op is same  # noqa: E731
    elif isinstance(args, UpdateSeriesArgs):
        same = _same_series_update(ctx, args)
        hit = lambda op: op is same  # noqa: E731
    elif kinds := _SAME_DRAFT_KINDS.get(name):
        task_id = getattr(args, "task_id", None)
        same_task = [op for op in ctx.ops if op.args.get("task_id") == task_id]
        if any(op.type not in kinds for op in same_task):
            return []
        if name == "propose_update_task" and (prior := _prior_update(ctx, args)) and _opposed(prior, args):
            return []
        placing = name == "propose_schedule" or any(op.type in ("schedule", "move") for op in same_task)
        removing = any(getattr(args, k, None) for k in ("status", "clear_time", "discard"))
        if placing and (removing or not all(map(mergeable_draft, same_task))):
            return []
        hit = lambda op: op.type in kinds and op.args.get("task_id") == task_id  # noqa: E731
    else:
        return []
    taken = [(i, op) for i, op in enumerate(ctx.ops) if hit(op)]
    for i, _ in reversed(taken):
        del ctx.ops[i]
    return taken


def _incomplete_calendar_error(ctx: Ctx, name: str, args: Any) -> dict[str, Any] | None:
    """Ảnh chụp thiếu lịch ở những ngày công cụ cần: từ chối, thay vì báo trống một ngày chưa thấy hết."""
    missing = ctx.snap.incomplete_calendar_dates
    if not (ctx.snap.incomplete_calendar or missing):
        return None
    if name in ("get_calendar", "get_week_load", "propose_week_plan") or (name == "find_free_slots" and args.date_to):
        try:
            start = date.fromisoformat(args.date if name == "find_free_slots" else args.date_from)
            length = args.days if name == "get_week_load" else (date.fromisoformat(args.date_to) - start).days + 1
            days = [(start + timedelta(days=i)).isoformat() for i in range(min(14, length))]
        except ValueError:
            days = []  # công cụ tự báo ngày sai
    else:
        days = [args.date] if name in ("get_day_brief", "find_free_slots") else []
    if any(d not in ctx.snap.covered_dates and (ctx.snap.incomplete_calendar or d in missing) for d in days):
        return tool_error("TOOL_REJECTED", "Dữ liệu lịch trong phạm vi này chưa đầy đủ. Chưa thể xác nhận giờ trống.")
    if name in ("propose_add_series", "propose_move_series", "propose_reschedule_series") or (
        name == "propose_update_series" and not (args.stop or args.skip_dates)
    ):
        return tool_error("TOOL_REJECTED", "Ảnh chụp thiếu một phần lịch. Chưa thể xác minh toàn bộ phương án nhiều ngày.")
    return None


FULL_CARD = (
    "Thẻ đã đủ {n} đề xuất của một lượt nên phần này CHƯA được thêm. Đừng gọi thêm công cụ đề xuất: nói rõ tên các phần còn lại, "
    "mời người dùng duyệt thẻ rồi nhắn tiếp."
)


def run_tool(ctx: Ctx, name: str, raw_args: dict[str, Any]) -> dict[str, Any]:
    """Kiểm tham số rồi chạy một công cụ. Mọi lỗi trả về dưới dạng dữ liệu để mô hình tự sửa, không ném ra ngoài."""
    spec = BY_NAME.get(name)
    if not spec:
        return tool_error("INVALID_ARGUMENT", f"Không có công cụ {name}.")
    # dời chuỗi không có cờ này: bỏ qua thay vì báo lỗi
    if name == "propose_move_series" and raw_args.get("user_specified") is True:
        raw_args = {k: v for k, v in raw_args.items() if k != "user_specified"}
    unknown = set(raw_args) - spec.args.model_fields.keys()
    if unknown:
        return tool_error("INVALID_ARGUMENT", "Tham số không hợp lệ: " + ", ".join(sorted(unknown)) + ". Đối chiếu tên trường rồi gọi lại.")
    try:
        args = spec.args.model_validate(_drop_empty(spec.args, raw_args or {}))
    except ValidationError as e:
        return tool_error(
            "INVALID_ARGUMENT", "Tham số không hợp lệ: " + "; ".join(f"{'.'.join(map(str, x['loc']))}: {x['msg']}" for x in e.errors())
        )
    if err := _incomplete_calendar_error(ctx, name, args):
        return err
    if name == "propose_update_task":
        args = _merged_update(ctx, spec, args)
    elif isinstance(args, UpdateSeriesArgs):
        args = _merged_series(ctx, args)
    earlier = _take_earlier_drafts(ctx, name, args)
    ctx.earlier = earlier[0][1] if earlier else None
    drafts = list(ctx.ops)
    try:
        result = spec.fn(ctx, args)
    finally:
        ctx.earlier = None
    if len(ctx.ops) > MAX_OPS:
        ctx.ops[:] = drafts
        result = tool_error("TOOL_REJECTED", FULL_CARD.format(n=MAX_OPS), retry=False)
    if earlier:
        if result.get("unchanged") and not result.get("kept_draft"):
            # người dùng đổi ý về đúng như hiện tại: bản nháp cũ không còn đúng ý, bỏ khỏi thẻ
            old = ", ".join(op.id for _, op in earlier)
            note = f"Về lại đúng như hiện tại nên đã bỏ bản nháp {old}; không còn đề xuất nào cho phần này. Nói rõ là giữ nguyên."
            result = {"ok": True, "removed": [op.id for _, op in earlier], "note": note}
        elif "error" in result:
            for index, op in earlier:  # đề xuất mới không thành: giữ nguyên bản nháp cũ
                ctx.ops.insert(index, op)
        else:
            result["replaced"] = [op.id for _, op in earlier]
    placed = next((op for op in ctx.ops if op.id == result.get("op_id")), None)
    if placed and placed.args.get("user_specified") and (mine := own_drafts_in_the_way(ctx, placed)):
        result |= {"own_drafts_in_the_way": mine, "own_drafts_note": OWN_DRAFTS_NOTE}
    if "error" in result and "error_code" not in result:
        result |= {"error_code": "TOOL_REJECTED", "retryable": True}
    if ctx.snap.omitted.get("tasks") and name in ("get_tasks", "get_calendar", "get_missed", "get_day_brief"):
        result["coverage_note"] = (
            "Danh sách có thể thiếu việc do giới hạn ảnh chụp. Không kết luận không có việc từ danh sách rỗng; hỏi ngày cụ thể."
        )
    return result


def _lean(node: Any, defs: dict[str, Any] | None) -> Any:
    """Bỏ phương án null (tham số tùy chọn cứ bỏ trống; _drop_empty bỏ null) và, khi có defs, chép thẳng định nghĩa con."""
    if isinstance(node, list):
        return [_lean(v, defs) for v in node]
    if not isinstance(node, dict):
        return node
    if defs is not None and "$ref" in node:
        return _lean({k: v for k, v in defs[node["$ref"].rsplit("/", 1)[-1]].items() if k != "title"}, defs)
    out: dict[str, Any] = {}
    for key, value in node.items():
        if (key == "$defs" and defs is not None) or (key == "default" and value is None):
            continue
        if key == "anyOf":
            options = [o for o in value if o != {"type": "null"}]
            if len(options) == 1:
                out.update(_lean(options[0], defs))
                continue
            value = options
        out[key] = _lean(value, defs)
    return out


def openai_tool_schemas() -> list[dict[str, Any]]:
    """Định nghĩa công cụ theo định dạng function calling."""
    out = []
    for t in TOOLS:
        schema = t.args.model_json_schema()
        schema = _lean(schema, schema.get("$defs", {}))
        schema.pop("title", None)
        # "title" của từng tham số chỉ lặp lại tên tham số: bỏ cho gọn phần đầu lời gọi (được đệm nhưng vẫn tính token)
        for prop in schema.get("properties", {}).values():
            prop.pop("title", None)
            if prop.get("default") is None:
                prop.pop("default", None)
        desc = inspect.cleandoc(t.args.__doc__ or t.name)
        schema.pop("description", None)
        out.append({"type": "function", "function": {"name": t.name, "description": desc, "parameters": schema, "strict": False}})
    return out
