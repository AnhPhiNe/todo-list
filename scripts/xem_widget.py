"""Ảnh xem trước widget (drawable-nodpi/xem_*.webp), dựng bằng trang web với cùng công thức của TranhHo.java.

Chạy: python scripts/xem_widget.py [anh-tong-hop.png]
"""
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

GOC = Path(__file__).resolve().parents[1]
RES = GOC / "android/app/src/main/res"
D = (RES / "drawable-nodpi").as_uri()
NEN = {"dawn": "62,58,104", "day": "20,52,92", "sunset": "52,32,74", "rain": "22,48,58", "night": "16,22,58"}
TI_LE, CHAN_NUOC = 0.6256, 0.553
O = '<svg width=22 height=22 viewBox="0 0 22 22" fill=none><circle cx=11 cy=11 r=9 stroke="#fffc" stroke-width=1.7 /></svg>'
X = '<svg width=22 height=22 viewBox="0 0 22 22" fill=none><circle cx=11 cy=11 r=9.8 fill="#FFD2A1"/><path d="M6.9 11.4l2.8 2.8l5.6-6" stroke="#1C2350" stroke-width=2 stroke-linecap=round stroke-linejoin=round /></svg>'
CSS = """@font-face{font-family:N;src:url(%s)}*{box-sizing:border-box}body{margin:0;padding:20px;background:#8f86b8;font-family:Roboto,'Segoe UI',sans-serif;color:#fff}
.w{position:relative;overflow:hidden;border-radius:26px;margin:0 14px 14px 0;flex:none}.p{position:absolute}.hg{display:flex}
.t{font-family:N;line-height:1.24;text-shadow:0 1px 3px #0009;white-space:nowrap}.s{text-shadow:0 1px 3px #0009;white-space:nowrap;line-height:1.2}
.ds{position:absolute;inset:0;display:flex;flex-direction:column}.d{flex:1 1 0;display:flex;align-items:center;min-height:0;white-space:nowrap}.d i{display:grid;place-items:center}.d span{flex:1;overflow:hidden;text-overflow:ellipsis}
.d em{font:500 14px Roboto,'Segoe UI';color:#FFD2A1;margin:0 16px 0 10px}.x span{color:#C5CAE0;text-decoration:line-through}.k{margin:0 8px;background:#ffffff26;border-radius:15px;font-weight:500}.k em{margin-right:8px}.them{color:#FFD2A1;font-size:14px;font-weight:500;padding-left:16px}
.nut{background:#FFF3E0;color:#1c2350;border-radius:14px;text-align:center;font:500 14.5px/40px Roboto,'Segoe UI'}""" % (RES / "font/newsreader.ttf").as_uri()


def px(**k):
    return ";".join(f"{a}:{b:.1f}px" for a, b in k.items())


def canh(c, rong, x, y, cao, tan):
    n, a = NEN[c], min(35, tan * 100)
    return f'<div class=p style="{px(left=0, top=0, height=cao)};right:0;background:linear-gradient(rgba({n},.3),rgba({n},0) {a}%,rgba({n},0) {tan * 100}%,rgb({n}) 98%),url({D}/canh_{c}.webp);background-size:100% 100%,{rong:.1f}px {rong * TI_LE:.1f}px;background-position:0 0,{x:.1f}px {y:.1f}px"></div>'


def vat(c, phan, x, y, co):
    den, i = c in ("night", "sunset"), max(0, min(5, int(phan * 5 + 0.5)))
    q = f'<div class=p style="{px(left=x + co * 0.05, top=y + co * 0.76, width=co * 0.9, height=co * 0.48)};background:radial-gradient(closest-side,#ffc98a8c,#ffc98a00)"></div>' if den else ""
    return q + f'<div class=p style="{px(left=x, top=y, width=co, height=co)};background:url({D}/dai_{"den" if den else "thuyen"}.webp) {i * 20}% 0/600% 100%"></div>'


def khung(ten, c, w, h, trong):
    return f'<div class=w data-n={ten} style="width:{w}px;height:{h}px;background:rgb({NEN[c]})">{trong}</div>'


def dong(ds, cho, tich, co, viec, dau, day):
    hien = ds if len(ds) <= cho else ds[: max(1, cho - 1)]
    s = ""
    for i, (ten, gio, xong) in enumerate(hien):
        k = viec and i == 0 and not xong
        s += f'<div class="d {"x" if xong else ""} {"k" if k else ""}"><i style="width:{tich - 8 if k else tich}px">{X if xong else O}</i><span style="font-size:{co}px;margin-right:{0 if viec else 10}px">{ten}</span>{f"<em>{gio}</em>" if viec else ""}</div>'
    if len(hien) < len(ds) and cho > 1:
        s += f'<div class="d them">Xem thêm {len(ds) - len(hien)}{" việc" if viec else ""}</div>'
    s += "<div class=d></div>" * max(0, cho - len(ds))
    return f'<div class=ds style="padding:{dau}px 0 {day}px">{s}</div>'


