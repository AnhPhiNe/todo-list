"""Chọn việc: mô hình chọn từ danh sách ứng viên gọn của get_tasks, mã chỉ xác minh.

Hồi quy cho các ca v25 hỏi lại thừa (ED091, ED095, ED106, ED145, ED147, ED148, ED153): người dùng đã nói rõ việc nào mà công cụ
vẫn trả "Có nhiều việc phù hợp". Việc trùng hệt tên cũng do mô hình chọn: mã không đoán theo chữ trong câu, còn thẻ duyệt ghi
ngày giờ gốc của việc được chọn để người dùng nhận ra chọn sai.
"""

import json

import pytest
from langchain_core.messages import AIMessage

from app.llm import ScriptedModel
from app.schemas import Memory, Task
from app.tools import MAX_FALLBACK, Ctx, openai_tool_schemas, run_tool
from evals.harness import load_cases, run_case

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
    ("ED106", "ăn với Mai", "propose_move", {"task_id": "t24", "date": "2026-11-28", "start": "18:30"}),
    ("ED153", "slide nhóm", "propose_update_task", {"task_id": "t3", "due": ""}),
]


@pytest.mark.parametrize(("cid", "query", "tool", "args"), EXPLICIT, ids=[c[0] for c in EXPLICIT])
async def test_explicit_choice_is_accepted_without_confirmation(cid, query, tool, args):
    model = ScriptedModel(
        [
            _calls(("get_tasks", {"query": query})),
            _calls((tool, {**args, "user_specified": True} if tool != "propose_update_task" else args)),
            _calls(("finalize_plan", {"ready_ids": ["op1"]})),
        ]
    )
    run = await run_case(model, _case(cid))
    assert not run.tool_failures, run.tool_failures
    assert run.passed, (run.checks, run.ops)


def test_negated_alternative_is_not_ambiguous(snap):
    """ED145: "không phải slide khách hàng" — tên khác nhau thì mô hình chọn, mã không chặn."""
    snap.tasks.append(_task(snap, "ex0", title="Soạn slide cho khách hàng", duration=45))
    ctx = Ctx(snap=snap, user_message="Xếp phần slide thuyết trình nhóm vào 10h mai, không phải slide khách hàng.")
    found = run_tool(ctx, "get_tasks", {"query": "slide"})
    assert {row["id"] for row in found["tasks"]} >= {"t3", "ex0"}
    result = run_tool(ctx, "propose_schedule", {"task_id": "t3", "date": "2026-11-23", "start": "10:00", "user_specified": True})
    assert result["ok"]


# ------------------------------------------------------------------ trùng hệt tên: mô hình chọn, thẻ ghi ngày giờ gốc


def _gyms(snap):
    snap.tasks = [
        _task(snap, "tue", title="Tập gym", status="scheduled", date="2026-11-24", start=540, duration=60),
        _task(snap, "thu", title="Tập gym", status="scheduled", date="2026-11-26", start=540, duration=60),
    ]
    return snap


@pytest.mark.parametrize(("tid", "where"), [("tue", "Thứ 3 24/11 09:00"), ("thu", "Thứ 5 26/11 09:00")])
def test_identical_titles_are_chosen_by_the_model_and_named_with_their_original_time(snap, tid, where):
    ctx = Ctx(snap=_gyms(snap), user_message="Dời buổi tập gym sang 18h nhé")
    result = run_tool(ctx, "propose_move", {"task_id": tid, "date": "2026-11-27", "start": "18:00", "user_specified": True})
    assert result["preview"] == f"Dời “Tập gym” ({where}) sang Thứ 6 27/11 18:00"
    assert (ctx.ops[0].args["original_date"], ctx.ops[0].args["original_start"]) == (ctx.task(tid).date, 540)


