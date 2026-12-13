"""Chọn việc: mô hình chọn từ danh sách ứng viên gọn của get_tasks, mã chỉ xác minh.

Hồi quy cho các ca v25 hỏi lại thừa (ED091, ED095, ED106, ED145, ED147, ED148, ED153): người dùng đã nói rõ việc nào mà công cụ
vẫn trả "Có nhiều việc phù hợp". Việc trùng hệt tên: mô hình chỉ chọn được một bản khi evidence (trường đã lưu người dùng nói)
chỉ ra đúng bản đó; không thì NEED_CONFIRMATION. Thẻ duyệt ghi thêm các trường phân biệt (ngày giờ, thời lượng, nhãn).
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
            _calls(
                (
                    "declare_requests",
                    {"items": [dict(id="a", quote=_case(cid)["message"], action=tool.removeprefix("propose_"), target_id=args["task_id"])]},
                ),
                ("get_tasks", {"query": query}),
            ),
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


# ------------------------------------------------------------------ trùng hệt tên: cần evidence, thẻ ghi trường phân biệt


def _gyms(snap):
    snap.tasks = [
        _task(snap, "tue", title="Tập gym", status="scheduled", date="2026-11-24", start=540, duration=60),
        _task(snap, "thu", title="Tập gym", status="scheduled", date="2026-11-26", start=540, duration=60),
    ]
    return snap


@pytest.mark.parametrize(("tid", "where", "day"), [("tue", "Thứ 3 24/11 09:00", "3"), ("thu", "Thứ 5 26/11 09:00", "5")])
def test_identical_titles_need_evidence_and_card_names_distinguishing_fields(snap, tid, where, day):
    move = {"task_id": tid, "date": "2026-11-27", "start": "18:00", "user_specified": True}
    ctx = Ctx(snap=_gyms(snap), user_message="Dời buổi tập gym sang 18h nhé")
    error = run_tool(ctx, "propose_move", move)
    assert (error["error_code"], error["retryable"]) == ("NEED_CONFIRMATION", False) and not ctx.ops
    assert {c["id"] for c in error["candidates"]} == {"tue", "thu"}
    ctx = Ctx(snap=snap, user_message=f"Dời buổi tập gym thứ {day} sang 18h nhé")
    evidence = {"quote": f"tập gym thứ {day}", "date": ctx.task(tid).date}
    result = run_tool(ctx, "propose_move", {**move, "evidence": evidence})
    assert result["preview"] == f"Dời “Tập gym” ({where} · 60 phút · Công việc) sang Thứ 6 27/11 18:00"
    args = ctx.ops[0].args
    assert (args["original_date"], args["original_start"]) == (ctx.task(tid).date, 540)
    assert args["peer_ids"] == [x for x in ("tue", "thu") if x != tid] and args["evidence"] == evidence


def test_evidence_must_be_said_must_match_one_task_and_never_be_the_destination(snap):
    snap = _gyms(snap)
    move = {"task_id": "tue", "date": "2026-11-27", "start": "18:00", "user_specified": True}

    def code(message, evidence, **extra):
        return run_tool(Ctx(snap=snap, user_message=message), "propose_move", {**move, **extra, "evidence": evidence}).get("error_code")

    # quote không có trong lời người dùng
    assert code("Dời tập gym sang 18h", {"quote": "buổi thứ ba tuần này", "date": "2026-11-24"}) == "NEED_CONFIRMATION"
    # evidence tả việc thu nhưng chọn tue
    assert code("Dời tập gym thứ 5 sang 18h", {"quote": "tập gym thứ 5", "date": "2026-11-26"}) == "NEED_CONFIRMATION"
    # ngày người dùng nói là ngày ĐÍCH (24/11): không chỉ ra việc nguồn
    target = {"date": "2026-11-24", "start": "18:00"}
    assert code("Dời tập gym sang thứ 3 lúc 18h", {"quote": "tập gym sang thứ 3", "date": "2026-11-24"}, **target) == "NEED_CONFIRMATION"
    # giờ gốc 09:00 cả hai việc cùng có: không phân biệt được việc nào
    assert code("Dời tập gym hôm trước sang 18h", {"quote": "tập gym hôm trước", "start": "09:00"}) == "NEED_CONFIRMATION"


def test_evidence_selects_by_duration_and_interchangeable_peers_need_none(snap):
    snap.tasks = [
        _task(snap, "short", title="Gọi mẹ", duration=15),
        _task(snap, "long", title="Gọi mẹ", duration=30),
    ]
    slot = {"date": "2026-11-23", "start": "10:00", "user_specified": True}
    ctx = Ctx(snap=snap, user_message="Xếp gọi mẹ 30 phút lúc 10h mai")
    assert run_tool(ctx, "propose_schedule", {"task_id": "short", **slot})["error_code"] == "NEED_CONFIRMATION"
    wrong = run_tool(ctx, "propose_schedule", {"task_id": "short", **slot, "evidence": {"quote": "gọi mẹ 30 phút", "duration": 30}})
    assert wrong["error_code"] == "NEED_CONFIRMATION"
    ok = run_tool(ctx, "propose_schedule", {"task_id": "long", **slot, "evidence": {"quote": "gọi mẹ 30 phút", "duration": 30}})
    assert ok["ok"] and ctx.ops[0].args["peer_ids"] == ["short"]
    # bản giống hệt mọi trường: chọn bản nào cũng như nhau
    snap.tasks = [_task(snap, "a", title="Gọi mẹ"), _task(snap, "b", title="Gọi mẹ")]
    ctx = Ctx(snap=snap, user_message="Xếp gọi mẹ lúc 10h mai")
    assert run_tool(ctx, "propose_schedule", {"task_id": "b", **slot})["ok"]


def test_every_write_on_a_task_names_its_original_date_and_time(snap):
    snap = _gyms(snap)
    snap.tasks.append(_task(snap, "day", title="Tập gym", status="scheduled", date="2026-11-25", duration=60))
    ctx = Ctx(snap=snap)
    run_tool(ctx, "propose_schedule", {"task_id": "day", "date": "2026-11-25", "start": "07:00", "user_specified": True})
    run_tool(ctx, "propose_complete", {"task_id": "tue"})
    run_tool(ctx, "propose_update_task", {"task_id": "thu", "duration": 90})
    # câu rỗng (gọi nội bộ): không kiểm evidence, nhưng thẻ vẫn ghi đủ trường phân biệt các việc cùng tên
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
    assert dated.preview.startswith("Xếp “Soạn slide” (Thứ 3 24/11, chưa có giờ") and dated.args["original_date"] == "2026-11-24"
    assert all(op.args["group"] is True for op in ctx.ops)
    # chọn một trong hai bản cùng tên khác thời lượng mà không có evidence: hỏi lại
    ctx = Ctx(snap=snap, user_message="Xếp slide vào tuần sau")
    error = run_tool(ctx, "propose_week_plan", {**plan, "task_ids": ["s1"]})
    assert (error["error_code"], error["task_id"]) == ("NEED_CONFIRMATION", "s1") and not ctx.ops
    plan_ev = {**plan, "task_ids": ["s1"], "evidence": {"s1": {"quote": "slide 30 phút", "duration": 30}}}
    ctx = Ctx(snap=snap, user_message="Xếp slide 30 phút vào tuần sau")
    assert [row["id"] for row in run_tool(ctx, "propose_week_plan", plan_ev)["placed"]] == ["s1"]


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
            _calls(
                ("declare_requests", {"items": [dict(id="a", quote=case["message"], action="plan")]}), ("get_tasks", {"query": "slide"})
            ),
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
