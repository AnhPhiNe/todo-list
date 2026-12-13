"""Exercise the production graph with inconsistent and correct model calls."""

import pytest
from langchain_core.messages import AIMessage

from app.intent import TurnReview
from app.llm import ScriptedModel
from app.tools import Ctx
from tests.test_v26_ledger import TOMORROW, calls, run, tool_results


async def propose(snap, message, *, quote=None, other=(), title="Họp nhóm", day=TOMORROW, start="09:00", duration=30, **extra):
    args = dict(date=day, start=start, duration=duration)
    request = dict(id="a", action="add_task", quote=quote or message, **args)
    first = calls(
        ("declare_requests", {"items": [request], "other": list(other)}), ("propose_add_task", dict(title=title, **args, **extra))
    )
    model = ScriptedModel([first, calls(("finalize_plan", {"ready_ids": ["op1"]}), number=2), AIMessage("Bạn muốn làm gì?")])
    return await run(snap, model, message)


@pytest.mark.parametrize(
    "message",
    [
        "Thêm họp nhóm lúc 10h sáng mai trong 30 phút",
        "Thêm họp nhóm 10h sáng mai, nhắc đúng giờ",
        "Thêm họp nhóm 9h sáng mai, nhắc trước 10 phút",
        "Thêm họp nhóm sáng mai từ 9h đến 11h",
        "Thêm họp nhóm 9h sáng mai, dành 1h30",
        "Thêm họp nhóm lúc 9h sáng mai và gọi mẹ",
        "Không thêm họp nhóm 9h sáng mai",
        "Đừng có thêm họp nhóm 9h sáng mai",
    ],
)
async def test_finalize_cannot_hide_inconsistent_draft(snap, message):
    st = await propose(snap, message)
    assert not st.get("ops"), tool_results(st)
    assert any(r.get("error_code") in {"EVIDENCE_MISMATCH", "INTENT_MISMATCH"} for _, r in tool_results(st))


async def test_negative_prefix_cannot_be_moved_to_context(snap):
    quote = "thêm họp nhóm mai lúc 9h"
    st = await propose(snap, "Đừng " + quote, quote=quote, other=[dict(kind="context", quote="Đừng")])
    assert not st.get("ops") and tool_results(st)[0][1]["error_code"] == "EVIDENCE_MISMATCH"


@pytest.mark.parametrize(
    "message,end,quote",
    [
        ("Nhớ không xếp việc sau 18h30, hôm nay tôi rảnh lúc 19h", "18:00", None),
        ("Nhớ không xếp việc sau 6h sáng nhé", "18:00", "Nhớ không xếp việc sau 6h"),
    ],
)
def test_memory_checks_own_boundary_and_omitted_period(snap, message, end, quote):
    review = TurnReview({}, True)
    request = dict(id="r", quote=quote or message, action="remember", rule_type="no_after", end=end)
    result = review.call(
        Ctx(snap, user_message=message),
        "declare_requests",
        dict(items=[request], other=[dict(kind="context", quote="sáng nhé")] if quote else []),
    )
    assert result["error_code"] == "EVIDENCE_MISMATCH" and not review.requests


@pytest.mark.parametrize("message,explicit", [("Thêm họp nhóm mai", False), ("Thêm họp nhóm mai lúc 3h sáng", True)])
async def test_overnight_permission_needs_source_clock(snap, message, explicit):
    st = await propose(snap, message, start="03:00", user_specified=True)
    (op,) = st["ops"]
    assert op["args"]["off_hours"] == "sớm"
    assert bool(op["args"].get("user_specified")) is explicit
    if not explicit:
        assert op["risk"] == "medium" and "08:00" in st["messages"][-1].content


