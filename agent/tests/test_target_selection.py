"""Chọn việc: mô hình chọn từ danh sách ứng viên gọn của get_tasks, mã chỉ xác minh.

Hồi quy cho các ca v25 hỏi lại thừa (ED091, ED095, ED106, ED145, ED147, ED148, ED153): người dùng đã nói rõ việc nào mà công cụ
vẫn trả "Có nhiều việc phù hợp". Việc trùng hệt tên: mô hình chọn, mã không đọc câu người dùng. Đề xuất mang peer_ids nên
thẻ để trống ô chọn, và thẻ ghi thêm các trường phân biệt (ngày giờ, thời lượng, nhãn).
"""

import json

import pytest
from langchain_core.messages import AIMessage

from app.schemas import Memory, Task
from app.tools import MAX_FALLBACK, Ctx, openai_tool_schemas, run_tool
from evals.harness import load_cases, run_case
from tests.scripted_model import ScriptedModel

TODAY = "2026-11-22"  # Chủ nhật trong ảnh chụp mẫu


def _case(cid):
    return next(c for c in load_cases(split="development") if c["id"] == cid)


def _calls(*calls):
    return AIMessage("", tool_calls=[{"name": n, "args": a, "id": f"c{i}", "type": "tool_call"} for i, (n, a) in enumerate(calls)])


def _task(snap, tid, **fields):
    return Task.model_validate({"id": tid, "label_id": "viec", "duration": 30, "status": "inbox", **fields})


# ------------------------------------------------------------------ người dùng nói rõ: không hỏi lại


EXPLICIT = [
    ("ED145", "slide thuyết trình nhóm", "propose_schedule", {"task_id": "t3", "date": "2026-11-23", "start": "10:00"}),
    ("ED148", "email đề cương", "propose_schedule", {"task_id": "t2", "date": "2026-11-24", "start": "14:30"}),
    ("ED147", "chương 5 Giải tích", "propose_schedule", {"task_id": "ex0", "date": "2026-11-23", "start": "10:15"}),
    ("ED091", "slide thuyết trình nhóm", "propose_schedule", {"task_id": "t3", "date": "2026-11-23", "start": "08:00"}),
    ("ED095", "slide", "propose_schedule", {"task_id": "t3", "date": "2026-11-23", "start": "08:00"}),
    ("ED106", "ăn với Mai", "propose_schedule", {"task_id": "t24", "date": "2026-11-28", "start": "18:30"}),
    ("ED153", "slide nhóm", "propose_update_task", {"task_id": "t3", "due": ""}),
]


@pytest.mark.parametrize(("cid", "query", "tool", "args"), EXPLICIT, ids=[c[0] for c in EXPLICIT])
async def test_explicit_choice_is_accepted_without_confirmation(cid, query, tool, args):
    model = ScriptedModel(
        [
            _calls(("get_tasks", {"query": query})),
            _calls((tool, {**args, "user_specified": True} if tool != "propose_update_task" else args)),
            AIMessage("Mình đề xuất như thẻ bên dưới."),
        ]
    )
    run = await run_case(model, _case(cid))
    assert not run.tool_failures, run.tool_failures
    assert run.passed, (run.checks, run.ops)


def test_negated_alternative_is_not_ambiguous(snap):
    """ED145: "không phải slide khách hàng" — tên khác nhau thì mô hình chọn, mã không chặn."""
    snap.tasks.append(_task(snap, "ex0", title="Soạn slide cho khách hàng", duration=45))
    ctx = Ctx(snap=snap)
    found = run_tool(ctx, "get_tasks", {"query": "slide"})
    assert {row["id"] for row in found["tasks"]} >= {"t3", "ex0"}
    result = run_tool(ctx, "propose_schedule", {"task_id": "t3", "date": "2026-11-23", "start": "10:00", "user_specified": True})
    assert result["ok"]


# ------------------------------------------------------------------ trùng hệt tên: chữ số người dùng gõ, thẻ ghi trường phân biệt


def _gyms(snap):
    snap.tasks = [
        _task(snap, "tue", title="Tập gym", status="scheduled", date="2026-11-24", start=540, duration=60),
        _task(snap, "thu", title="Tập gym", status="scheduled", date="2026-11-26", start=540, duration=60),
    ]
    return snap


