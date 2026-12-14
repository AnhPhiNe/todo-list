"""Group members use the same guard in chat and saved evaluations."""

import pytest
from langchain_core.messages import AIMessage

from app.llm import ScriptedModel
from evals.harness import run_case
from evals.metrics import revalidate
from tests.test_v26_ledger import TOMORROW, calls, run, tool_results


def script(message, *items):
    request = dict(id="a", scope="group", action="add_task", quote=message)
    drafts = [
        ("propose_add_task", dict(title=title, date=TOMORROW, start=start, duration=30, user_specified=True)) for title, start in items
    ]
    return ScriptedModel(
        [
            calls(("declare_requests", {"items": [request]}), *drafts),
            calls(("finalize_plan", {"ready_ids": [f"op{i + 1}" for i in range(len(items))]}), number=2),
            AIMessage("Bạn muốn chọn giờ nào?"),
        ]
    )


@pytest.mark.parametrize("message", ["Thêm họp nhóm mai", "Thêm họp nhóm và gọi mẹ mai"])
async def test_group_cannot_authorize_overnight(snap, message):
    st = await run(snap, script(message, ("Họp nhóm", "03:00")), message)
    (op,) = st["ops"]
    assert not op["args"].get("user_specified") and op["args"]["off_hours"] == "sớm"
    assert op["risk"] == "medium", tool_results(st)
    if "gọi mẹ" in message:
        assert "gọi mẹ" in op["args"]["recheck"]


async def test_each_member_uses_its_own_time_and_quote(snap):
    message = "Thêm họp nhóm 9h sáng mai và gọi mẹ 15h mai"
    st = await run(snap, script(message, ("Họp nhóm", "09:00"), ("Gọi mẹ", "15:00")), message)
    assert [o["args"]["start"] for o in st["ops"]] == [540, 900], tool_results(st)
    assert all(o["args"]["user_specified"] and "recheck" not in o["args"] for o in st["ops"])
    assert "15h" not in st["review_quotes"]["op1"] and "9h" not in st["review_quotes"]["op2"]


async def test_eval_preserves_recheck_and_marks_incorrect_op():
    from dataclasses import asdict

    from evals.metrics import compute_metrics

    message = "Thêm họp nhóm 9h sáng mai và gọi mẹ 15h mai"
    case = dict(
        id="group",
        group="them",
        message=message,
        expect={"ops_count": [2, 2], "ops": [{"type": "add_task", "start": [540, 540]}, {"type": "add_task", "start": [900, 900]}]},
    )
    result = await run_case(script(message, ("Họp nhóm", "09:00"), ("Gọi mẹ", "16:00")), case)
    assert not result.passed
    assert len(result.ops) == 2 and result.ops[1]["args"].get("recheck"), result.tool_failures
    assert len(result.review_quotes) == 2
    assert all(r["unchanged"] for r in revalidate(case, asdict(result)))
    report = compute_metrics([result], [case], None)["recheck"]
    assert report["ops"]["count"] == 1 and report["ops"]["total"] == 2
    assert report["flagged_incorrect_case_ids"] == ["group"]
