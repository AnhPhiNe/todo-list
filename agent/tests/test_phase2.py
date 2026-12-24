import json

from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage

from app import main
from app.guard import guard_ops
from app.schemas import BusyBlock, Memory, Op, Rule
from app.telemetry import UsageBreakdown, estimate_cost_usd, extract_usage, record_event
from app.tools import Ctx, run_tool
from tests.helpers import mins
from tests.scripted_model import ScriptedModel

TODAY = "2026-11-22"
TOMORROW = "2026-11-23"


def _call(name, args, i=1):
    return {"name": name, "args": args, "id": f"c{i}", "type": "tool_call"}


def test_extra_busy_blocks_slot_search_and_guard(snap):
    """Khối bận của việc Nhịp không gửi chi tiết (ảnh chụp bị giới hạn) vẫn được né khi tìm giờ và khi kiểm cuối."""
    s = snap.model_copy(update={"tasks": [], "additional_busy": [BusyBlock(date=TOMORROW, start=540, duration=60)]})
    ctx = Ctx(snap=s)
    brief = run_tool(ctx, "get_day_brief", {"date": TOMORROW})
    assert brief["other_busy"] == [{"start": "09:00", "end": "10:00"}]
    slots = run_tool(ctx, "find_free_slots", {"date": TOMORROW, "earliest": 540, "duration": 30})
    assert mins(slots["suggested_starts"])[0] == 600
    op = Op(id="blocked", type="add_task", args={"title": "Việc mới", "date": TOMORROW, "start": 555, "duration": 30}, preview="Đề xuất")
    kept, notes = guard_ops(s, [op])
    assert kept == []
    assert "việc khác trong Nhịp" in notes[0]


def test_get_day_brief_gop_lich_trung_gio_han_chot_va_luat(snap):
    # Tạo thêm 2 việc trùng giờ vào ngày mai và 1 việc đến hạn ngày mai
    s = snap.model_copy(deep=True)
    t_conflict = s.tasks[0].model_copy(
        update={"id": "tc1", "title": "Họp trùng", "status": "scheduled", "date": TOMORROW, "start": 540, "duration": 60}
    )
    t_conflict2 = s.tasks[0].model_copy(
        update={"id": "tc2", "title": "Gọi đối tác", "status": "scheduled", "date": TOMORROW, "start": 570, "duration": 30}
    )
    t_due_tmr = s.tasks[0].model_copy(
        update={"id": "td1", "title": "Nộp báo cáo", "status": "inbox", "date": None, "start": None, "due": TOMORROW}
    )
    t_overdue = s.tasks[0].model_copy(
        update={"id": "tod1", "title": "Việc trễ hạn", "status": "inbox", "date": None, "start": None, "due": "2026-11-20"}
    )
    s.tasks.extend([t_conflict, t_conflict2, t_due_tmr, t_overdue])
    s.memories.append(Memory(id="m1", text="Không xếp sau 21:00", kind="rule", rule=Rule(type="no_after", end=1260)))

    brief = run_tool(Ctx(snap=s), "get_day_brief", {"date": TOMORROW})
    assert brief["date"] == TOMORROW
    assert brief["busy_minutes"] == 60  # 9:00–10:00 và 9:30–10:00 chồng nhau: chỉ tính một lần
    assert brief["conflicts"] and brief["conflicts"][0]["at"] == "09:30"
    assert any(t["id"] == "td1" for t in brief["due_on_day"])
    assert any(t["id"] == "tod1" for t in brief["overdue"])
    assert len(brief["habits"]) == len(s.habits)
    assert brief["free_slots"] and brief["memory_rules_applied"] == ["Không xếp sau 21:00"]
    assert all(sl["from_min"] + sl["minutes"] <= 1260 for sl in brief["free_slots"])

    # Ngày nghỉ đã nhớ thì không có free_slots
    s.memories.append(Memory(id="m2", text="Chủ nhật nghỉ", kind="rule", rule=Rule(type="day_off", days=["cn"])))
    off_brief = run_tool(Ctx(snap=s), "get_day_brief", {"date": TODAY})
    assert off_brief["free_slots"] == [] and off_brief["day_off"] == "Chủ nhật nghỉ"

    assert "error" in run_tool(Ctx(snap=s), "get_day_brief", {"date": "2026-99-99"})