@pytest.mark.parametrize(
    "message,title,day,duration",
    [
        ("Thêm gọi Mai lúc 9h thứ Ba", "Gọi Mai", "2026-11-24", 30),
        ("Họp nhóm 9h sáng mai, dành 1h30", "Họp nhóm", TOMORROW, 90),
        ("Thêm họp nhóm mai lúc 9h, làm 1 giờ", "Họp nhóm", TOMORROW, 60),
        ("Họp nhóm sáng mai từ 9h đến 10h", "Họp nhóm", TOMORROW, 60),
    ],
)
async def test_valid_names_durations_and_intervals(snap, message, title, day, duration):
    st = await propose(snap, message, title=title, day=day, duration=duration)
    assert [op["args"]["duration"] for op in st.get("ops", [])] == [duration], tool_results(st)


async def test_reminder_is_independent_of_duration(snap):
    message = "Thêm họp nhóm mai lúc 9h trong 1.5 giờ, nhắc trước 15 phút"
    snap = snap.model_copy(update={"supports_remind_before": True})
    bad = await propose(snap, message, remind_before=15)
    assert not bad.get("ops")
    good = await propose(snap, message, duration=90, remind_before=15)
    assert [o["args"]["remind_before"] for o in good.get("ops", [])] == [15], tool_results(good)


async def test_conjunction_in_one_title_is_valid(snap):
    st = await propose(snap, "Thêm Đọc và ghi chú 9h sáng mai", title="Đọc và ghi chú")
    assert [o["args"]["title"] for o in st["ops"]] == ["Đọc và ghi chú"], tool_results(st)


@pytest.mark.parametrize(
    "time,expected", [("9h", True), ("9h sáng", True), ("09:00", True), ("trước 10h", False), ("trước lúc 10h", False)]
)
async def test_only_direct_daytime_clock_grants_explicit_permission(snap, time, expected):
    st = await propose(snap, f"Thêm họp nhóm mai {time}", user_specified=True)
    assert bool(st["ops"][0]["args"].get("user_specified")) is expected


async def test_shortened_quote_keeps_attached_reminder(snap):
    quote = "Thêm họp nhóm mai 9h"
    st = await propose(snap, quote + ", nhắc đúng giờ", quote=quote)
    assert not st.get("ops")


async def test_relative_week_does_not_swallow_explicit_start(snap):
    st = await propose(snap, "Thêm họp nhóm thứ hai tuần sau lúc 9h", user_specified=True)
    assert st["ops"][0]["args"]["user_specified"] is True


@pytest.mark.parametrize("duration", [60, 90])
async def test_hour_and_half_is_not_a_single_hour(snap, duration):
    st = await propose(snap, "Thêm họp nhóm mai lúc 9h trong 1 giờ rưỡi", duration=duration)
    assert bool(st["ops"]) == (duration == 90), tool_results(st)


@pytest.mark.parametrize(
    "bound,start,ok",
    [
        ("cuối ngày trước 17:30", "17:00", True),
        ("cuối ngày trước 17:30", "17:05", False),
        ("trước 10:00", "09:30", True),
        ("trước 10:00", "09:35", False),
        ("trước 10:00", "11:00", False),
        ("sau 10h sáng", "09:00", False),
        ("sau 10h sáng", "10:30", True),
        ("trước 10h tối", "20:00", True),
        ("đừng xếp sau 18h", "17:30", True),
        ("đừng xếp sau 18h", "17:45", False),
        ("không trước 10h", "09:00", False),
    ],
)
async def test_bound_is_enforced_on_actual_interval(snap, bound, start, ok):
    st = await propose(snap, f"Thêm họp nhóm mai {bound}", start=start)
    assert bool(st["ops"]) == ok, tool_results(st)


async def test_comma_does_not_hide_a_second_action(snap):
    st = await propose(snap, "Thêm họp nhóm 9h sáng mai, gọi mẹ")
    assert not st["ops"]
    st = await propose(snap, "Thêm họp nhóm 9h sáng mai, trong 1,5 tiếng", duration=90)
    assert st["ops"], tool_results(st)
