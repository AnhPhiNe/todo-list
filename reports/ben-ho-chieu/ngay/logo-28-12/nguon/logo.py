"""Ba hướng tinh chỉnh logo Nhịp, đặt cạnh logo cũ ở cỡ lớn và cỡ thật. Chạy: python logo.py <thu-muc-ra>"""
import sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
G = Path(__file__).resolve().parents[5]
THAN = "M62 250C84 276 118 286 154 278C186 270 204 254 216 232L376 240C420 282 418 348 388 392C352 428 150 428 112 390C78 354 58 304 62 250Z"
CHOM = "M276 100C262 84 262 66 276 54C277 70 283 79 292 85C294 69 305 57 324 55C314 67 311 83 314 100Z"
MO_ = "M386 188C402 178 418 184 434 184C454 183 472 188 474 201C475 219 440 233 384 228C393 214 394 201 386 188Z"
CANH = "M128 318C156 292 212 290 250 316C228 354 160 362 128 318Z"
SONG = "M-20 366L0 374C42 350 86 350 128 374S214 398 256 374S342 350 384 374S470 398 512 374L532 362"


def lg(i, *s, v="x2='0' y2='1'"): return f"<linearGradient id='{i}' {v}>" + "".join(f"<stop offset='{o}' stop-color='{c}'/>" for o, c in s) + "</linearGradient>"
def rg(i, cx, cy, r, *s): return f"<radialGradient id='{i}' gradientUnits='userSpaceOnUse' cx='{cx}' cy='{cy}' r='{r}'>" + "".join(f"<stop offset='{o}' stop-color='{c}' stop-opacity='{a}'/>" for o, c, a in s) + "</radialGradient>"
def svg(ten, defs, trong): return f"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512'><defs>{defs}<clipPath id='{ten}r'><rect width='512' height='512' rx='115'/></clipPath></defs><g clip-path='url(#{ten}r)'>{trong}</g></svg>"


def mot():
    d = lg("a1", (0, "#1f4f9c"), (.75, "#5fa6de")) + lg("a2", (0, "#ffc15c"), (1, "#ff7f3f")) + lg("a3", (0, "#2470b4"), (1, "#113469"))
    s = "<rect width='512' height='512' fill='url(#a1)'/><circle cx='248' cy='226' r='178' fill='url(#a2)'/>"
    s += f"<g fill='#fff8e2'><path d='{CHOM}'/><path d='{THAN}'/><circle cx='298' cy='196' r='106'/></g><path d='{CANH}' fill='#ffdc9c'/><path d='{MO_}' fill='#ff7a2f'/><circle cx='344' cy='184' r='17' fill='#17305c'/><path d='M398 208C420 212 442 210 462 204' fill='none' stroke='#d9541a' stroke-width='7' stroke-linecap='round'/>"
    return svg("a", d, s + f"<path d='{SONG}V512H0Z' fill='url(#a3)'/><path d='{SONG}' fill='none' stroke='#fff8e2' stroke-width='18'/>")


def hai():
    d = lg("b1", (0, "#2f2a6e"), (.4, "#7b4590"), (.74, "#f0938a")) + lg("b3", (0, "#7a4a8e"), (.4, "#3d3679"), (1, "#1d2254"))
    d += rg("b2", 236, 214, 176, (0, "#ffb765", 1), (.7, "#ff8f54", 1), (1, "#fb7350", 1)) + rg("bq", 236, 214, 290, (.5, "#ff9a6a", .5), (1, "#ff8f70", 0))
    d += rg("b4", 256, 146, 212, (0, "#fffdf0", 1), (.55, "#fff0bd", 1), (1, "#f6c976", 1)) + rg("b5", 190, 262, 270, (0, "#fff9e0", 1), (.5, "#ffebb0", 1), (1, "#efb863", 1))
    d += lg("b6", (0, "#ffa04d"), (1, "#ee6a2c")) + lg("b7", (0, "#f4c066"), (1, "#e39c45")) + "<filter id='bm' x='-30%' y='-30%' width='160%' height='160%'><feGaussianBlur stdDeviation='13'/></filter>"
    d += "<clipPath id='bt'><path d='" + THAN + "'/></clipPath>"
    s = "<rect width='512' height='512' fill='url(#b1)'/><rect width='512' height='512' fill='url(#bq)'/><circle cx='236' cy='214' r='178' fill='url(#b2)'/>"
    s += f"<path d='{CHOM}' fill='#fdeab0'/><path d='{THAN}' fill='url(#b5)'/><g clip-path='url(#bt)'><ellipse cx='304' cy='292' rx='98' ry='26' fill='#c98a45' opacity='.5' filter='url(#bm)'/></g>"
    s += f"<path d='{CANH}' fill='url(#b7)' opacity='.85'/><circle cx='298' cy='196' r='106' fill='url(#b4)'/><ellipse cx='352' cy='232' rx='20' ry='13' fill='#ff9c78' opacity='.55'/><path d='{MO_}' fill='url(#b6)'/><path d='M398 208C420 212 442 210 462 204' fill='none' stroke='#c94f1c' stroke-width='6' stroke-linecap='round' opacity='.8'/>"
    s += "<ellipse cx='344' cy='186' rx='16' ry='19' fill='#2b2140'/><circle cx='350' cy='178' r='5.500' fill='#fff'/>"
    s += f"<path d='{SONG}V512H0Z' fill='url(#b3)'/><path d='{SONG}' fill='none' stroke='#ffe9c0' stroke-width='11' opacity='.9'/><g fill='#ffd694'><rect x='176' y='420' width='150' height='13' rx='6.500' opacity='.75'/><rect x='206' y='453' width='90' height='12' rx='6' opacity='.45'/></g>"
    return svg("b", d, s)