def test_propose_update_task_doi_thoi_luong_han_nhan_va_de_sau(snap):
    c = Ctx(snap=snap)
    # Đổi thời lượng, hạn chót, nhãn và cờ gấp cho t2 (t2 đang là hoc, 15p, urgent=True)
    r = run_tool(c, "propose_update_task", {"task_id": "t2", "duration": 90, "due": "2026-11-28", "label_id": "viec", "urgent": False})
    assert r["ok"] and c.ops[0].type == "update_task" and c.ops[0].risk == "medium"
    args = dict(c.ops[0].args)
    # điều kiện tiên quyết: giá trị cũ để app từ chối nếu việc đã đổi từ lúc Trợ lý đọc
    assert args.pop("original") == {
        "status": "inbox", "date": None, "start": None, "duration": 15, "due": "2026-11-24",
        "title": "Gửi email cho thầy hướng dẫn về đề cương", "label_id": "hoc", "urgent": True, "due_time": None, "remind_before": None,
    }  # fmt: skip
    assert args == {"task_id": "t2", "duration": 90, "due": "2026-11-28", "label_id": "viec", "urgent": False}

    # Không được sửa cùng việc 2 lần trong một lượt
    assert run_tool(c, "propose_update_task", {"task_id": "t2", "status": "later"})["replaced"] == ["op1"]  # bản mới thay bản cũ

    # Bỏ hạn ("") và chuyển sang Để sau cho t3 / t21
    r_clear = run_tool(c, "propose_update_task", {"task_id": "t3", "due": ""})
    assert r_clear["ok"] and {k: v for k, v in c.ops[1].args.items() if k != "original"} == {"task_id": "t3", "due": ""}
    r2 = run_tool(c, "propose_update_task", {"task_id": "t21", "status": "later"})
    assert r2["ok"] and "Để sau" in r2["preview"]

    # Không có thay đổi -> lỗi
    assert "Chưa có thay đổi" in run_tool(c, "propose_update_task", {"task_id": "t1", "duration": snap.tasks[0].duration})["error"]

    # Nhãn lạ hoặc việc đã xong -> lỗi
    assert "nhãn" in run_tool(c, "propose_update_task", {"task_id": "t1", "label_id": "khong-ton-tai"})["error"]
    assert "đã xong" in run_tool(c, "propose_update_task", {"task_id": "t22", "duration": 30})["error"]


def test_propose_update_task_va_guard_ops_kiem_trung_gio_va_luat(snap):
    # t20 đang ở 14:00–14:45 hôm nay (2026-11-22), ngay sau đó là t21 lúc 15:15–15:45
    c = Ctx(snap=snap)
    # Tăng t20 lên 60p (kết thúc 15:00) vẫn ổn dù t20 bắt đầu trước 14:30 hiện tại!
    ok = run_tool(c, "propose_update_task", {"task_id": "t20", "duration": 60})
    assert ok["ok"]

    # Tăng t20 lên 90p (14:00–15:30) đụng t21 (15:15–15:45): người dùng yêu cầu nên không chặn, đề xuất mang cờ trùng giờ
    c2 = Ctx(snap=snap)
    flagged = run_tool(c2, "propose_update_task", {"task_id": "t20", "duration": 90})
    assert flagged["ok"] and c2.ops[0].args["conflicts"][0]["title"] == "Rà soát biểu đồ báo cáo" and c2.ops[0].risk == "medium"
    # qua nửa đêm vẫn là vi phạm thật
    assert "24:00" in run_tool(Ctx(snap=snap), "propose_update_task", {"task_id": "t28", "duration": 240})["error"]

    # guard_ops giữ op hợp lệ, lọc op trùng giờ và gắn breaks_rule khi đụng luật nhớ
    s = snap.model_copy(deep=True)
    s.memories.append(Memory(id="m1", text="Nghỉ từ 14:45", kind="rule", rule=Rule(type="no_after", end=885)))
    ops = [
        Op(id="op1", type="update_task", args={"task_id": "t20", "duration": 60}, preview="kéo dài t20"),
        Op(id="op2", type="update_task", args={"task_id": "t20", "urgent": True}, preview="trùng t20"),
        Op(id="op3", type="update_task", args={"task_id": "t20", "duration": 90}, preview="đè t21"),
        Op(id="op4", type="update_task", args={"task_id": "t21", "duration": 90, "conflicts": []}, preview="cờ giả"),
    ]
    kept, notes = guard_ops(s, ops)
    assert [k.id for k in kept] == ["op1", "op4"]
    assert kept[0].args["breaks_rule"] == "Nghỉ từ 14:45" and kept[0].risk == "medium"
    # cờ được tính lại, không tin cờ có sẵn: t21 15:15–16:45 đụng Đi chợ 17:00? không; cờ rỗng bị bỏ
    assert "conflicts" not in kept[1].args
    assert len(notes) == 2


