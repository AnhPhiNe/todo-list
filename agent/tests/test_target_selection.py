"""Chọn việc: mô hình chọn từ danh sách ứng viên gọn của get_tasks, mã chỉ xác minh.

Hồi quy cho các ca v25 hỏi lại thừa (ED091, ED095, ED106, ED145, ED147, ED148, ED153): người dùng đã nói rõ việc nào mà công cụ
vẫn trả "Có nhiều việc phù hợp". Quy tắc còn lại duy nhất: việc trùng HỆT tên mà câu không chỉ rõ ngày, giờ hay biệt danh.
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


# ------------------------------------------------------------------ trùng hệt tên: vẫn phải hỏi


def _gyms(snap):
    snap.tasks = [
        _task(snap, "tue", title="Tập gym", status="scheduled", date="2026-11-24", start=540, duration=60),
        _task(snap, "thu", title="Tập gym", status="scheduled", date="2026-11-26", start=540, duration=60),
    ]
    return snap


def test_identical_titles_without_date_need_confirmation(snap):
    ctx = Ctx(snap=_gyms(snap), user_message="Dời buổi tập gym sang 18h nhé")
    error = run_tool(ctx, "propose_move", {"task_id": "tue", "date": "2026-11-24", "start": "18:00", "user_specified": True})
    assert (error["error_code"], error["retryable"]) == ("NEED_CONFIRMATION", False)
    assert {row["id"] for row in error["candidates"]} == {"tue", "thu"}
    assert not ctx.ops


@pytest.mark.parametrize(
    ("message", "right", "wrong"),
    [
        ("Dời buổi tập gym thứ 5 sang 18h", "thu", "tue"),
        ("Dời tập gym sáng thứ 3 sang thứ 5 lúc 18h", "tue", "thu"),  # "sáng" là buổi, "sang" mới là đích
        ("Dời tập gym 26/11 sang thứ 3", "thu", "tue"),
        ("dời tập gym ngày 24 qua 18h", "tue", "thu"),
    ],
)
def test_identical_titles_are_singled_out_by_source_date_only(snap, message, right, wrong):
    snap = _gyms(snap)
    move = {"date": "2026-11-27", "start": "18:00", "user_specified": True}
    assert run_tool(Ctx(snap=snap, user_message=message), "propose_move", {"task_id": right, **move})["ok"]
    error = run_tool(Ctx(snap=snap, user_message=message), "propose_move", {"task_id": wrong, **move})
    assert error["error_code"] == "NEED_CONFIRMATION"


def test_identical_titles_singled_out_by_time_or_alias(snap):
    snap.tasks = [
        _task(snap, "a", title="Nộp báo cáo", status="scheduled", date="2026-11-23", start=540, duration=30),
        _task(snap, "b", title="Nộp báo cáo", status="scheduled", date="2026-11-23", start=1020, duration=30),
    ]
    move = {"date": "2026-11-24", "start": "10:00", "user_specified": True}
    assert run_tool(Ctx(snap=snap, user_message="Dời nộp báo cáo 17h mai sang thứ 3"), "propose_move", {"task_id": "b", **move})["ok"]
    snap.memories = [Memory(id="m", kind="pref", text="Rồng Đỏ", alias="Rồng Đỏ", task_id="a")]
    ctx = Ctx(snap=snap, user_message="Dời Rồng Đỏ sang thứ 3")
    assert run_tool(ctx, "propose_move", {"task_id": "b", **move})["error_code"] == "NEED_CONFIRMATION"
    assert run_tool(ctx, "propose_move", {"task_id": "a", **move})["ok"]


def test_interchangeable_copies_and_past_occurrences_do_not_block(snap):
    copy = _task(snap, "x", title="Gia hạn thẻ", duration=15)
    snap.tasks = [copy, copy.model_copy(update={"id": "y"})]
    ctx = Ctx(snap=snap, user_message="Xếp gia hạn thẻ 9h mai")
    assert run_tool(ctx, "propose_schedule", {"task_id": "x", "date": "2026-11-23", "start": "09:00"})["ok"]
    snap.tasks = [
        _task(snap, "old", title="Tập gym", status="scheduled", date="2026-11-20", start=540, duration=60),
        _task(snap, "new", title="Tập gym", duration=60),
    ]
    ctx = Ctx(snap=snap, user_message="Xếp tập gym 7h mai")
    assert run_tool(ctx, "propose_schedule", {"task_id": "new", "date": "2026-11-23", "start": "07:00", "user_specified": True})["ok"]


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
    snap.tasks = [first, first.model_copy(update={"id": "s2", "duration": 60})]
    plan = {"date_from": "2026-11-23", "date_to": "2026-11-27"}
    ctx = Ctx(snap=snap, user_message="Xếp tất cả slide vào tuần sau")
    assert len(run_tool(ctx, "propose_week_plan", {**plan, "task_ids": ["s1", "s2"]})["placed"]) == 2
    ctx = Ctx(snap=snap, user_message="Xếp slide vào tuần sau")
    assert run_tool(ctx, "propose_week_plan", {**plan, "task_ids": ["s1"]})["error_code"] == "NEED_CONFIRMATION"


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


# ------------------------------------------------------------------ trả lời câu hỏi lại, chữ chỉ đích, "tối nay"


def _meetings(snap):
    snap.tasks = [
        _task(snap, "tue", title="Họp nhóm", status="scheduled", date="2026-11-24", start=540, duration=60),
        _task(snap, "wed", title="Họp nhóm", status="scheduled", date="2026-11-25", start=540, duration=60),
    ]
    return snap


@pytest.mark.parametrize("reply", ["Buổi thứ 3", "thứ 3 nhé", "Buổi 24/11", "Cái thứ ba ạ"])
def test_short_answer_after_question_resolves_identical_titles(snap, reply):
    """graph.last_user_text ghép câu trước với câu trả lời ngắn: không được hỏi lại vòng lặp."""
    snap = _meetings(snap)
    message = "Dời họp nhóm sang thứ 6 lúc 10h " + reply
    move = {"date": "2026-11-27", "start": "10:00", "user_specified": True}
    assert run_tool(Ctx(snap=snap, user_message=message), "propose_move", {"task_id": "tue", **move})["ok"]
    error = run_tool(Ctx(snap=snap, user_message=message), "propose_move", {"task_id": "wed", **move})
    assert error["error_code"] == "NEED_CONFIRMATION"
    # lượt đầu (chưa có câu trả lời) vẫn phải hỏi
    first = Ctx(snap=snap, user_message="Dời họp nhóm sang thứ 6 lúc 10h")
    assert run_tool(first, "propose_move", {"task_id": "tue", **move})["error_code"] == "NEED_CONFIRMATION"


@pytest.mark.parametrize(
    ("message", "expected"),
    [
        ("Dời họp nhóm thứ 3 vào thứ 4 lúc 15h", {"tue": True, "wed": False}),
        ("Dời họp nhóm về thứ 4", {"tue": False, "wed": False}),  # đích, không phải nguồn
        ("Dời họp nhóm thứ 3 lên 8h", {"tue": True, "wed": False}),
        ("Dời họp nhóm thứ 4 xuống chiều", {"tue": False, "wed": True}),
        ("Lùi họp nhóm thứ 3 lại 1 tiếng", {"tue": True, "wed": False}),
        ("Dời họp nhóm sang ngày 25", {"tue": False, "wed": False}),  # đuôi câu là đích, không phải câu trả lời
        ("Dời họp nhóm sang 15h", {"tue": False, "wed": False}),
    ],
)
def test_destination_markers(snap, message, expected):
    snap = _meetings(snap)
    move = {"date": "2026-11-26", "start": "15:00", "user_specified": True}
    for tid, ok in expected.items():
        result = run_tool(Ctx(snap=snap, user_message=message), "propose_move", {"task_id": tid, **move})
        assert bool(result.get("ok")) == ok, (tid, result)


@pytest.mark.parametrize("part", ["tối nay", "chiều nay", "đêm nay"])
def test_part_of_today_counts_as_today(snap, part):
    snap.tasks = [
        _task(snap, "today", title="Tập gym", status="scheduled", date="2026-11-22", start=1200, duration=60),
        _task(snap, "tue", title="Tập gym", status="scheduled", date="2026-11-24", start=1200, duration=60),
    ]
    message = f"Dời tập gym {part} sang 21h"
    move = {"date": "2026-11-22", "start": "21:00", "user_specified": True}
    assert run_tool(Ctx(snap=snap, user_message=message), "propose_move", {"task_id": "today", **move})["ok"]
    assert run_tool(Ctx(snap=snap, user_message=message), "propose_move", {"task_id": "tue", **move})["error_code"] == "NEED_CONFIRMATION"


def test_symbol_only_titles_compare_verbatim(snap):
    snap.tasks = [
        _task(snap, "party", title="🎉", status="scheduled", date="2026-11-24", start=540),
        _task(snap, "bang", title="!!!", status="scheduled", date="2026-11-25", start=540),
    ]
    move = {"date": "2026-11-26", "start": "15:00", "user_specified": True}
    assert run_tool(Ctx(snap=snap, user_message="Dời 🎉 sang thứ 5"), "propose_move", {"task_id": "party", **move})["ok"]
    snap.tasks[1] = snap.tasks[1].model_copy(update={"title": "🎉"})
    error = run_tool(Ctx(snap=snap, user_message="Dời 🎉 sang thứ 5"), "propose_move", {"task_id": "party", **move})
    assert error["error_code"] == "NEED_CONFIRMATION"


def test_tool_schemas_have_no_retrieval_ablation():
    text = json.dumps(openai_tool_schemas(), ensure_ascii=False)
    assert "simple_search" not in text and "suggestions" not in text