@pytest.mark.parametrize(("tid", "where"), [("tue", "Thứ 3 24/11 09:00"), ("thu", "Thứ 5 26/11 09:00")])
def test_identical_titles_card_names_distinguishing_fields_and_carries_peers(snap, tid, where):
    move = {"task_id": tid, "date": "2026-11-27", "start": "18:00", "user_specified": True}
    ctx = Ctx(snap=_gyms(snap))
    result = run_tool(ctx, "propose_schedule", move)
    assert result["preview"] == f"Dời “Tập gym” ({where} · 60 phút · Công việc) sang Thứ 6 27/11 18:00"
    args = ctx.ops[0].args
    assert (args["original_date"], args["original_start"]) == (ctx.task(tid).date, 540)
    assert args["peer_ids"] == [x for x in ("tue", "thu") if x != tid] and args["pick_unconfirmed"] is True


def test_interchangeable_twins_still_carry_peers(snap):
    snap.tasks = [_task(snap, "a", title="Gọi mẹ"), _task(snap, "b", title="Gọi mẹ")]
    ctx = Ctx(snap=snap)
    assert run_tool(ctx, "propose_schedule", {"task_id": "b", "date": "2026-11-23", "start": "10:00"})["ok"]
    assert ctx.ops[0].args["peer_ids"] == ["a"]


def test_malformed_due_on_a_twin_is_a_tool_error_not_a_crash(snap):
    """Kiểm chọn việc chạy trước khi công cụ kiểm tham số: hạn sai định dạng không được làm hỏng cả lượt."""
    snap.tasks = [_task(snap, "short", title="Gọi mẹ", duration=15), _task(snap, "long", title="Gọi mẹ", duration=30)]
    ctx = Ctx(snap=snap)
    result = run_tool(ctx, "propose_update_task", {"task_id": "short", "due": "thứ 6"})
    assert result["error_code"] == "INVALID_ARGUMENT" and not ctx.ops


def test_every_write_on_a_task_names_its_original_date_and_time(snap):
    snap = _gyms(snap)
    snap.tasks.append(_task(snap, "day", title="Tập gym", status="scheduled", date="2026-11-25", duration=60))
    ctx = Ctx(snap=snap)
    run_tool(ctx, "propose_schedule", {"task_id": "day", "date": "2026-11-25", "start": "07:00", "user_specified": True})
    run_tool(ctx, "propose_complete", {"task_id": "tue"})
    run_tool(ctx, "propose_update_task", {"task_id": "thu", "duration": 90})
    # thẻ ghi đủ trường phân biệt các việc cùng tên
    assert [op.preview for op in ctx.ops] == [
        "Xếp “Tập gym” (Thứ 4 25/11, chưa có giờ · 60 phút · Công việc) vào Thứ 4 25/11 07:00–08:00",
        "Đánh dấu xong “Tập gym” (Thứ 3 24/11 09:00 · 60 phút · Công việc)",
        "Sửa “Tập gym” (Thứ 5 26/11 09:00 · 60 phút · Công việc): thời lượng 90 phút",
    ]
    assert ctx.ops[0].args["original_date"] == "2026-11-25"
    # xong một việc có bản cùng tên: thẻ không tích sẵn; app so lại ngày giờ gốc
    assert ctx.ops[1].risk == "medium" and (ctx.ops[1].args["original_date"], ctx.ops[1].args["original_start"]) == ("2026-11-24", 540)
    ctx = Ctx(snap=snap)
    preview = run_tool(ctx, "propose_update_task", {"task_id": "thu", "discard": "task"})["preview"]
    assert preview == "Xóa “Tập gym” (Thứ 5 26/11 09:00 · 60 phút · Công việc)"
    # việc trong Hộp việc chưa có ngày: không thêm gì sau tên
    snap.tasks = [_task(snap, "inbox", title="Gia hạn thẻ", duration=15)]
    ctx = Ctx(snap=snap)
    preview = run_tool(ctx, "propose_schedule", {"task_id": "inbox", "date": "2026-11-23", "start": "09:00"})["preview"]
    assert preview == "Xếp “Gia hạn thẻ” vào ngày mai 09:00–09:15" and "original_date" not in ctx.ops[0].args


# ------------------------------------------------------------------ cả nhóm ("xếp tất cả slide")


def test_group_request_schedules_every_chosen_task(snap):
    snap.tasks.append(_task(snap, "ex0", title="Soạn slide cho khách hàng", duration=45))
    ctx = Ctx(snap=snap)
    ids = [row["id"] for row in run_tool(ctx, "get_tasks", {"query": "slide"})["tasks"]]
    assert set(ids) == {"t3", "ex0"}
    result = run_tool(ctx, "propose_week_plan", {"task_ids": ids, "date_from": "2026-11-23", "date_to": "2026-11-27"})
    assert sorted(row["id"] for row in result["placed"]) == ["ex0", "t3"]