def test_telemetry_usage_cost_va_khong_luu_noi_dung_nhay_cam(snap, tmp_path, monkeypatch):
    tfile = tmp_path / "trace.jsonl"
    monkeypatch.setattr(main.settings, "telemetry_path", str(tfile))

    msgs = [
        AIMessage(
            "",
            tool_calls=[_call("get_day_brief", {"date": TOMORROW}, 1)],
            usage_metadata={"input_tokens": 1000, "output_tokens": 50, "total_tokens": 1050, "input_token_details": {"cache_read": 800}},
        ),
        AIMessage(
            "Ngày mai sáng còn trống lúc 8:00.",
            usage_metadata={"input_tokens": 1200, "output_tokens": 80, "total_tokens": 1280, "input_token_details": {"cache_read": 1000}},
        ),
    ]
    ub = extract_usage(msgs)
    assert ub == UsageBreakdown(input_tokens=2200, output_tokens=130, cached_tokens=1800, total_tokens=2330)
    # (400 * 0.10 + 1800 * 0.01 + 130 * 0.50) / 1_000_000 = 0.000123
    assert estimate_cost_usd("gpt-6-luna", ub) == 0.000123
    assert estimate_cost_usd("fake", ub) is None

    script = [
        AIMessage("", tool_calls=[_call("get_day_brief", {"date": TOMORROW}, 1)], usage_metadata=msgs[0].usage_metadata),
        AIMessage(
            "",
            tool_calls=[_call("propose_update_task", {"task_id": "t2", "duration": 90}, 2)],
            usage_metadata=msgs[0].usage_metadata,
        ),
        AIMessage("Mình đề xuất tăng thời lượng, bạn duyệt nhé.", usage_metadata=msgs[1].usage_metadata),
    ]
    main.app.state.graph = main.build_agent_graph(ScriptedModel(script))
    client = TestClient(main.app)
    secret_msg = "BÍ MẬT RIÊNG TƯ: chuẩn bị ngày mai giúp mình"
    r = client.post("/agent/chat", json={"message": secret_msg, "snapshot": json.loads(snap.model_dump_json(by_alias=True))})
    assert r.status_code == 200
    tid = next(json.loads(line[5:])["thread_id"] for line in r.text.splitlines() if line.startswith("data:") and '"thread_id"' in line)
    r2 = client.post("/agent/resume", json={"thread_id": tid, "decisions": [{"op_id": "op1", "accept": True}]})
    assert r2.json() == {"ok": True, "accepted": 1}

    lines = [json.loads(line) for line in tfile.read_text(encoding="utf-8").splitlines()]
    assert [x["ev"] for x in lines] == ["turn", "decision"]
    turn = lines[0]
    assert turn["tools_called"] == ["get_day_brief", "propose_update_task"]
    assert turn["ops_proposed"] == 1 and turn["guard_dropped"] == 0
    assert turn["cached_tokens"] > 0
    raw = tfile.read_text(encoding="utf-8")
    assert "BÍ MẬT RIÊNG TƯ" not in raw
    assert "duyệt nhé" not in raw

    # Record trực tiếp cũng an toàn nếu đường dẫn lỗi / None
    record_event(None, {"ev": "noop"})