def test_every_write_on_a_task_names_its_original_date_and_time(snap):
    snap = _gyms(snap)
    snap.tasks.append(_task(snap, "day", title="Tập gym", status="scheduled", date="2026-11-25", duration=60))
    ctx = Ctx(snap=snap)
    run_tool(ctx, "propose_schedule", {"task_id": "day", "date": "2026-11-25", "start": "07:00", "user_specified": True})
    run_tool(ctx, "propose_complete", {"task_id": "tue"})
    run_tool(ctx, "propose_update_task", {"task_id": "thu", "duration": 90})
    assert [op.preview for op in ctx.ops] == [
        "Xếp “Tập gym” (Thứ 4 25/11, chưa có giờ) vào Thứ 4 25/11 07:00–08:00",
        "Đánh dấu xong “Tập gym” (Thứ 3 24/11 09:00)",
        "Sửa “Tập gym” (Thứ 5 26/11 09:00): thời lượng 90 phút",
    ]
    assert ctx.ops[0].args["original_date"] == "2026-11-25"
    ctx = Ctx(snap=snap)
    assert run_tool(ctx, "propose_update_task", {"task_id": "thu", "discard": "task"})["preview"] == "Xóa “Tập gym” (Thứ 5 26/11 09:00)"
    # việc trong Hộp việc chưa có ngày: không thêm gì sau tên
    snap.tasks = [_task(snap, "inbox", title="Gia hạn thẻ", duration=15)]
    ctx = Ctx(snap=snap)
    preview = run_tool(ctx, "propose_schedule", {"task_id": "inbox", "date": "2026-11-23", "start": "09:00"})["preview"]
    assert preview == "Xếp “Gia hạn thẻ” vào ngày mai 09:00–09:15" and "original_date" not in ctx.ops[0].args


# ------------------------------------------------------------------ cả nhóm ("xếp tất cả slide")


def test_group_request_schedules_every_chosen_task(snap):
    snap.tasks.append(_task(snap, "ex0", title="Soạn slide cho khách hàng", duration=45))
    ctx = Ctx(snap=snap, user_message="Xếp tất cả slide vào tuần sau")
    ids = [row["id"] for row in run_tool(ctx, "get_tasks", {"query": "slide"})["tasks"]]
    assert set(ids) == {"t3", "ex0"}
    result = run_tool(ctx, "propose_week_plan", {"task_ids": ids, "date_from": "2026-11-23", "date_to": "2026-11-27"})
    assert sorted(row["id"] for row in result["placed"]) == ["ex0", "t3"]


def test_group_plan_with_identical_titles(snap):
    first = _task(snap, "s1", title="Soạn slide", duration=30)
    snap.tasks = [first, first.model_copy(update={"id": "s2", "duration": 60, "status": "scheduled", "date": "2026-11-24"})]
    plan = {"date_from": "2026-11-23", "date_to": "2026-11-27"}
    ctx = Ctx(snap=snap, user_message="Xếp tất cả slide vào tuần sau")
    assert len(run_tool(ctx, "propose_week_plan", {**plan, "task_ids": ["s1", "s2"]})["placed"]) == 2
    # việc có ngày mà chưa có giờ: dòng của kế hoạch tuần cũng ghi ngày đó cạnh tên
    dated = next(op for op in ctx.ops if op.args["task_id"] == "s2")
    assert dated.preview.startswith("Xếp “Soạn slide” (Thứ 3 24/11, chưa có giờ) vào ") and dated.args["original_date"] == "2026-11-24"
    ctx = Ctx(snap=snap, user_message="Xếp slide vào tuần sau")
    assert [row["id"] for row in run_tool(ctx, "propose_week_plan", {**plan, "task_ids": ["s1"]})["placed"]] == ["s1"]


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
            _calls(("finalize_plan", {"ready_ids": ["op1", "op2"]})),
        ]
    )
    run = await run_case(model, case)
    assert not run.tool_failures and run.passed, (run.tool_failures, run.checks)


# ------------------------------------------------------------------ get_tasks: ứng viên gọn


def test_unknown_query_returns_bounded_candidates_and_a_note(snap):
    ctx = Ctx(snap=snap, user_message="Xếp việc Mặt Trăng vào mai")
    result = run_tool(ctx, "get_tasks", {"query": "Mặt Trăng"})
    assert result["count"] == 0 and not result["tasks"]
    candidates = result["candidates"]
    assert 0 < len(candidates) <= MAX_FALLBACK and all(row["status"] != "done" for row in candidates)
    assert candidates[0]["status"] == "inbox"  # việc chưa xếp giờ lên đầu, việc đã qua ngày xuống cuối
    assert result["candidates_total"] > MAX_FALLBACK
    assert "Mặt Trăng" in result["note"] and "hỏi lại" in result["note"] and "Không tự tạo" in result["note"]
    assert not ctx.ops
    assert "candidates" not in run_tool(ctx, "get_tasks", {"query": "Mặt Trăng", "status": "done"})


