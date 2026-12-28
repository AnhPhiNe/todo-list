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
O = '<svg width=24 height=24 viewBox="0 0 24 24" fill=none><circle cx=12 cy=12 r=9.5 stroke="#fff" stroke-width=1.7 /></svg>'
X = '<svg width=24 height=24 viewBox="0 0 24 24" fill=none><circle cx=12 cy=12 r=10.3 fill="#FFD2A1"/><path d="M7.4 12.4l3 3l6-6.4" stroke="#1C2350" stroke-width=2 stroke-linecap=round stroke-linejoin=round /></svg>'
CSS = """@font-face{font-family:N;src:url(%s)}*{box-sizing:border-box}body{margin:0;padding:20px;background:#8f86b8;font-family:Roboto,'Segoe UI',sans-serif;color:#fff}
.w{position:relative;overflow:hidden;border-radius:26px;margin:0 14px 14px 0;flex:none}.p{position:absolute}.hg{display:flex}
.t{font-family:N;line-height:1.24;text-shadow:0 1px 3px #0009;white-space:nowrap}.s{text-shadow:0 1px 3px #0009;white-space:nowrap;line-height:1.2}
.ds{position:absolute;inset:0;display:flex;flex-direction:column}.d{flex:1 1 0;display:flex;align-items:center;min-height:0;white-space:nowrap}.d i{display:grid;place-items:center}.d span{flex:1;overflow:hidden;text-overflow:ellipsis}
.d em{font:500 14px Roboto,'Segoe UI';color:#FFD2A1;margin:0 16px 0 10px}.x span{color:#C5CAE0;text-decoration:line-through}.k{margin:0 8px;background:#ffffff26;border-radius:15px;font-weight:500}.k em{margin-right:8px}.them{color:#FFD2A1;font-size:14px;font-weight:500;padding-left:16px}
.nut{background:#FFF3E0;color:#1c2350;border-radius:14px;text-align:center;font:500 14.5px/40px Roboto,'Segoe UI'}""" % (RES / "font/newsreader.ttf").as_uri()


CSS += """
.r{display:flex;align-items:center;white-space:nowrap;padding:0 16px 0 14px;gap:11px;text-shadow:0 1px 3px #0008}.r svg{flex:none}.r span{flex:1;overflow:hidden;text-overflow:ellipsis;font-size:15px}
.r em{font:500 14px Roboto,'Segoe UI';color:#FFD2A1}.r.n span{font:20px/1.3 N}.r.n em{font-size:15.5px}.r.x span{opacity:.62;text-decoration:none}
.pn{position:absolute;left:0;right:0;bottom:0}.hai{display:flex;gap:8px}.nut.p2{background:#ffffff2e;color:#fff;border:1px solid #ffffff59}.sao{color:#FFD2A1;font-size:15px;letter-spacing:2px}.sao i{opacity:.4;font-style:normal}
h4{margin:0 0 8px;font:500 15px Roboto,'Segoe UI'}.w{box-shadow:0 6px 18px #0003}"""


def px(**k):
    return ";".join(f"{a}:{b:.1f}px" for a, b in k.items())


def vat(c, phan, x, y, co):
    den, i = c in ("night", "sunset"), max(0, min(5, int(phan * 5 + 0.5)))
    q = f'<div class=p style="{px(left=x + co * 0.05, top=y + co * 0.76, width=co * 0.9, height=co * 0.48)};background:radial-gradient(closest-side,#ffc98a8c,#ffc98a00)"></div>' if den else ""
    return q + f'<div class=p style="{px(left=x, top=y, width=co, height=co)};background:url({D}/dai_{"den" if den else "thuyen"}.webp) {i * 20}% 0/600% 100%"></div>'


def khung(ten, c, w, h, trong):
    return f'<div class=w data-n={ten} style="width:{w}px;height:{h}px;background:rgb({NEN[c]})">{trong}</div>'


def canh(c, w, h, nuoc, mo, lech=1.0):
    """Tranh phủ cả ô: đường chân nước nằm ở `nuoc`; từ `mo` trở xuống tối dần cho chữ."""
    r = max(w * 1.02, nuoc / (TI_LE * CHAN_NUOC), (h - nuoc) / (TI_LE * (1 - CHAN_NUOC)) if h - nuoc < 95 else 0)
    n = NEN[c]
    y = nuoc - r * TI_LE * CHAN_NUOC
    return r, (f'<div class=p style="inset:0;background:url({D}/canh_{c}.webp) {(w - r) * lech:.1f}px {y:.1f}px/{r:.1f}px {r * TI_LE:.1f}px no-repeat"></div>'
        f'<div class=p style="inset:0;background:linear-gradient(rgba({n},.5),rgba({n},.12) 58px,rgba({n},0) 84px)"></div>'
        f'<div class=p style="left:0;right:0;top:{mo - 34}px;bottom:0;background:linear-gradient(rgba({n},0),rgba({n},.8) 40px,rgba({n},.96) 90px)"></div>')


