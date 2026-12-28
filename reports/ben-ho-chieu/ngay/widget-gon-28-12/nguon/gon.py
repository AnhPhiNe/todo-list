"""Mẫu gọn cho widget và thông báo: chỉ giữ việc, giờ, còn mấy việc và nút bấm. Chạy: python gon.py <thu-muc-ra>"""
import sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
G = Path(__file__).resolve().parents[5]
sys.path.insert(0, str(G / "scripts"))
from xem_widget import D, NEN, O, RES, px, hom_nay as hom_nay_to, V
ICON = (G / "public/icon-192.png")
CSS = """@font-face{font-family:N;src:url(%s)}*{box-sizing:border-box}body{margin:0;padding:22px;background:#2b3350;color:#fff;font-family:Roboto,'Segoe UI',sans-serif}
.hg{display:flex}.p{position:absolute}h4{margin:0 0 10px;font:500 17px Roboto,'Segoe UI'}h5{margin:0 0 6px;font:14px Roboto,'Segoe UI';color:#cfd6ee}
.w{position:relative;overflow:hidden;border-radius:24px;flex:none}.t{font-family:N;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.s{white-space:nowrap;font-size:14px;line-height:1.3}
.mo{color:#FFD2A1;font-weight:500}.nut{background:#FFF3E0;color:#1c2350;border-radius:12px;text-align:center;font:500 14.5px/40px Roboto,'Segoe UI';flex:none}
.r{display:flex;align-items:center;gap:10px;padding:0 16px 0 14px;white-space:nowrap}.r svg{flex:none;width:22px}.r span{flex:1;overflow:hidden;text-overflow:ellipsis;font-size:15px}.r em{font:500 14px Roboto,'Segoe UI';color:#FFD2A1}
.may{width:384px;height:640px;border-radius:26px;padding:24px 24px 0;background:linear-gradient(160deg,#cba6dc,#f0cf8a 48%%,#8f8bd0);position:relative;margin-right:22px;flex:none}.may .w{box-shadow:none}
.tb{width:372px;background:#f3f1f6;color:#17181c;border-radius:24px;padding:13px 16px;margin-bottom:12px;display:flex;gap:13px;font-size:14px}.tb>img{width:40px;height:40px;border-radius:50%%;flex:none}.tb b{font-weight:600;font-size:15px}.tb .g{color:#6b6d76;font-size:12.5px;margin-left:7px}
.tb .n{display:flex;gap:20px;margin-top:11px;font-weight:600;font-size:14px;color:#33405e}.tb .x{line-height:1.4;margin-top:2px}.tb .th{height:5px;border-radius:3px;background:#d4d3de;margin-top:9px}.tb .th i{display:block;height:100%%;border-radius:3px;background:#4a68b5}
.tb .a{position:relative;overflow:hidden;border-radius:14px;margin-top:10px;height:150px;color:#fff}""" % (RES / "font/newsreader.ttf").as_uri()


def nen(c, w, h, nuoc, mo=.70, phai=.30, r=None):
    """Cảnh chỉ còn là nền: phủ màu tối đều, hé dần về bên phải."""
    r = r or max(w * 1.05, (h - nuoc) / (.6256 * .447), nuoc / (.6256 * .553)); n = NEN[c]
    return (f'<div class=p style="inset:0;background:url({D}/canh_{c}.webp) {w - r:.0f}px {nuoc - r * .6256 * .553:.0f}px/{r:.0f}px auto no-repeat"></div>'
            f'<div class=p style="inset:0;background:linear-gradient(90deg,rgba({n},{mo + .2}),rgba({n},{mo}) 55%,rgba({n},{phai}))"></div>')


def khung(c, w, h, s): return f'<div class=w style="width:{w}px;height:{h}px;background:rgb({NEN[c]})">{s}</div>'