def test_group_plan_with_identical_titles(snap):
    first = _task(snap, "s1", title="Soạn slide", duration=30)
    snap.tasks = [first, first.model_copy(update={"id": "s2", "duration": 60, "status": "scheduled", "date": "2026-11-24"})]
    plan = {"date_from": "2026-11-23", "date_to": "2026-11-27"}
    ctx = Ctx(snap=snap)
    assert len(run_tool(ctx, "propose_week_plan", {**plan, "task_ids": ["s1", "s2"]})["placed"]) == 2
    # việc có ngày mà chưa có giờ: dòng của kế hoạch tuần cũng ghi ngày đó cạnh tên
    dated = next(op for op in ctx.ops if op.args["task_id"] == "s2")
    assert dated.preview.startswith("Xếp “Soạn slide” (Thứ 3 24/11, chưa có giờ") and dated.args["original_date"] == "2026-11-24"
    assert all(op.args["group"] is True for op in ctx.ops)
    # chọn một trong hai bản cùng tên: mô hình chọn, đề xuất mang peer_ids và group=false
    ctx = Ctx(snap=snap)
    assert [row["id"] for row in run_tool(ctx, "propose_week_plan", {**plan, "task_ids": ["s1"]})["placed"]] == ["s1"]
    assert ctx.ops[0].args["group"] is False and ctx.ops[0].args["peer_ids"] == ["s2"]


async def test_group_request_end_to_end():
    case = {
        "id": "group-slide",
        "group": "tuan",
        "message": "Xếp tất cả slide vào tuần sau",
        "patch": {"add_tasks": [{"id": "ex0", "title": "Soạn slide cho khách hàng", "labelId": "viec", "duration": 45, "status": "inbox"}]},
        "expect": {"ops_count": [2, 2], "ops": [{"type": "schedule", "task_id": "t3"}, {"type": "schedule", "task_id": "ex0"}]},
    }
    model = ScriptedModel(
        [
            _calls(("get_tasks", {"query": "slide"})),
            _calls(("propose_week_plan", {"task_ids": ["t3", "ex0"], "date_from": "2026-11-23", "date_to": "2026-11-27"})),
            AIMessage("Mình đề xuất xếp hai việc slide vào tuần sau."),
        ]
    )
    run = await run_case(model, case)
    assert not run.tool_failures and run.passed, (run.tool_failures, run.checks)


# ------------------------------------------------------------------ get_tasks: ứng viên gọn


def test_unknown_query_returns_bounded_candidates_and_a_note(snap):
    ctx = Ctx(snap=snap)
    result = run_tool(ctx, "get_tasks", {"query": "Mặt Trăng"})
    assert result["count"] == 0 and not result["tasks"]
    candidates = result["candidates"]
    assert 0 < len(candidates) <= MAX_FALLBACK and all(row["status"] != "done" for row in candidates)
    assert candidates[0]["status"] == "inbox"  # việc chưa xếp giờ lên đầu, việc đã qua ngày xuống cuối
    assert result["candidates_total"] > MAX_FALLBACK
    assert "Mặt Trăng" in result["note"] and "hỏi lại" in result["note"] and "Không tự tạo" in result["note"]
    assert not ctx.ops
    assert "candidates" not in run_tool(ctx, "get_tasks", {"query": "Mặt Trăng", "status": "done"})


# ------------------------------------------------------------------ mã lỗi tại nguồn


def test_tool_errors_carry_code_and_retryable(snap):
    ctx = Ctx(snap=snap)

    def code(name, args):
        result = run_tool(ctx, name, args)
        return result.get("error_code"), result.get("retryable")

    assert code("propose_schedule", {"task_id": "t1", "date": "2026-11-23", "strat": "09:00"}) == ("INVALID_ARGUMENT", True)
    assert code("propose_schedule", {"task_id": "nope", "date": "2026-11-23", "start": "09:00"}) == ("NOT_FOUND", True)
    assert code("propose_schedule", {"task_id": "t1", "date": "2026-11-22", "start": "15:15"}) == ("TIME_CONFLICT", True)
    assert code("propose_schedule", {"task_id": "t2", "date": "2026-11-24", "start": "23:50"}) == ("INVALID_ARGUMENT", True)
    assert run_tool(ctx, "propose_schedule", {"task_id": "t1", "date": "2026-11-23", "start": "09:00"})["ok"]
    assert code("propose_complete", {"task_id": "t1"}) == ("DUPLICATE", False)  # khác loại với bản nháp đang có
    assert code("propose_add_task", {"title": "Gia hạn thẻ thư viện"}) == ("DUPLICATE", True)  # đổi sang propose_schedule
    assert code("propose_complete", {"task_id": "t22"}) == ("DUPLICATE", False)  # đã xong rồi
    assert code("propose_schedule", {"task_id": "t30", "date": "2026-11-24", "start": "19:00"}) == ("DUPLICATE", False)
    assert code("propose_schedule", {"task_id": "t22", "date": "2026-11-23", "start": "09:00"}) == ("TOOL_REJECTED", False)
    assert code("propose_update_task", {"task_id": "t4", "duration": 60}) == ("DUPLICATE", False)  # không đổi gì
    assert code("propose_schedule", {"task_id": "t4", "date": "2026-11-23", "start": "15:00", "user_specified": "x"}) == (
        "INVALID_ARGUMENT",
        True,
    )