def hom_nay(c, w, h, ds, xong):
    con, dau = len(ds), max(96, min(114, h - 166)) if h >= 220 else 70
    phan, to = xong / max(1, xong + con), dau > 90
    if con:
        nuoc, r = dau - (42 if to else 26), max(w, 322)
        s = canh(c, r, w - r, nuoc - r * TI_LE * CHAN_NUOC, dau + (48 if to else 30), 0.5)
        if w >= 250:
            co = 70 if to else 54
            s += vat(c, phan, w * 0.52, dau - co - 2, co)
        s += dong(ds, max(1, min(12, (h - dau - 6) // 29)), 50, 15, True, dau, 6)
    else:
        cao = h + 30
        r = max(w, cao / TI_LE)
        y = (cao - r * TI_LE) * 0.62
        co = min(92, h * 0.52)
        s = canh(c, r, (w - r) / 2, y, cao, 0.8) + vat(c, phan, w * 0.37, min(h - 16, y + r * TI_LE * CHAN_NUOC + co * 0.62) - co, co)
    nhan = "Đã xong" if w < 230 else "Hôm nay đã xong"
    s += f'<div class=p style="left:18px;top:12px"><div class=t style="font-size:{20 if w < 230 else 25}px">{f"Còn {con} việc" if con else "Xong hết rồi"}</div><div class=s style="font-size:13.5px;margin-top:6px">{nhan} {xong}/{xong + con}</div></div>'
    s += '<div class="p nut" style="right:12px;top:12px;width:40px;height:40px;font:300 28px/38px sans-serif">+</div>'
    return khung("hom_nay", c, w, h, s)


def thoi_quen(c, w, h, ds):
    x, r = sum(d[2] for d in ds), max(w, 240)
    s = canh(c, r, (w - r) * 0.08, 0, 98, 0.4)
    for a, b, n in [(59, 30, 15), (35, 38, 12), (83, 38, 9), (21, 30, 9)][:x]:
        s += f'<div class=p style="{px(left=w - a + n / 2 - n * 1.3, top=b - n * 0.5, width=n * 2.6, height=n * 2.6)};background:radial-gradient(closest-side,#ffb05c59,#ffb05c00)"></div><img class=p src="{D}/den_troi.webp" style="{px(left=w - a, top=b, width=n)}">'
    s += f'<div class=p style="left:14px;top:9px"><div class=t style="font-size:19px">Thói quen</div><div class=s style="font-size:13px;margin-top:3px">{x}/{len(ds)} xong</div></div>'
    return khung("thoi_quen", c, w, h, s + dong(ds, max(1, min(12, (h - 57) // 27)), 44, 14.5, False, 53, 4))


def tap_trung(c, w, h, b, ten, con):
    cao = h * 0.91
    r = max(w, cao / TI_LE)
    huy = "" if h < 135 else f'<img src="{D}/the_{b}.webp" style="flex:1;min-height:0;object-fit:contain">'
    s = canh(c, r, w - r, 0, cao, 0.45) + f'<div class=ds style="padding:10px;justify-content:center;text-align:center">{huy}<div class=t style="font-size:18px">{ten}</div><div class=s style="font-size:13px;margin-top:3px">{con}</div><div class=nut style="margin-top:7px">Học 25 phút</div></div>'
    return khung("tap_trung", c, w, h, s)


V = [("Học tiếng Anh", "09:15", 0), ("Gọi điện chốt tiến độ với nhóm thiết kế", "14:00", 0), ("Rà soát biểu đồ báo cáo", "15:15", 0), ("Đi chợ", "17:00", 0), ("Tổng kết tuần", "21:30", 0)]
Q = [("Đọc sách 20 trang", "", 0), ("Ngủ trước 23h", "", 0), ("Thiền 10 phút", "", 1), ("Thể dục", "", 1)]


def bo(c, xong, b, ten, con):
    return f"<div style='width:340px'>{hom_nay(c, 313, 264, V, xong)}<div class=hg>{thoi_quen(c, 147, 169, Q)}{tap_trung(c, 147, 169, b, ten, con)}</div></div>"


def main():
    than = bo("night", 7, 3, "Hạng Vàng", "còn 12h tới 2 sao") + bo("day", 3, 0, "Hạng Sắt", "còn 3h20 tới 2 sao") + bo("sunset", 5, 1, "Hạng Đồng", "còn 6h tới 3 sao")
    than += f"<div style='width:340px'>{hom_nay('night', 313, 169, [], 8)}{hom_nay('dawn', 313, 169, V[1:4], 4)}<div class=hg>{hom_nay('rain', 180, 112, V[3:4], 4)}{tap_trung('dawn', 117, 112, 0, 'Hạng Sắt', 'còn 3h20 tới 2 sao')}</div></div>"
    than += f"<div style='width:420px'>{hom_nay('sunset', 390, 380, V * 2, 2)}{hom_nay('night', 390, 112, V[:1], 0)}</div>"
    with tempfile.TemporaryDirectory() as t, sync_playwright() as p:
        f = Path(t) / "w.html"
        f.write_text(f"<!doctype html><meta charset=utf-8><style>{CSS}</style><div class=hg>{than}</div>", encoding="utf-8")
        b = p.chromium.launch(channel="msedge")
        g = b.new_page(viewport={"width": 1810, "height": 510}, device_scale_factor=2)
        g.goto(f.as_uri())
        g.wait_for_timeout(600)
        if len(sys.argv) > 1:
            g.screenshot(path=sys.argv[1])
        for n in ("hom_nay", "thoi_quen", "tap_trung"):
            anh = Path(t) / "x.png"
            g.locator(f"[data-n={n}]").first.screenshot(path=str(anh))
            im = Image.open(anh).convert("RGBA")
            m = Image.new("L", im.size, 0)
            ImageDraw.Draw(m).rounded_rectangle((0, 0, im.width - 1, im.height - 1), 52, fill=255)
            im.putalpha(m)
            im.save(RES / f"drawable-nodpi/xem_{n}.webp", quality=88)
        b.close()


if __name__ == "__main__":
    main()