def tiep(c, gio, ten, con):
    s = nen(c, 336, 80, 50) + f'<div class=p style="left:17px;top:11px;width:220px"><div class="s mo">{gio}</div><div class=t style="font-size:21px;margin-top:1px">{ten}</div></div>'
    s += '<div class="p nut" style="right:14px;top:19px;width:72px;line-height:42px">Xong</div>'
    return khung(c, 336, 80, s)


def hom_nay(c, ds, xong, w=336, h=181):
    con = len(ds); tong = con + xong
    s = nen(c, w, h, 96, .82, .72) if con > 1 else nen(c, w, h, 112, .62, .12)
    if not con:
        return khung(c, w, h, nen(c, w, h, 100, .5, .05) + f'<div class=p style="left:17px;top:15px"><div class=t style="font-size:23px">{"Xong hết rồi" if xong else "Hôm nay chưa có việc"}</div><div class=s>{f"Đã xong {xong}/{xong}" if xong else ""}</div></div><div class="p nut" style="left:17px;bottom:15px;width:104px">Thêm việc</div>')
    dai = w - 17 - 74; di = dai * xong / tong
    s += f'<div class="p hg" style="left:17px;top:10px;width:{dai}px;align-items:baseline;gap:9px"><div class=t style="font-size:21px">Còn {con} việc</div><div class=s>xong {xong}/{tong}</div></div>'
    s += f'<div class=p style="left:17px;top:48px;width:{dai}px;height:3px;border-radius:2px;background:#ffffff40"></div><div class=p style="left:17px;top:48px;width:{di:.0f}px;height:3px;border-radius:2px;background:#FFD2A1"></div>'
    s += '<div class="p nut" style="right:13px;top:10px;width:42px;height:42px;font:300 28px/40px sans-serif">+</div>'
    hien = ds if con <= 4 else ds[:3]; co = 44 if con == 1 else min(36, 120 / len(hien + ([1] if con > 4 else [])))
    s += f'<div class=p style="left:0;right:0;top:57px">' + "".join(f'<div class=r style="height:{co}px">{O}<span style="{"font:21px/1.3 N" if con == 1 else "font-weight:600" if i == 0 else ""}">{t}</span><em>{g}</em></div>' for i, (t, g, _) in enumerate(hien))
    s += (f'<div class=r style="height:{co}px"><em style="margin-left:33px">Xem thêm {con - 3} việc</em></div>' if con > 4 else "") + "</div>"
    return khung(c, w, h, s)


def quen(c, ten, x, n):
    s = nen(c, 157, 80, 46, .70, .42) + f'<div class="p hg" style="left:14px;right:14px;top:10px;justify-content:space-between"><div class=s>Thói quen</div><div class="s mo">{x}/{n}</div></div>'
    return khung(c, 157, 80, s + f'<div class="p r" style="left:0;right:0;top:35px;height:36px;padding:0 12px 0 13px">{O}<span style="font-weight:500">{ten}</span></div>')


def hoc(c, da, muc):
    s = nen(c, 157, 80, 46, .70, .42) + f'<div class=p style="left:14px;top:8px"><div class=s><span class=mo>{da}/{muc}</span> phút hôm nay</div></div>'
    return khung(c, 157, 80, s + '<div class="p nut" style="left:11px;right:11px;bottom:9px;line-height:36px">Học 25 phút</div>')


def man(ten, *hang):
    return f'<div><h4>{ten}</h4><div class=may>' + "".join(f'<div style="margin-bottom:22px" class=hg>{h}</div>' for h in hang) + "</div></div>"


def tb(ten, phu, nut, gio="bây giờ", them="", to=""):
    return f'<div class=tb><img src="{ICON.as_uri()}"><div style="flex:1;min-width:0"><b>{ten}</b><span class=g>{gio}</span><div class=x>{phu}</div>{them}{to}<div class=n>{"".join(f"<span>{n}</span>" for n in nut)}</div></div></div>'


