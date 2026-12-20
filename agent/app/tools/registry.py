"""Danh sách công cụ, chạy một lời gọi công cụ (run_tool) và mô tả công cụ gửi cho mô hình."""

from __future__ import annotations

import inspect
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

from pydantic import BaseModel, ValidationError

from ..schemas import Op
from .base import Ctx, norm, tool_error
from .finalize import FinalPlanArgs, WithdrawArgs, finalize_plan, withdraw_pending
from .read import (
    EmptyArgs,
    FindFreeSlotsArgs,
    GetCalendarArgs,
    GetDayBriefArgs,
    GetTasksArgs,
    ResolveWhenArgs,
    StatsArgs,
    find_free_slots_tool,
    get_calendar,
    get_day_brief,
    get_focus_stats,
    get_goals,
    get_habits,
    get_tasks,
    resolve_when_tool,
)
from .remember import ProposeForgetArgs, ProposeRememberArgs, propose_forget, propose_remember
from .selection import destination_of, plan_group, target_error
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
    ProposeMoveArgs,
    ProposeScheduleArgs,
    ProposeUpdateTaskArgs,
    propose_add_task,
    propose_complete,
    propose_move,
    propose_schedule,
    propose_update_task,
)
from .week import MissedArgs, WeekLoadArgs, WeekPlanArgs, get_missed, get_week_load, propose_week_plan

# ------------------------------------------------------------------ đăng ký


@dataclass(frozen=True)
class ToolSpec:
    name: str
    args: type[BaseModel]
    fn: Callable[[Ctx, Any], dict[str, Any]]
    writes: bool = False


