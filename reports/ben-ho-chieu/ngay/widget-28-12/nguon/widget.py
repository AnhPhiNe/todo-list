"""Mẫu bốn widget 28/12: cảnh hồ chiếm cả ô, danh sách ít thì cảnh cao lên; thuyền và hạc đi dần về nhà thủy tạ theo phần đã xong.
Chạy: python widget.py <ra.png>"""
import sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
G = Path(__file__).resolve().parents[5]
sys.path.insert(0, str(G / "scripts"))
from xem_widget import CSS, D, NEN, TI_LE, CHAN_NUOC, px, khung, vat
O = '<svg width=24 height=24 viewBox="0 0 24 24" fill=none><circle cx=12 cy=12 r=9.5 stroke="#fff" stroke-width=1.7 /></svg>'
X = '<svg width=24 height=24 viewBox="0 0 24 24" fill=none><circle cx=12 cy=12 r=10.3 fill="#FFD2A1"/><path d="M7.4 12.4l3 3l6-6.4" stroke="#1C2350" stroke-width=2 stroke-linecap=round stroke-linejoin=round /></svg>'
CSS += """
.r{display:flex;align-items:center;white-space:nowrap;padding:0 16px 0 14px;gap:11px;text-shadow:0 1px 3px #0008}.r svg{flex:none}.r span{flex:1;overflow:hidden;text-overflow:ellipsis;font-size:15px}
.r em{font:500 14px Roboto,'Segoe UI';color:#FFD2A1}.r.n span{font:20px/1.3 N}.r.n em{font-size:15.5px}.r.x span{opacity:.62;text-decoration:none}
.pn{position:absolute;left:0;right:0;bottom:0}.hai{display:flex;gap:8px}.nut.p2{background:#ffffff2e;color:#fff;border:1px solid #ffffff59}.sao{color:#FFD2A1;font-size:15px;letter-spacing:2px}.sao i{opacity:.4;font-style:normal}
h4{margin:0 0 8px;font:500 15px Roboto,'Segoe UI'}.w{box-shadow:0 6px 18px #0003}"""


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
    n = NEN[c]
    s += f'<div class=p style="inset:0;background:linear-gradient(90deg,rgba({n},.82),rgba({n},.5) 46%,rgba({n},0) 72%)"></div>'
    s += vat(c, 1, w * .59, h * .60 + 24 - 62, 62)
    s += f'<div class=p style="left:16px;top:12px;width:{w * .56:.0f}px"><div class=s style="font-size:14px;color:#FFD2A1;font-weight:500">Tiếp theo · {gio}</div><div class=t style="font-size:25px;overflow:hidden;text-overflow:ellipsis">{ten}</div></div>'
    s += f'<div class="p hai" style="left:16px;bottom:13px"><div class=nut style="width:98px">Tập trung</div><div class="nut p2" style="width:62px;line-height:38px">Xong</div></div>'
    return khung("tiep_theo", c, w, h, s)


def thoi_quen(c, w, h, ds):
    x = sum(d[2] for d in ds); ds = sorted(ds, key=lambda d: d[2]); cho = min(len(ds), max(1, (h - 62) // 26))
    mo = h - cho * 26 - 5
    r, s = canh(c, w, h, mo - 8, mo, .9)
    k = min(5, len(ds)); b = min(30, (w - 28) / k)
    for i in range(k):
        co = 25; X0, Y0 = w - 12 - (k - i) * b, mo - 28 + (4 if i % 2 else -1); d = i < round(x / len(ds) * k)
        if d: s += f'<div class=p style="{px(left=X0 - 6, top=Y0 - 4, width=co + 12, height=co + 12)};background:radial-gradient(closest-side,#ffb45c80,#ffb45c00)"></div>'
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


if __name__ == "__main__":
    H = lambda a: [(t, "", 1 if i < a else 0) for i, (t, _, _) in enumerate(Q)]
    than = bo("dawn", "Sáng sớm, còn 3 việc", 3, 0, 0, "Sắt", 1, "còn 3h20 lên 2 sao", H(0)) + bo("day", "Ban ngày, còn 5 việc", 5, 3, 0, "Sắt", 2, "còn 2h lên 3 sao", H(1)) + bo("sunset", "Chiều, còn 1 việc", 1, 5, 1, "Đồng", 2, "còn 6h lên 3 sao", H(3)) + bo("night", "Tối, xong hết", 0, 8, 3, "Vàng", 1, "còn 12h lên 2 sao", H(4)) + bo("rain", "Trời mưa, còn 2 việc", 2, 2, 2, "Bạc", 1, "còn 5h lên 2 sao")
    with tempfile.TemporaryDirectory() as t, sync_playwright() as p:
        f = Path(t) / "w.html"; f.write_text(f"<!doctype html><meta charset=utf-8><style>{CSS}</style><div class=hg style='width:1650px'>{than}</div>", encoding="utf-8")
        b = p.chromium.launch(channel="chrome"); g = b.new_page(viewport={"width": 1675, "height": 668}, device_scale_factor=1.6)
        g.goto(f.as_uri()); g.wait_for_timeout(500); g.screenshot(path=sys.argv[1]); b.close()
