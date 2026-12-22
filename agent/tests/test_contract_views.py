"""Hợp đồng dùng chung với app: contracts/views.json (app tính ra `expected` trong src/lib/agentViews.contract.test.ts).

Trợ lý phải ra đúng các số đó ở cả hai đường: đọc `views` app gửi, và tự tính khi app cũ không gửi.
Sửa cách tính ở một bên mà quên bên kia thì bài này báo đỏ.
"""

import json
from pathlib import Path

import pytest

from app.schemas import Snapshot
from app.tools import Ctx, run_tool

CONTRACT = Path(__file__).resolve().parents[2] / "contracts" / "views.json"


def _load() -> dict:
    return json.loads(CONTRACT.read_text(encoding="utf-8"))


def _ctx(c: dict, with_views: bool) -> Ctx:
    raw = {"version": "contract", "today": c["today"], "nowMinutes": c["now"], **c["data"]}
    if with_views:
        raw["views"] = c["expected"]
    return Ctx(Snapshot.model_validate(raw))


@pytest.mark.skipif(not CONTRACT.exists(), reason="chỉ có trong repo, không có trên Space")
@pytest.mark.parametrize("with_views", [True, False], ids=["doc-views-cua-app", "tu-tinh-khi-app-cu"])
def test_tro_ly_ra_dung_so_cua_app(with_views: bool) -> None:
    c = _load()
    exp = c["expected"]
    ctx = _ctx(c, with_views)

    unscheduled = run_tool(ctx, "get_tasks", {"status": "unscheduled"})
    assert {t["id"] for t in unscheduled["tasks"]} == set(exp["unscheduledIds"])

    missed = run_tool(ctx, "get_missed", {"days": 14})["missed"]
    assert {(m["id"], m["date"]) for m in missed} == {(m["id"], m["date"]) for m in exp["missed"]}

    habits = {h["id"]: h for h in run_tool(ctx, "get_review", {})["habits"]}
    for e in exp["habits"]:
        h = habits[e["id"]]
        got = (h["per_week"], h["done_today"], h["this_week"], h["rest_days_left_this_week"], h["streak_days"], h["rate_30_days_pct"])
        assert got == (e["perWeek"], e["doneToday"], e["thisWeek"], e["restLeft"], e["streak"], e["rate30"]), e["id"]

    goals = {g["id"]: g for g in run_tool(ctx, "get_review", {})["goals"]}
    for e in exp["goals"]:
        g = goals[e["id"]]
        got = (g["progress_pct"], g["tasks_done"], g["tasks_total"], g["stages_done"], g["stages_total"], g["empty_stages"])
        assert got == (e["progressPct"], e["tasksDone"], e["tasksTotal"], e["stagesDone"], e["stagesTotal"], e["emptyStages"]), e["id"]
        assert g["next_task"] == e["nextTask"], e["id"]
        assert (g.get("current_stage") or "").split("/")[0] == (str(e["currentStage"]) if e["currentStage"] else ""), e["id"]

    # ngày đã qua mà chưa có giờ: bản tóm tắt hôm nay phải thấy (lỗi gốc 08/12)
    brief = run_tool(ctx, "get_day_brief", {"date": c["today"]})
    earlier = {t["id"] for t in brief["unscheduled_earlier"]}
    tasks = {t["id"]: t for t in c["data"]["tasks"]}
    assert earlier == {i for i in exp["unscheduledIds"] if tasks[i].get("date", "9999") < c["today"]}