def ba():
    d = lg("c1", (0, "#1b3f86"), (1, "#3f86cc")) + lg("c2", (0, "#ffc661"), (1, "#ff8442")) + lg("c3", (0, "#1d5fa6"), (1, "#0f2f63"))
    s = "<rect width='512' height='512' fill='url(#c1)'/><circle cx='250' cy='268' r='212' fill='url(#c2)'/>"
    s += f"<g transform='translate(-160 14) scale(1.38)'><g fill='#fff8e2'><path d='{CHOM}'/><circle cx='298' cy='196' r='106'/><path d='M200 236C190 262 172 284 166 330H440C436 296 414 268 392 240Z'/></g><path d='{MO_}' fill='#ff7430'/><path d='M398 208C420 212 442 210 462 204' fill='none' stroke='#d9541a' stroke-width='7' stroke-linecap='round'/><circle cx='344' cy='184' r='17' fill='#17305c'/></g>"
    w = "M-20 396L0 404C42 378 86 378 128 404S214 430 256 404S342 378 384 404S470 430 512 404L532 392"
    return svg("c", d, s + f"<path d='{w}V512H0Z' fill='url(#c3)'/><path d='{w}' fill='none' stroke='#fff8e2' stroke-width='19'/>")


if __name__ == "__main__":
    ra = Path(sys.argv[1]); cu = (G / "public/favicon.svg").read_text(encoding="utf-8")
    L = [("Hiện tại", cu), ("1. Tinh chỉnh nhẹ", mot()), ("2. Vịt mềm, hoàng hôn", hai()), ("3. Tối giản", ba())]
    for i, (_, s) in enumerate(L[1:], 1): (ra / f"logo-{i}.svg").write_text(s, encoding="utf-8")
    o = lambda s, c: f"<div style='width:{c}px;height:{c}px;flex:none'>{s}</div>"
    cot = "".join(f"""<div style='width:290px'><h3>{t}</h3>{o(s, 280)}<div class=nha>{o(s, 60)}<span>Nhịp</span></div><div class=toi>{o(s, 48)}{o(s, 32)}{o(s, 20)}</div></div>""" for t, s in L)
    css = "body{margin:0;padding:24px;background:#eef0f6;font-family:'Segoe UI';width:1290px}h3{font:600 17px 'Segoe UI';margin:0 0 12px;color:#1c2350}svg{display:block;width:100%;height:100%}.h{display:flex;gap:24px}.nha{width:280px;height:128px;margin-top:16px;border-radius:18px;background:linear-gradient(150deg,#cba6dc,#f0cf8a 55%,#8f8bd0);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;font-size:13px;color:#fff}.toi{width:280px;height:84px;margin-top:12px;border-radius:18px;background:#15171d;display:flex;align-items:center;justify-content:center;gap:26px}"
    with tempfile.TemporaryDirectory() as t, sync_playwright() as p:
        b = p.chromium.launch(channel="chrome"); f = Path(t) / "x.html"; f.write_text(f"<!doctype html><meta charset=utf-8><style>{css}</style><div class=h>{cot}</div>", encoding="utf-8")
        g = b.new_page(viewport={"width": 1290, "height": 300}, device_scale_factor=2); g.goto(f.as_uri()); g.wait_for_timeout(300); g.screenshot(path=str(ra / "so-sanh.jpg"), type="jpeg", quality=93, full_page=True); b.close()