TOOLS: list[ToolSpec] = [
    ToolSpec("get_tasks", GetTasksArgs, get_tasks),
    ToolSpec("get_calendar", GetCalendarArgs, get_calendar),
    ToolSpec("get_day_brief", GetDayBriefArgs, get_day_brief),
    ToolSpec("find_free_slots", FindFreeSlotsArgs, find_free_slots_tool),
    ToolSpec("get_focus_stats", StatsArgs, get_focus_stats),
    ToolSpec("get_habits", EmptyArgs, get_habits),
    ToolSpec("get_goals", EmptyArgs, get_goals),
    ToolSpec("resolve_when", ResolveWhenArgs, resolve_when_tool),
    ToolSpec("propose_schedule", ProposeScheduleArgs, propose_schedule, True),
    ToolSpec("propose_move", ProposeMoveArgs, propose_move, True),
    ToolSpec("propose_add_series", AddSeriesArgs, propose_add_series, True),
    ToolSpec("propose_move_series", MoveSeriesArgs, propose_move_series, True),
    ToolSpec("propose_reschedule_series", RescheduleSeriesArgs, propose_reschedule_series, True),
    ToolSpec("propose_update_series", UpdateSeriesArgs, propose_update_series, True),
    ToolSpec("propose_add_task", ProposeAddTaskArgs, propose_add_task, True),
    ToolSpec("propose_complete", ProposeCompleteArgs, propose_complete, True),
    ToolSpec("propose_update_task", ProposeUpdateTaskArgs, propose_update_task, True),
    ToolSpec("propose_remember", ProposeRememberArgs, propose_remember, True),
    ToolSpec("propose_forget", ProposeForgetArgs, propose_forget, True),
    ToolSpec("finalize_plan", FinalPlanArgs, finalize_plan),
    ToolSpec("withdraw_pending", WithdrawArgs, withdraw_pending),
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


_TARGET_TOOLS = {
    "propose_schedule": "schedule",
    "propose_move": "move",
    "propose_complete": "complete",
    "propose_update_task": "update_task",
}


def _target_check(ctx: Ctx, name: str, args: Any) -> dict[str, Any] | None:
    """Chốt chặn chung cho mọi công cụ ghi nhắm một việc có sẵn (bất biến 1 và 3); guard_ops phát lại đúng kiểm tra này."""
    if name in _TARGET_TOOLS:
        kind = _TARGET_TOOLS[name]
        evidence = args.evidence.model_dump(exclude_none=True) if args.evidence else None
        return target_error(ctx, kind, args.task_id, evidence, destination=destination_of(kind, args.model_dump()))
    if name == "propose_week_plan" and args.task_ids:
        chosen = set(args.task_ids)
        evidence = {k: v.model_dump(exclude_none=True) for k, v in (args.evidence or {}).items()}
        for tid in dict.fromkeys(args.task_ids):
            if (t := ctx.task(tid)) and (err := target_error(ctx, "plan", tid, evidence.get(tid), plan_group(ctx, t, chosen))):
                return err | {"task_id": tid}
    return None


# Gọi lại cùng loại đề xuất cho cùng một việc trong lượt là mô hình đổi ý: bản mới thay bản nháp cũ (khác loại thì vẫn từ chối,
# vì "dời và đổi thời lượng" là hai thay đổi khác nhau).
_SAME_DRAFT_KINDS = {
    "propose_schedule": ("schedule", "move"),
    "propose_move": ("schedule", "move"),
    "propose_complete": ("complete",),
    "propose_update_task": ("update_task",),
}


def _merged_update(ctx: Ctx, spec: ToolSpec, args: BaseModel) -> BaseModel:
    """Sửa cùng một việc lần nữa trong lượt ("90 phút" rồi "hạn thứ 6"): gộp với bản nháp sửa trước, trường mới thắng khi trùng,
    để bản thay thế không làm mất thay đổi cũ."""
    task_id = getattr(args, "task_id", None)
    prior = next((op for op in ctx.ops if op.type == "update_task" and op.args.get("task_id") == task_id), None)
    if not prior:
        return args
    fields = spec.args.model_fields.keys() - {"evidence"}
    try:
        return spec.args.model_validate({k: v for k, v in prior.args.items() if k in fields} | args.model_dump(exclude_unset=True))
    except ValidationError:
        return args


def _take_earlier_drafts(ctx: Ctx, name: str, args: BaseModel) -> list[tuple[int, Op]]:
    """Gỡ (và trả về, kèm vị trí) bản nháp cũ mà lời gọi này sẽ thay."""
    if name == "propose_add_task":
        key, day, start = norm(getattr(args, "title", "") or ""), getattr(args, "date", None), getattr(args, "start", None)
        hit = lambda op: (  # noqa: E731
            op.type == "add_task"
            and op.args.get("date") == day
            and op.args.get("start") == start
            and norm(op.args.get("title") or "") == key
        )
    elif kinds := _SAME_DRAFT_KINDS.get(name):
        task_id = getattr(args, "task_id", None)
        if any(op.args.get("task_id") == task_id and op.type not in kinds for op in ctx.ops):
            return []
        hit = lambda op: op.type in kinds and op.args.get("task_id") == task_id  # noqa: E731
    else:
        return []
    taken = [(i, op) for i, op in enumerate(ctx.ops) if hit(op)]
    for i, _ in reversed(taken):
        del ctx.ops[i]
    return taken


def run_tool(ctx: Ctx, name: str, raw_args: dict[str, Any]) -> dict[str, Any]:
    spec = BY_NAME.get(name)
    if not spec:
        return tool_error("INVALID_ARGUMENT", f"Không có công cụ {name}.")
    # Older timetable callers attach this flag to explicit series times, which are always user-selected.
    if name in ("propose_add_series", "propose_move_series") and raw_args.get("user_specified") is True:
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
    missing = ctx.snap.incomplete_calendar_dates
    if ctx.snap.incomplete_calendar or missing:
        if name in ("get_calendar", "get_day_brief", "find_free_slots", "get_week_load", "propose_week_plan"):
            day = getattr(args, "date", None)
            if name in ("get_calendar", "get_week_load", "propose_week_plan"):
                try:
                    start = date.fromisoformat(args.date_from)
                    length = args.days if name == "get_week_load" else (date.fromisoformat(args.date_to) - start).days + 1
                    days = [(start + timedelta(days=i)).isoformat() for i in range(min(14, length))]
                except ValueError:
                    days = []
            else:
                days = [day]
            if any(d not in ctx.snap.covered_dates and (ctx.snap.incomplete_calendar or d in missing) for d in days):
                return tool_error("TOOL_REJECTED", "Dữ liệu lịch trong phạm vi này chưa đầy đủ. Chưa thể xác nhận giờ trống.")
        if name in ("propose_add_series", "propose_move_series", "propose_reschedule_series") or (
            name == "propose_update_series" and not (args.stop or args.skip_dates)
        ):
            return tool_error("TOOL_REJECTED", "Ảnh chụp thiếu một phần lịch. Chưa thể xác minh toàn bộ phương án nhiều ngày.")
    if err := _target_check(ctx, name, args):
        return err
    if name == "propose_update_task":
        args = _merged_update(ctx, spec, args)
    earlier = _take_earlier_drafts(ctx, name, args)
    result = spec.fn(ctx, args)
    if earlier:
        if "error" in result:
            for index, op in earlier:  # đề xuất mới không thành: giữ nguyên bản nháp cũ
                ctx.ops.insert(index, op)
        else:
            result["replaced"] = [op.id for _, op in earlier]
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


TOOLS += [
    ToolSpec("get_week_load", WeekLoadArgs, get_week_load),
    ToolSpec("get_missed", MissedArgs, get_missed),
    ToolSpec("propose_week_plan", WeekPlanArgs, propose_week_plan, True),
]
BY_NAME.update({t.name: t for t in TOOLS})