def test_terminal_memory_errors_stop_retries(snap):
    said = "Từ giờ đừng xếp việc sau 22 giờ"
    snap.memories = [Memory(id="m1", text=said)]
    ctx = Ctx(snap=snap)
    error = run_tool(ctx, "propose_remember", {"text": said})
    assert (error["error_code"], error["retryable"]) == ("DUPLICATE", False), error
    assert run_tool(ctx, "propose_forget", {"memory_id": "nope"})["error_code"] == "NOT_FOUND"


def test_tool_schemas_have_no_retrieval_ablation():
    text = json.dumps(openai_tool_schemas(), ensure_ascii=False)
    assert "simple_search" not in text and "suggestions" not in text


def test_old_clients_get_pick_unconfirmed_except_for_a_whole_group():
    """App trước v35 chỉ để trống ô chọn khi có pick_unconfirmed: máy chủ gửi kèm peer_ids, trừ khi chọn cả nhóm cùng tên."""
    from app.tools import twin_flags

    assert twin_flags([], False) == {}
    assert twin_flags(["b"], False) == {"peer_ids": ["b"], "pick_unconfirmed": True}
    assert twin_flags(["b"], True) == {"peer_ids": ["b"]}


def test_one_session_of_a_series_reaches_the_card_unticked():
    """Model chọn một buổi của việc lặp: các buổi khác đi kèm peer_ids nên thẻ để trống ô chọn, người dùng xem đúng ngày rồi tích.
    Bước kiểm cuối tính lại đúng tập này. Kết quả tìm việc (get_tasks) không gom các buổi của cùng chuỗi."""
    from app.guard import guard_ops
    from app.tools import peers

    from .test_v20_series_update import snapshot

    snap = snapshot()
    ctx = Ctx(snap=snap)
    move = {"task_id": "rp-run:2026-11-24", "date": "2026-11-25", "start": "07:00", "user_specified": True}
    assert run_tool(ctx, "propose_schedule", move)["ok"]
    args = ctx.ops[0].args
    assert {"rp-run:2026-11-28", "rp-run:2026-12-01"} <= set(args["peer_ids"]) and args["pick_unconfirmed"] is True
    assert "rp-run:2026-11-24" not in args["peer_ids"]
    kept, _ = guard_ops(snap, ctx.ops)
    assert kept[0].args["peer_ids"] == args["peer_ids"] and kept[0].args["pick_unconfirmed"] is True
    assert peers(ctx, ctx.task("rp-run:2026-11-24")) == []  # tìm việc: buổi cùng chuỗi không phải việc cùng tên


def test_moving_all_missed_tasks_ignores_future_twins(snap):
    """Dời một loạt việc lỡ: bản cùng tên còn ở phía trước không khiến thẻ hỏi lại; lỡ hai bản mà chỉ dời một thì có."""
    base = _task(snap, "s1", title="Viết báo cáo tuần", duration=60)
    late = {"status": "scheduled", "date": "2026-11-18", "start": 540}
    m1 = base.model_copy(update=late)
    other = base.model_copy(update={**late, "id": "x1", "title": "Đi chợ", "start": 660})
    ahead = base.model_copy(update={**late, "id": "s2", "date": "2026-11-26"})
    plan = {"date_from": "2026-11-23", "date_to": "2026-11-27", "task_ids": ["s1", "x1"]}
    snap.tasks = [m1, other, ahead]
    ctx = Ctx(snap=snap)
    run_tool(ctx, "propose_week_plan", plan)
    op = next(o for o in ctx.ops if o.args["task_id"] == "s1")
    assert op.args["group"] is True and op.args["peer_ids"] == ["s2"] and "pick_unconfirmed" not in op.args
    snap.tasks = [m1, other, ahead.model_copy(update={"date": "2026-11-19"})]
    ctx = Ctx(snap=snap)
    run_tool(ctx, "propose_week_plan", plan)
    assert next(o for o in ctx.ops if o.args["task_id"] == "s1").args["group"] is False