def tranh(c, a, b): return f'<div class=a style="background:linear-gradient(90deg,#0009,#0000 80%),url({D}/canh_{c}.webp) 50% 62%/110%"><div style="padding:14px 16px"><div class=t style="font-size:24px">{a}</div><div class=s>{b}</div></div></div>'


if __name__ == "__main__":
    ra = Path(sys.argv[1]); c2 = '<div style="width:22px;flex:none"></div>'
    to = hom_nay_to("day", 336, 283, V[:2], 1).replace("class=w ", "class=w ")
    w = (man("Hiện tại: một widget gần nửa màn", to) + man("Mẫu gọn, ban ngày", tiep("day", "Tiếp theo · 09:15", "Học tiếng Anh", 2), hom_nay("day", V[:3], 2), quen("day", "Đọc sách", 1, 4) + c2 + hoc("day", 45, 120))
         + man("Buổi tối, nhiều việc", tiep("night", "Tiếp theo · 21:30", "Tổng kết tuần và lên kế hoạch", 6), hom_nay("night", V + V[:1], 6), quen("night", "Ngủ trước 23h", 3, 4) + c2 + hoc("night", 95, 120))
         + man("Còn ít hoặc hết việc", hom_nay("sunset", V[3:4], 4), hom_nay("rain", [], 5), hom_nay("dawn", [], 0)))
    cu = "<div style='margin-right:34px'><h4>Hiện tại, khi kéo mở</h4>" + tb("Học tiếng Anh", "09:15, trong 45 phút", ["Tập trung", "Xong", "Nhắc sau 10 phút"], to=tranh("day", "09:15 đến 10:00", "Sau đó: 14:00 Gọi điện")) + tb("Xong 25 phút", "Học tiếng Anh", ["Nghỉ 5 phút", "Làm tiếp 25 phút"], to=tranh("day", "70/120 phút", "Hôm nay")) + "</div>"
    moi = "<div style='margin-right:34px'><h4>Mẫu gọn</h4><h5>Nhắc việc</h5>" + tb("Học tiếng Anh", "09:15 đến 10:00<br>Sau đó 14:00 Gọi điện chốt tiến độ", ["Tập trung", "Xong", "Nhắc sau 10 phút"]) + "<h5>Hết phiên</h5>" + tb("Xong 25 phút", "Hôm nay 70/120 phút", ["Nghỉ 5 phút", "Làm tiếp 25 phút"], them="<div class=th><i style='width:58%'></i></div>") + "<h5>Thói quen</h5>" + tb("Đọc sách", "Đã làm 3 ngày liền", ["Đã làm", "Nhắc sau 10 phút"]) + "</div>"
    moi2 = "<div><h4>&nbsp;</h4><h5>Buổi sáng</h5>" + tb("Hôm nay có 5 việc", "09:15 Học tiếng Anh<br>14:00 Gọi điện chốt tiến độ<br>15:15 Rà soát biểu đồ, và 2 việc nữa", ["Mở Hôm nay"], "7:00") + "<h5>Dịp vui, mới có tranh</h5>" + tb("Hôm nay xong hết rồi", "Xong cả 5 việc. Nghỉ một chút nhé.", [], to=tranh("sunset", "", "")).replace("<div class=n></div>", "") + "</div>"
    with tempfile.TemporaryDirectory() as t, sync_playwright() as p:
        b = p.chromium.launch(channel="chrome")
        for ten, than, W in (("widget-gon", w, 1668), ("thong-bao-gon", cu + moi + moi2, 1228)):
            f = Path(t) / "x.html"; f.write_text(f"<!doctype html><meta charset=utf-8><style>{CSS}</style><div class=hg>{than}</div>", encoding="utf-8")
            g = b.new_page(viewport={"width": W, "height": 400}, device_scale_factor=1.5); g.goto(f.as_uri()); g.wait_for_timeout(400); g.screenshot(path=str(ra / f"{ten}.jpg"), quality=90, full_page=True, type="jpeg")
        b.close()
