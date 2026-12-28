"""Mẫu thông báo 28/12, bản hai: thẻ cảnh hồ thấp, điều chính viết to, nút có nền. Khung ngoài, biểu tượng và giờ do Android vẽ.
Chạy: python thong_bao.py <anh-ra.jpg>"""
import sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
G = Path(__file__).resolve().parents[5]
sys.path.insert(0, str(G / "scripts"))
from xem_widget import D, NEN, RES, px
ICON = (G / "public/icon-192.png").as_uri()
CSS = """@font-face{font-family:N;src:url(%s)}*{box-sizing:border-box}body{margin:0;padding:24px;background:#2b3350;color:#fff;font-family:Roboto,'Segoe UI',sans-serif}
.hg{display:flex}.p{position:absolute}h5{margin:0 0 7px;font:15px Roboto,'Segoe UI';color:#dfe4f5}.cot{margin-right:30px;width:372px}
.tb{width:372px;background:#f3f1f6;color:#17181c;border-radius:26px;padding:13px 16px 14px;margin-bottom:20px;display:flex;gap:13px}.toi .tb{background:#23252c;color:#f1f1f5}
.tb>img{width:40px;height:40px;border-radius:50%%;flex:none}.dau{font-size:13px;color:#6b6d76;margin:1px 0 8px}.toi .dau{color:#a9abb6}
.the{position:relative;overflow:hidden;border-radius:16px;width:287px;color:#fff}.t{font-family:N;line-height:1.22;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.s{font-size:14px;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mo{color:#FFD2A1;font-weight:500}
.n{display:flex;gap:7px;margin-top:9px}.n span{flex:1 1 auto;padding:0 9px;height:38px;border-radius:11px;text-align:center;font:500 13.5px/38px Roboto,'Segoe UI';background:#1c235016;white-space:nowrap}.toi .n span{background:#ffffff1c}
.n span.c,.toi .n span.c{background:#24407a;color:#fff}.toi .n span.c{background:#FFF3E0;color:#1c2350}""" % (RES / "font/newsreader.ttf").as_uri()


def nen(c, w, h, nuoc, trai=.88, giua=.62, phai=.05):
    r = max(w * 1.05, nuoc / .346, (h - nuoc) / .2797); n = NEN[c]
    return (f'<div class=p style="inset:0;background:url({D}/canh_{c}.webp) {w - r:.0f}px {nuoc - r * .346:.0f}px/{r:.0f}px auto no-repeat"></div>'
            f'<div class=p style="inset:0;background:linear-gradient(90deg,rgba({n},{trai}),rgba({n},{giua}) 50%,rgba({n},{phai}))"></div>')


def vat(ten, x, day, co): return f'<div class=p style="{px(left=x, top=day - co, width=co, height=co)};background:url({D}/dai_{ten}.webp) 100% 0/600% 100%"></div>'
def the(c, h, s, nuoc=None, **k): return f'<div class=the style="height:{h}px;background:rgb({NEN[c]})">{nen(c, 287, h, nuoc or h * .6, **k)}{s}</div>'
def nut(*ds): return '<div class=n>' + "".join(f'<span class="{"c" if i == 0 else ""}">{d}</span>' for i, d in enumerate(ds)) + "</div>" if ds else ""
def tb(dau, th, *ds): return f'<div class=tb><img src="{ICON}"><div><div class=dau>{dau}</div>{th}{nut(*ds)}</div></div>'
def chu(x, y, w, s): return f'<div class=p style="left:{x}px;top:{y}px;width:{w}px">{s}</div>'


def viec(c="day"):
    s = vat("thuyen" if c in ("day", "dawn", "rain") else "den", 170, 87, 62) + chu(14, 10, 190, '<div class="s mo">09:15 đến 10:00</div><div class=t style="font-size:23px">Học tiếng Anh</div>') + '<div class=p style="left:0;right:0;bottom:0;height:46px;background:linear-gradient(#0000,#000a)"></div>' + chu(14, 74, 262, '<div class=s style="font-size:13.5px">Sau đó 14:00 Gọi điện chốt tiến độ</div>')
    return tb("Nhịp · Đến giờ", the(c, 100, s, 62), "Tập trung", "Xong", "Nhắc sau 10 phút")


def quen(c="sunset"):
    o = ""
    for i, (n, x) in enumerate(zip(("T3", "T4", "T5", "T6", "T7", "CN", "Nay"), (1, 0, 1, 0, 1, 1, 2))):
        X = 14 + i * 38
        v = f'<circle cx=11 cy=11 r=10 fill="#FFD2A1"/><path d="M6.7 11.4l3 3l5.7-6.2" stroke="#1C2350" stroke-width=2 stroke-linecap=round stroke-linejoin=round />' if x == 1 else f'<circle cx=11 cy=11 r=9.4 stroke="{"#FFD2A1" if x == 2 else "#ffffff80"}" stroke-width={"2" if x == 2 else "1.4"} {"" if x == 2 else ""}/>'
        o += f'<div class=p style="left:{X}px;top:45px;width:30px;text-align:center"><svg width=22 height=22 fill=none style="display:block;margin:0 auto 3px">{v}</svg><span style="font-size:12.5px;{"color:#FFD2A1;font-weight:600" if x == 2 else ""}">{n}</span></div>'
    return tb("Nhịp · Thói quen", the(c, 96, chu(14, 8, 260, '<div class=hg style="justify-content:space-between;align-items:baseline"><div class=t style="font-size:22px">Đọc sách</div><div class="s mo">2 ngày liền</div></div>') + o, 60, giua=.72, phai=.5), "Đã làm", "Nhắc sau 10 phút")


