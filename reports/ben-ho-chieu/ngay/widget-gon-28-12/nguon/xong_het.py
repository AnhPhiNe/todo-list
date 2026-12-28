"""Mẫu lại hai màn Xong hết: widget và thông báo, vịt cười làm điểm nhìn. Chạy: python xong_het.py <ảnh-ra.jpg>"""
import sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
G = Path(__file__).resolve().parents[5]
sys.path.insert(0, str(G / "scripts"))
from xem_widget import D, NEN, RES
MO = (G / "public/mo").as_uri(); ICON = (G / "public/icon-192.png").as_uri()
CSS = """@font-face{font-family:N;src:url(%s)}*{box-sizing:border-box}body{margin:0;padding:24px;background:#2b3350;color:#fff;font-family:Roboto,'Segoe UI',sans-serif;width:1140px}
.p{position:absolute}.h{display:flex;gap:18px;margin-bottom:22px}h4{margin:0 0 9px;font:500 15px Roboto,'Segoe UI';color:#dfe4f5}.c{position:relative;overflow:hidden}
.c{color:#fff}.t{font-family:N;font-weight:400;line-height:1.2;white-space:nowrap;text-shadow:0 1px 5px #0008}.s{font:500 14px/1.3 Roboto,'Segoe UI';white-space:nowrap;text-shadow:0 1px 4px #000a}.s b{color:#FFD2A1;font-weight:500}
.tb{background:#e9e5ec;border-radius:26px;padding:12px 14px 14px;display:flex;gap:12px;width:352px;color:#17181c;font-size:12.5px;font-weight:600}.tb>img{width:42px;height:42px;border-radius:14px}
.v{position:absolute;background-size:400%% 100%%}""" % (RES / "font/newsreader.ttf").as_uri()


def vit(c, x, y, co, lat=True):
    """x, y: góc trên trái của khung vịt; lật để vịt nhìn vào chữ."""
    o = "".join(f'<div class=v style="inset:0;background-image:url({MO}/vit-{c}.webp);background-position:{i * 100 / 3:.2f}% 0"></div>' for i in (0, 1, 3))
    b = f'<div class=p style="left:{x + co * .12}px;top:{y + co * .70}px;width:{co * .72}px;height:{co * .10}px;border-radius:50%;background:radial-gradient(closest-side,rgba({NEN[c]},.6),rgba({NEN[c]},0))"></div>'
    g = "".join(f'<div class=p style="left:{x + co * a}px;top:{y + co * t}px;width:{co * w}px;height:1.6px;border-radius:2px;background:linear-gradient(90deg,#fff0,#fff{m},#fff0)"></div>' for a, t, w, m in ((.0, .752, .78, "d"), (.10, .79, .56, "8")))
    return b + f'<div class=p style="left:{x}px;top:{y}px;width:{co}px;height:{co}px;{"transform:scaleX(-1)" if lat else ""}">{o}</div>' + g


def nen(c, w, h, r, y):
    n = NEN[c]
    return (f'<div class=p style="inset:0;background:url({D}/canh_{c}.webp) {w - r}px {y}px/{r}px auto no-repeat"></div>'
            f'<div class=p style="inset:0;background:radial-gradient(ellipse 62% 78% at 14% 20%,rgba({n},.62),rgba({n},0))"></div>')


def widget(c, w=336, h=181):
    s = nen(c, w, h, 372, -26)
    s += f'<div class=p style="left:18px;top:14px"><div class=t style="font-size:27px">Xong hết rồi</div><div class=s style="margin-top:3px"><b>4/4</b> việc hôm nay</div></div>' + vit(c, 88, 80, 98, False)
    s += '<div class=p style="right:13px;top:12px;width:42px;height:42px;border-radius:12px;background:#FFF3E0;color:#1c2350;text-align:center;font:300 28px/40px sans-serif">+</div>'
    return f'<div class=c style="width:{w}px;height:{h}px;border-radius:24px">{s}</div>'


def thong_bao(c, w=270, h=122):
    s = nen(c, w, h, 300, -36)
    s += f'<div class=p style="left:14px;top:10px"><div class=t style="font-size:23px">Xong hết rồi</div><div class=s style="font-size:13px;margin-top:1px"><b>4 việc</b>, tập trung <b>45 phút</b></div></div>' + vit(c, 84, 53, 66, False)
    return f'<div class=tb><img src="{ICON}"><div><div style="margin:1px 0 5px">Nhịp</div><div class=c style="width:{w}px;height:{h}px;border-radius:15px">{s}</div></div></div>'


if __name__ == "__main__":
    ten = {"day": "Ban ngày", "sunset": "Hoàng hôn", "night": "Buổi tối"}
    than = "<div class=h>" + "".join(f"<div><h4>Widget, {ten[c].lower()}</h4>{widget(c)}</div>" for c in ten) + "</div><div class=h>" + "".join(f"<div><h4>Thông báo, {ten[c].lower()}</h4>{thong_bao(c)}</div>" for c in ten) + "</div>"
    with tempfile.TemporaryDirectory() as t, sync_playwright() as p:
        b = p.chromium.launch(channel="chrome"); f = Path(t) / "x.html"
        f.write_text(f"<!doctype html><meta charset=utf-8><style>{CSS}</style>{than}", encoding="utf-8")
        g = b.new_page(viewport={"width": 1140, "height": 300}, device_scale_factor=2); g.goto(f.as_uri()); g.wait_for_timeout(500)
        g.screenshot(path=sys.argv[1], type="jpeg", quality=92, full_page=True); b.close()
