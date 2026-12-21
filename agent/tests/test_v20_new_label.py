"""v20: Trợ lý tạo nhãn mới ngay trong đề xuất thêm việc / chuỗi (new_label), một nhãn cho cả nhóm."""

from app.guard import guard_ops
from app.prompts import STATIC
from app.schemas import Label, Snapshot
from app.tools import Ctx, run_tool

TODAY = "2026-11-22"


def snapshot(**over) -> Snapshot:
    base = dict(
        today=TODAY,
        now_minutes=600,
        version="v20",
        labels=[Label(id="canhan", name="Cá nhân"), Label(id="viec", name="Công việc"), Label(id="ld", name="Lịch Dạy")],
        supports_series=True,
        supports_new_label=True,
    )
    return Snapshot(**(base | over))


def series(title, day, start, **extra):
    return {"title": title, "first_date": "2026-11-23", "weekdays": [day], "start": start, "duration": 45} | extra


def test_mot_nhan_moi_cho_ca_nhom_trong_luot():
    ctx = Ctx(snap=snapshot(labels=[Label(id="canhan", name="Cá nhân")]))
    r1 = run_tool(ctx, "propose_add_series", series("10A13", 0, "13:45", new_label="Lịch dạy"))
    r2 = run_tool(ctx, "propose_add_series", series("11A05", 3, "08:55", new_label="  lich   DAY "))
    r3 = run_tool(ctx, "propose_add_task", {"title": "Họp phụ huynh 10A13", "date": "2026-11-28", "new_label": "LỊCH DẠY"})
    assert r1["ok"] and r2["ok"] and r3["ok"]
    assert [op.args.get("new_label") for op in ctx.ops] == ["Lịch dạy"] * 3
    assert all(op.args.get("label_id") is None for op in ctx.ops)
    assert "nhãn mới “Lịch dạy”" in r1["preview"] and "nhãn mới “Lịch dạy”" in r3["preview"]
    # guard phát lại: vẫn đúng một tên nhãn
    kept, notes = guard_ops(ctx.snap, ctx.ops)
    assert not notes and [op.args.get("new_label") for op in kept] == ["Lịch dạy"] * 3


def test_trung_ten_nhan_co_san_thi_dung_lai():
    ctx = Ctx(snap=snapshot())
    run_tool(ctx, "propose_add_series", series("10A13", 0, "13:45", new_label="lịch dạy"))
    run_tool(ctx, "propose_add_task", {"title": "Chấm bài", "new_label": "Lich day"})
    assert [op.args.get("label_id") for op in ctx.ops] == ["ld", "ld"]
    assert not any("new_label" in op.args for op in ctx.ops)


def test_loi_nhan_moi_va_app_cu():
    ctx = Ctx(snap=snapshot())
    both = run_tool(ctx, "propose_add_task", {"title": "A", "label_id": "viec", "new_label": "Mới"})
    assert "không cả hai" in both["error"]
    long = run_tool(ctx, "propose_add_task", {"title": "A", "new_label": "x" * 31})
    assert "30 ký tự" in long["error"]
    old = Ctx(snap=snapshot(supports_new_label=False))
    assert "chưa tạo được nhãn mới" in run_tool(old, "propose_add_series", series("10A13", 0, "13:45", new_label="Lịch dạy"))["error"]
    assert not ctx.ops and not old.ops
    # đề xuất có new_label gửi cho app cũ bị guard bỏ
    ok = Ctx(snap=snapshot())
    run_tool(ok, "propose_add_task", {"title": "A", "new_label": "Nhóm mới"})
    run_tool(ok, "propose_add_series", series("B", 1, "09:00", new_label="Nhóm mới"))
    kept, notes = guard_ops(snapshot(supports_new_label=False), ok.ops)
    assert not kept and len(notes) == 2


def test_loi_nhac_nhan_moi():
    assert "new_label" in STATIC and "Không nhãn có sẵn nào hợp" in STATIC