def sang(c="dawn"):
    d = "".join(f'<div class=hg style="gap:11px;height:23px;align-items:center"><span class="s mo" style="width:40px">{g}</span><span class=s style="flex:1">{t}</span></div>' for g, t in (("09:15", "Học tiếng Anh"), ("14:00", "Gọi điện chốt tiến độ"), ("15:15", "Rà soát biểu đồ")))
    return tb("Nhịp · 7:00", the(c, 137, chu(14, 9, 250, '<div class=t style="font-size:23px">Hôm nay có 5 việc</div>') + chu(14, 41, 250, d) + chu(14, 111, 250, '<div class=s style="font-size:13.5px">và 2 việc nữa</div>'), 80, trai=.92, giua=.76, phai=.12), "Mở Hôm nay", "Xem Lịch")


def phien(c="day"):
    s = chu(14, 9, 259, '<div class=hg style="justify-content:space-between;align-items:baseline"><div class=t style="font-size:23px">Xong 25 phút</div><div class=s><span class=mo>70/120</span> phút</div></div>')
    s += '<div class=p style="left:14px;right:14px;top:72px;height:5px;border-radius:3px;background:#ffffff4d"><div style="width:58%;height:100%;border-radius:3px;background:#FFD2A1"></div></div>' + vat("thuyen" if c == "day" else "den", 14 + 259 * .58 - 23, 77, 46)
    return tb("Nhịp · Hết phiên", the(c, 90, s, 58, giua=.66, phai=.38), "Nghỉ 5 phút", "Làm tiếp 25 phút")


def o_so(c, so, don):
    """Ô nhỏ bên phải: một con số có nghĩa trên nền cảnh hồ."""
    return f'<div style="position:relative;overflow:hidden;width:48px;height:48px;border-radius:14px;flex:none;color:#fff;text-align:center;background:linear-gradient(rgba({NEN[c]},.5),rgba({NEN[c]},.82)),url({D}/canh_{c}.webp) 96% 60%/190px"><div style="font:24px/29px N;padding-top:2px">{so}</div><div style="font:500 12px/12px Roboto,\'Segoe UI\';color:#FFD2A1">{don}</div></div>'


def vong(phan, toi):
    k = 2 * 3.14159 * 20
    return f'<svg width=48 height=48 viewBox="0 0 48 48" fill=none style="flex:none"><circle cx=24 cy=24 r=20 stroke="{"#ffffff2e" if toi else "#1c235024"}" stroke-width=5 /><circle cx=24 cy=24 r=20 stroke="#F0994A" stroke-width=5 stroke-linecap=round stroke-dasharray="{k * phan:.1f} {k:.1f}" transform="rotate(-90 24 24)"/><text x=24 y=28.5 text-anchor=middle fill="{"#fff" if toi else "#1c2350"}" style="font:600 12.5px Roboto,\'Segoe UI\'">{phan * 100:.0f}%</text></svg>'


def nho(toi=False):
    n = "night" if toi else ""
    hac = f'<img src="{D}/vat_den.webp" style="border-radius:0;width:46px;height:46px">'
    return "".join(f'<div class=tb style="margin-bottom:9px;align-items:center"><img src="{ICON}"><div style="flex:1;min-width:0"><div style="font-weight:600;font-size:15px">{t}</div><div class=s>{x}</div></div>{a}</div>' for t, x, a in (
        ("Học tiếng Anh", "09:15 đến 10:00", o_so(n or "day", 45, "phút")), ("Đọc sách", "Làm tiếp để giữ chuỗi 12 ngày", o_so(n or "sunset", 12, "ngày")), ("Thể dục", "Bắt đầu lại từ hôm nay nhé", hac), ("Xong 25 phút", "Hôm nay 70/120 phút", vong(.58, toi))))


def vui(c="night"):
    s = "".join(f'<div class=p style="{px(left=x - k * .25, top=y - k * .2, width=k * 1.5, height=k * 1.5)};background:radial-gradient(closest-side,#ffb45c66,#ffb45c00)"></div><img class=p src="{D}/vat_den.webp" style="{px(left=x, top=y, width=k)};transform:rotate({g}deg)">' for x, y, k, g in ((142, 62, 46, -8), (190, 52, 34, -12), (104, 78, 32, -4), (222, 45, 27, -14), (76, 58, 25, -8)))
    return tb("Nhịp · Tin vui", the(c, 142, s + chu(14, 10, 250, '<div class=t style="font-size:24px">Hôm nay xong hết rồi</div>') + chu(14, 113, 260, '<div class=s><span class=mo>5 việc</span> xong, <span class=mo>70 phút</span> tập trung</div>'), 92, trai=.5, giua=.18, phai=0))


if __name__ == "__main__":
    g = lambda t, s: f"<h5>{t}</h5>{s}"
    than = (
            f'<div class=cot>{g("Nhắc việc", viec())}{g("Thói quen", quen())}</div><div class=cot>{g("Buổi sáng", sang())}{g("Hết phiên", phien())}</div><div class=cot>{g("Dịp vui", vui())}{g("Lúc chưa kéo mở", nho())}</div><div class="cot toi">{g("Máy để nền tối", viec("night"))}{nho(True)}</div>')
    with tempfile.TemporaryDirectory() as t, sync_playwright() as p:
        f = Path(t) / "x.html"; f.write_text(f"<!doctype html><meta charset=utf-8><style>{CSS}</style><div class=hg>{than}</div>", encoding="utf-8")
        b = p.chromium.launch(channel="chrome"); q = b.new_page(viewport={"width": 1630, "height": 300}, device_scale_factor=1.5)
        q.goto(f.as_uri()); q.wait_for_timeout(400); q.screenshot(path=sys.argv[1], type="jpeg", quality=91, full_page=True); b.close()