def test_candidates_are_compact_and_show_confirmed_alias(snap):
    snap.memories = [Memory(id="m", kind="pref", text="Mây Tím là slide nhóm", alias="Mây Tím", task_id="t3")]
    ctx = Ctx(snap=snap)
    row = run_tool(ctx, "get_tasks", {"query": "slide nhóm"})["tasks"][0]
    assert row == {
        "id": "t3",
        "title": "Chuẩn bị slide thuyết trình nhóm",
        "status": "inbox",
        "duration": 120,
        "label": row["label"],
        "due": "2026-11-26",
        "alias": ["Mây Tím"],
    }
    # biệt danh khớp theo từ (không cần đúng nguyên cụm) và khớp đúng cả cụm thì chỉ trả việc đó
    assert [r["id"] for r in run_tool(ctx, "get_tasks", {"query": "may tim"})["tasks"]] == ["t3"]
    assert "t3" in [r["id"] for r in run_tool(ctx, "get_tasks", {"query": "Mây Tím mới"})["tasks"]]


def test_alias_relaxed_to_paraphrased_full_name(snap):
    """ED069: "buổi thuyết trình Marketing" gọi đúng "Thuyết trình môn Marketing"."""
    message = "Ghi nhớ Mặt Trời là tên khác của buổi thuyết trình Marketing nhé."
    remember = {"alias": "Mặt Trời", "task_id": "t23", "quote": message, "text": message}
    assert run_tool(Ctx(snap=snap, user_message=message), "propose_remember", remember)["ok"]
    snap.tasks.append(_task(snap, "toan", title="Thuyết trình môn Toán"))
    vague = "Mặt Trời là buổi thuyết trình môn nhé"
    error = run_tool(Ctx(snap=snap, user_message=vague), "propose_remember", {**remember, "quote": vague, "text": vague})
    assert error["error_code"] == "NEED_CONFIRMATION"


# ------------------------------------------------------------------ mã lỗi tại nguồn


def test_tool_errors_carry_code_and_retryable(snap):
    ctx = Ctx(snap=snap, user_message="Xếp sửa lỗi đăng nhập 9h mai")

    def code(name, args):
        result = run_tool(ctx, name, args)
        return result.get("error_code"), result.get("retryable")

    assert code("propose_schedule", {"task_id": "t1", "date": "2026-11-23", "strat": "09:00"}) == ("INVALID_ARGUMENT", True)
    assert code("propose_schedule", {"task_id": "nope", "date": "2026-11-23", "start": "09:00"}) == ("NOT_FOUND", True)
    assert code("propose_schedule", {"task_id": "t1", "date": "2026-11-22", "start": "15:15"}) == ("TIME_CONFLICT", True)
    assert code("propose_schedule", {"task_id": "t2", "date": "2026-11-24", "start": "23:50"}) == ("INVALID_ARGUMENT", True)
    assert run_tool(ctx, "propose_schedule", {"task_id": "t1", "date": "2026-11-23", "start": "09:00"})["ok"]
    assert code("propose_schedule", {"task_id": "t1", "date": "2026-11-23", "start": "10:00"}) == ("DUPLICATE", False)
    assert code("propose_add_task", {"title": "Gia hạn thẻ thư viện"}) == ("DUPLICATE", True)  # đổi sang propose_schedule
    assert code("propose_complete", {"task_id": "t22"}) == ("DUPLICATE", False)  # đã xong rồi
    assert code("propose_move", {"task_id": "t30", "date": "2026-11-24", "start": "19:00"}) == ("DUPLICATE", False)
    assert code("propose_schedule", {"task_id": "t22", "date": "2026-11-23", "start": "09:00"}) == ("TOOL_REJECTED", False)
    assert code("propose_update_task", {"task_id": "t4", "duration": 60}) == ("DUPLICATE", False)  # không đổi gì
    assert code("propose_schedule", {"task_id": "t4", "date": "2026-11-23", "start": "15:00", "user_specified": "x"}) == (
        "INVALID_ARGUMENT",
        True,
    )


def test_terminal_memory_errors_stop_retries(snap):
    refusal = "Đừng ghi nhớ việc mình bận sau 18 giờ"
    ctx = Ctx(snap=snap, user_message=refusal)
    error = run_tool(ctx, "propose_remember", {"quote": refusal, "text": refusal, "rule_type": "no_after", "end": "18:00"})
    assert (error["error_code"], error["retryable"]) == ("NEED_CONFIRMATION", False)
    said = "Từ giờ đừng xếp việc sau 22 giờ"
    snap.memories = [Memory(id="m1", text=said)]
    ctx = Ctx(snap=snap, user_message=said)
    error = run_tool(ctx, "propose_remember", {"quote": said, "text": said})
    assert (error["error_code"], error["retryable"]) == ("DUPLICATE", False), error
    assert run_tool(ctx, "propose_forget", {"memory_id": "nope"})["error_code"] == "NOT_FOUND"


def test_tool_schemas_have_no_retrieval_ablation():
    text = json.dumps(openai_tool_schemas(), ensure_ascii=False)
    assert "simple_search" not in text and "suggestions" not in text
