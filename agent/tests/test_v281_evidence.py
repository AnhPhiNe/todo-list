"""Exercise the production graph with inconsistent and correct model calls (v28.2: wording flags, digits block)."""

import pytest
from langchain_core.messages import AIMessage

from app.llm import ScriptedModel
from tests.test_v26_ledger import TOMORROW, calls, run, tool_results


async def propose(snap, message, *, quote=None, other=(), title="Họp nhóm", day=TOMORROW, start="09:00", duration=30, **extra):
    args = dict(date=day, start=start, duration=duration)
    request = dict(id="a", action="add_task", quote=quote or message, **args)
    first = calls(
        ("declare_requests", {"items": [request], "other": list(other)}), ("propose_add_task", dict(title=title, **args, **extra))
    )
    model = ScriptedModel([first, calls(("finalize_plan", {"ready_ids": ["op1"]}), number=2), AIMessage("Bạn muốn làm gì?")])
    return await run(snap, model, message)


def flag(st):
    (op,) = st["ops"]
    return op["args"].get("recheck")


@pytest.mark.parametrize(
    "message,reason",
    [
        ("Thêm họp nhóm lúc 10h sáng mai trong 30 phút", "lời bạn có giờ 10:00"),
        ("Thêm họp nhóm 10h sáng mai, nhắc đúng giờ", "lời bạn có giờ 10:00"),
        ("Thêm họp nhóm 9h sáng mai, nhắc trước 10 phút", "bạn dặn nhắc trước 10 phút"),
        ("Thêm họp nhóm sáng mai từ 9h đến 11h", "giờ kết thúc 11:00"),
        ("Thêm họp nhóm 9h sáng mai, dành 1h30", "thời lượng bạn nói là 90 phút"),
        ("Thêm họp nhóm lúc 9h sáng mai và gọi mẹ", "câu còn “gọi mẹ”"),
        ("Không thêm họp nhóm 9h sáng mai", "câu có “Không thêm”"),
        ("Đừng có thêm họp nhóm 9h sáng mai", "câu có “Đừng có thêm”"),
    ],
)
async def test_finalize_keeps_an_inconsistent_draft_unticked_with_its_reason(snap, message, reason):
    st = await propose(snap.model_copy(update={"supports_remind_before": True}), message)
    assert reason in (flag(st) or ""), tool_results(st)
    assert st["ops"][0]["risk"] == "medium"


async def test_negative_prefix_moved_to_context_is_still_flagged(snap):
    quote = "thêm họp nhóm mai lúc 9h"
    st = await propose(snap, "Đừng " + quote, quote=quote, other=[dict(kind="context", quote="Đừng")])
    assert "Đừng thêm" in flag(st)


@pytest.mark.parametrize(
    "message,explicit,reason",
    [
        ("Thêm họp nhóm mai", True, "chưa thấy giờ cụ thể"),  # no digits: kept, but the user sees it was not said
        ("Thêm họp nhóm mai lúc 3h sáng", True, None),
    ],
)
async def test_overnight_user_time_is_kept_and_flagged_only_when_unsaid(snap, message, explicit, reason):
    st = await propose(snap, message, start="03:00", user_specified=True)
    (op,) = st["ops"]
    assert op["args"]["off_hours"] == "sớm" and bool(op["args"].get("user_specified")) is explicit
    assert (reason in op["args"].get("recheck", "")) if reason else "recheck" not in op["args"]


@pytest.mark.parametrize(
    "message,title,day,duration",
    [
        ("Thêm gọi Mai lúc 9h thứ Ba", "Gọi Mai", "2026-11-24", 30),
        ("Họp nhóm 9h sáng mai, dành 1h30", "Họp nhóm", TOMORROW, 90),
        ("Thêm họp nhóm mai lúc 9h, làm 1 giờ", "Họp nhóm", TOMORROW, 60),
        ("Họp nhóm sáng mai từ 9h đến 10h", "Họp nhóm", TOMORROW, 60),
        ("Thêm mua bánh mì và sữa lúc 9h sáng mai", "Mua bánh mì, sữa", TOMORROW, 30),
    ],
)
async def test_valid_names_durations_and_intervals_carry_no_flag(snap, message, title, day, duration):
    st = await propose(snap, message, title=title, day=day, duration=duration)
    assert [op["args"]["duration"] for op in st.get("ops", [])] == [duration], tool_results(st)
    assert flag(st) is None


async def test_reminder_is_independent_of_duration(snap):
    message = "Thêm họp nhóm mai lúc 9h trong 1.5 giờ, nhắc trước 15 phút"
    snap = snap.model_copy(update={"supports_remind_before": True})
    bad = await propose(snap, message, remind_before=15)
    assert "90 phút" in flag(bad)
    good = await propose(snap, message, duration=90, remind_before=15)
    assert [o["args"]["remind_before"] for o in good.get("ops", [])] == [15] and flag(good) is None, tool_results(good)


async def test_conjunction_in_one_title_is_valid(snap):
    st = await propose(snap, "Thêm Đọc và ghi chú 9h sáng mai", title="Đọc và ghi chú")
    assert [o["args"]["title"] for o in st["ops"]] == ["Đọc và ghi chú"] and flag(st) is None, tool_results(st)


@pytest.mark.parametrize(
    "time,kept",
    [("9h", True), ("9h sáng", True), ("09:00", True), ("lúc chín giờ", True), ("trước 10h", False), ("trước lúc 10h", False)],
)
async def test_user_chosen_time_must_be_in_written_digits(snap, time, kept):
    """A time spelled in words is kept (nothing to compare); a written number that is not the start blocks the claim."""
    st = await propose(snap, f"Thêm họp nhóm mai {time}", user_specified=True)
    assert bool(st.get("ops")) is kept, tool_results(st)
    if not kept:
        assert any("không có trong chữ số" in r.get("error", "") for _, r in tool_results(st))


async def test_shortened_quote_cannot_hide_a_trailing_clause(snap):
    quote = "Thêm họp nhóm mai 9h"
    st = await propose(snap, quote + ", nhắc đúng giờ", quote=quote)
    assert not st.get("ops")
    assert "chưa thuộc mục nào" in tool_results(st)[0][1]["error"]


async def test_relative_week_does_not_swallow_explicit_start(snap):
    st = await propose(snap, "Thêm họp nhóm thứ hai tuần sau lúc 9h", user_specified=True)
    assert st["ops"][0]["args"]["user_specified"] is True


@pytest.mark.parametrize("duration", [60, 90])
async def test_hour_and_half_is_not_a_single_hour(snap, duration):
    st = await propose(snap, "Thêm họp nhóm mai lúc 9h trong 1 giờ rưỡi", duration=duration)
    assert (flag(st) is None) == (duration == 90), tool_results(st)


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
async def test_bound_is_checked_on_actual_interval(snap, bound, start, ok):
    st = await propose(snap, f"Thêm họp nhóm mai {bound}", start=start)
    assert (flag(st) is None) == ok, tool_results(st)


async def test_comma_does_not_hide_a_second_action(snap):
    st = await propose(snap, "Thêm họp nhóm 9h sáng mai, gọi mẹ")
    assert "gọi mẹ" in flag(st)
    st = await propose(snap, "Thêm họp nhóm 9h sáng mai, trong 1,5 tiếng", duration=90)
    assert flag(st) is None, tool_results(st)