def vet(tu, den, y, c):
    m = "255,214,150" if c in ("night", "sunset") else "255,255,255"
    return "".join(f'<div class=p style="{px(left=tu + a, top=y + b, width=max(0, den - tu - a), height=k)};border-radius:3px;background:linear-gradient(90deg,rgba({m},0),rgba({m},{d}))"></div>' for a, b, k, d in ((0, 0, 2.4, .95), (16, 5, 1.6, .6)))


def hom_nay(c, w, h, ds, xong):
    con = len(ds); phan = xong / max(1, xong + con)
    cho = min(12, (h - 98 - 10) // 31); hien = ds if con <= cho else ds[:cho - 1]
    cao = (8 + 38 + (len(hien) - 1) * 31 + (24 if con > cho else 0) + 8) if con else 0
    mo = h - cao; nuoc = mo - (42 if mo > 130 else 32) if con else h * .6
    r, s = canh(c, w, h, nuoc, mo if con else h + 60)
    co = min(104, max(56, r * .205)); x = w * (.06 + .36 * phan)
    if con and mo < 130: x = w * (.40 + .12 * phan)
    day = nuoc + co * .20 + (18 if mo > 130 or not con else 13)
    s += vet(8, x + co * .3, day - co * .15 - 2, c) + vat(c, 1, x, day - co, co)
    s += f'<div class=p style="left:18px;top:12px"><div class=t style="font-size:25px">{f"Còn {con} việc" if con else "Xong hết rồi"}</div><div class=s style="font-size:14px;margin-top:4px">Đã xong {xong}/{xong + con}</div></div>'
    s += '<div class="p nut" style="right:12px;top:12px;width:42px;height:42px;font:300 28px/40px sans-serif">+</div>'
    if con:
        s += f'<div class=pn style="height:{cao}px;padding-top:8px">' + "".join(f'<div class="r{" n" if i == 0 else ""}" style="height:{38 if i == 0 else 31}px">{O}<span>{t}</span><em>{g}</em></div>' for i, (t, g, _) in enumerate(hien))
        s += (f'<div class=r style="height:24px"><em>Xem thêm {con - len(hien)} việc</em></div>' if con > cho else "") + "</div>"
    return khung("hom_nay", c, w, h, s)


def tiep_theo(c, w, h, gio, ten):
    r, s = canh(c, w, h, h * .55, h + 40)
    co = max(54, min(88, h * .5))
    n = NEN[c]
    s += f'<div class=p style="inset:0;background:linear-gradient(90deg,rgba({n},.82),rgba({n},.5) 46%,rgba({n},0) 72%)"></div>'
    s += vat(c, 1, w * .59, h * .60 + 24 - co, co)
    s += f'<div class=p style="left:16px;top:12px;width:{w * .56:.0f}px"><div class=s style="font-size:14px;color:#FFD2A1;font-weight:500">Tiếp theo · {gio}</div><div class=t style="font-size:25px;overflow:hidden;text-overflow:ellipsis">{ten}</div></div>'
    s += f'<div class="p hai" style="left:16px;bottom:13px"><div class=nut style="width:98px">Tập trung</div><div class="nut p2" style="width:62px;line-height:38px">Xong</div></div>'
    return khung("tiep_theo", c, w, h, s)


def thoi_quen(c, w, h, ds):
    x = sum(d[2] for d in ds); ds = sorted(ds, key=lambda d: d[2]); cho = min(len(ds), max(1, (h - 62) // 26))
    mo = h - cho * 26 - 5
    r, s = canh(c, w, h, mo - 8, mo, .9)
    k = min(5, len(ds)); cho1 = (w - 28) / k; co = max(25, min(54, cho1 * .9, (mo - 34) * .55)); b = min(cho1, co * 1.2)
    for i in range(k):
        X0, Y0 = (w - k * b) / 2 + i * b + (b - co) / 2, mo - co - 3 + (4 if k > 1 and i % 2 else -1); d = i < round(x / len(ds) * k)
        if d: s += f'<div class=p style="{px(left=X0 - co * .22, top=Y0 - co * .12, width=co * 1.44, height=co * 1.44)};background:radial-gradient(closest-side,#ffb45c80,#ffb45c00)"></div>'
        s += f'<img class=p src="{D}/vat_den.webp" style="{px(left=X0, top=Y0, width=co)};{"" if d else "filter:grayscale(1) brightness(1.5);opacity:.5"}">'
    s += f'<div class="p hg" style="left:14px;right:13px;top:8px;justify-content:space-between;align-items:baseline"><div class=t style="font-size:18.5px">Thói quen</div><div class=t style="font-size:18.5px;color:#FFD2A1">{x}/{len(ds)}</div></div>'
    s += f'<div class=pn style="padding-bottom:5px">' + "".join(f'<div class="r{" x" if d[2] else ""}" style="height:26px;padding:0 8px 0 11px;gap:8px">{X if d[2] else O}<span style="font-size:14.5px">{d[0]}</span></div>' for d in ds[:cho]) + "</div>"
    return khung("thoi_quen", c, w, h, s)


def tap_trung(c, w, h, b, ten, sao, con):
    r, s = canh(c, w, h, h * .46, h * .52, .95)
    s += f'<div class=p style="left:50%;top:4px;width:110px;height:70px;margin-left:-55px;background:radial-gradient(closest-side,rgba({NEN[c]},.55),rgba({NEN[c]},0))"></div>'
    s += f'<div class=ds style="padding:7px 11px 11px;align-items:center;text-align:center"><img src="{D}/the_{b}.webp" style="flex:1;min-height:0;object-fit:contain;filter:drop-shadow(0 2px 5px #0007)"><div class=t style="font-size:18.5px">{ten} <span class=sao>{"★" * sao}<i>{"★" * (3 - sao)}</i></span></div><div class=s style="font-size:13px;margin-top:1px">{con}</div><div class=nut style="margin-top:7px;align-self:stretch">Học 25 phút</div></div>'
    return khung("tap_trung", c, w, h, s)


V = [("Học tiếng Anh", "09:15", 0), ("Gọi điện chốt tiến độ với nhóm thiết kế", "14:00", 0), ("Rà soát biểu đồ báo cáo", "15:15", 0), ("Đi chợ", "17:00", 0), ("Tổng kết tuần", "21:30", 0)]
Q = [("Đọc sách 20 trang", "", 0), ("Ngủ trước 23h", "", 0), ("Thiền 10 phút", "", 1), ("Thể dục", "", 1)]


def bo(c, ten, n, xong, b, hang, sao, con, q=Q):
    return (f"<div style='width:327px'><h4>{ten}</h4>{hom_nay(c, 313, 264, V[-n:] if n else [], xong)}{tiep_theo(c, 313, 125, V[-n][1] if n else '17:00', V[-n][0] if n else 'Đi chợ')}"
            f"<div class=hg>{thoi_quen(c, 149, 169, q)}{tap_trung(c, 149, 169, b, hang, sao, con)}</div></div>")


# Bản gọn, cỡ mặc định của widget.
def nen(c, w, h, nuoc, mo=.70, phai=.30, r=None):
    """Cảnh chỉ còn là nền: phủ màu tối đều, hé dần về bên phải."""
    r = r or max(w * 1.05, (h - nuoc) / (.6256 * .447), nuoc / (.6256 * .553)); n = NEN[c]
    return (f'<div class=p style="inset:0;background:url({D}/canh_{c}.webp) {w - r:.0f}px {nuoc - r * .6256 * .553:.0f}px/{r:.0f}px auto no-repeat"></div>'
            f'<div class=p style="inset:0;background:linear-gradient(90deg,rgba({n},{mo + .2}),rgba({n},{mo}) 55%,rgba({n},{phai}))"></div>')


def o_gon(ten, c, w, h, s): return f'<div class=w data-n={ten} style="width:{w}px;height:{h}px;background:rgb({NEN[c]})">{s}</div>'


def tiep_gon(c, gio, ten, con):
    s = nen(c, 336, 80, 50) + f'<div class=p style="left:17px;top:11px;width:220px"><div class="s mo">{gio}</div><div class=t style="font-size:21px;margin-top:1px">{ten}</div></div>'
    s += '<div class="p nut" style="right:14px;top:19px;width:72px;line-height:42px">Xong</div>'
    return o_gon("tiep_theo", c, 336, 80, s)


def viec_gon(c, ds, xong, w=336, h=181):
    con = len(ds); tong = con + xong
    s = nen(c, w, h, 96, .82, .72) if con > 1 else nen(c, w, h, 112, .62, .12)
    if not con:
        return o_gon("hom_nay", c, w, h, nen(c, w, h, 100, .5, .05) + f'<div class=p style="left:17px;top:15px"><div class=t style="font-size:23px">{"Xong hết rồi" if xong else "Hôm nay chưa có việc"}</div><div class=s>{f"Đã xong {xong}/{xong}" if xong else ""}</div></div><div class="p nut" style="left:17px;bottom:15px;width:104px">Thêm việc</div>')
    dai = w - 17 - 74; di = dai * xong / tong
    s += f'<div class="p hg" style="left:17px;top:10px;width:{dai}px;align-items:baseline;gap:9px"><div class=t style="font-size:21px">Còn {con} việc</div><div class=s>xong {xong}/{tong}</div></div>'
    s += f'<div class=p style="left:17px;top:48px;width:{dai}px;height:3px;border-radius:2px;background:#ffffff40"></div><div class=p style="left:17px;top:48px;width:{di:.0f}px;height:3px;border-radius:2px;background:#FFD2A1"></div>'
    s += '<div class="p nut" style="right:13px;top:10px;width:42px;height:42px;font:300 28px/40px sans-serif">+</div>'
    hien = ds if con <= 4 else ds[:3]; co = 44 if con == 1 else min(36, 120 / len(hien + ([1] if con > 4 else [])))
    s += f'<div class=p style="left:0;right:0;top:57px">' + "".join(f'<div class=r style="height:{co}px">{O}<span style="{"font:21px/1.3 N" if con == 1 else "font-weight:600" if i == 0 else ""}">{t}</span><em>{g}</em></div>' for i, (t, g, _) in enumerate(hien))
    s += (f'<div class=r style="height:{co}px"><em style="margin-left:33px">Xem thêm {con - 3} việc</em></div>' if con > 4 else "") + "</div>"
    return o_gon("hom_nay", c, w, h, s)


def quen_gon(c, ten, x, n):
    s = nen(c, 157, 80, 46, .70, .42) + f'<div class="p hg" style="left:14px;right:14px;top:10px;justify-content:space-between"><div class=s>Thói quen</div><div class="s mo">{x}/{n}</div></div>'
    return o_gon("thoi_quen", c, 157, 80, s + f'<div class="p r" style="left:0;right:0;top:35px;height:36px;padding:0 12px 0 13px">{O}<span style="font-weight:500">{ten}</span></div>')


def hoc_gon(c, da, muc):
    s = nen(c, 157, 80, 46, .70, .42) + f'<div class=p style="left:14px;top:8px"><div class=s><span class=mo>{da}/{muc}</span> phút hôm nay</div></div>'
    return o_gon("tap_trung", c, 157, 80, s + '<div class="p nut" style="left:11px;right:11px;bottom:9px;line-height:36px">Học 25 phút</div>')


def main():
    q = lambda a: [(t, "", int(i < a)) for i, (t, _, _) in enumerate(Q)]
    than = bo("night", "Tối", 5, 7, 3, "Vàng", 1, "còn 12h tới 2 sao", Q) + bo("dawn", "Sáng sớm", 3, 0, 0, "Sắt", 1, "còn 3h20 tới 2 sao", q(0)) + bo("day", "Ban ngày", 5, 3, 0, "Sắt", 2, "còn 2h tới 3 sao", q(1))
    than += bo("sunset", "Chiều", 1, 5, 1, "Đồng", 2, "còn 6h tới 3 sao", q(3)) + bo("rain", "Mưa, xong hết", 0, 8, 2, "Bạc", 1, "còn 5h tới 2 sao", q(4))
    with tempfile.TemporaryDirectory() as t, sync_playwright() as p:
        gon = "<style>.mo{color:#FFD2A1;font-weight:500}.t{overflow:hidden;text-overflow:ellipsis}.s{font-size:14px;line-height:1.3}.w .nut{border-radius:12px}</style>" + tiep_gon("day", "Tiếp theo · 09:15", "Học tiếng Anh", 2) + viec_gon("day", V[:3], 2) + quen_gon("day", "Đọc sách", 1, 4) + hoc_gon("day", 45, 120)
        f = Path(t) / "w.html"
        f.write_text(f"<!doctype html><meta charset=utf-8><style>{CSS}</style><div class=hg style='width:1650px'>{than}</div><div id=gon>{gon}</div>", encoding="utf-8")
        b = p.chromium.launch(channel="msedge")
        g = b.new_page(viewport={"width": 1675, "height": 668}, device_scale_factor=2)
        g.goto(f.as_uri())
        g.wait_for_timeout(600)
        if len(sys.argv) > 1:
            g.screenshot(path=sys.argv[1])
        for n in ("hom_nay", "tiep_theo", "thoi_quen", "tap_trung"):
            anh = Path(t) / "x.png"
            g.locator(f"#gon [data-n={n}]").first.screenshot(path=str(anh))
            im = Image.open(anh).convert("RGBA")
            m = Image.new("L", im.size, 0)
            ImageDraw.Draw(m).rounded_rectangle((0, 0, im.width - 1, im.height - 1), 52, fill=255)
            im.putalpha(m)
            im.save(RES / f"drawable-nodpi/xem_{n}.webp", quality=88)
        b.close()


if __name__ == "__main__":
    main()
