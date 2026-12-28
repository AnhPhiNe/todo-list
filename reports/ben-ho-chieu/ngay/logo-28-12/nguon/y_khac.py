"""Ý tưởng logo khác hẳn, so với mẫu số 2. Chạy: python y_khac.py <thu-muc-ra>"""
import sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(Path(__file__).parent))
from logo import lg, rg, svg, hai, SONG

TROI = lambda i: lg(i, (0, "#2f2a6e"), (.45, "#7b4590"), (.85, "#f0938a"))


def mat():
    """Vịt nhìn thẳng, ló nửa mặt trên mặt nước."""
    d = lg("d1", (0, "#ff9a55"), (1, "#ff6f59")) + rg("d2", 200, 170, 330, (0, "#fffef4", 1), (.55, "#fff1c0", 1), (1, "#f5c46d", 1)) + lg("d3", (0, "#5a3f8c"), (1, "#1d2254")) + lg("d4", (0, "#ffa54f"), (1, "#ee6a2c"))
    s = "<rect width='512' height='512' fill='url(#d1)'/><path d='M226 108C202 78 204 48 228 28C230 58 240 74 254 84C258 54 278 36 308 32C292 54 288 82 292 110Z' fill='#fff1c0'/>"
    s += "<path d='M256 92C370 92 440 176 440 288C440 366 420 420 396 450H116C92 420 72 366 72 288C72 176 142 92 256 92Z' fill='url(#d2)'/>"
    for x in (166, 346): s += f"<ellipse cx='{x}' cy='246' rx='24' ry='29' fill='#2b2140'/><circle cx='{x + 9}' cy='234' r='9' fill='#fff'/>"
    s += "<ellipse cx='122' cy='302' rx='30' ry='19' fill='#ff9c78' opacity='.6'/><ellipse cx='390' cy='302' rx='30' ry='19' fill='#ff9c78' opacity='.6'/>"
    s += "<path d='M256 262C300 262 336 284 336 306C336 334 300 350 256 350S176 334 176 306C176 284 212 262 256 262Z' fill='url(#d4)'/><path d='M190 306C222 322 290 322 322 306' fill='none' stroke='#c94f1c' stroke-width='8' stroke-linecap='round'/>"
    g = SONG.replace("374", "404").replace("350", "380").replace("398", "428").replace("366", "396").replace("362", "392")
    return svg("d", d, s + f"<path d='{g}V512H0Z' fill='url(#d3)'/><path d='{g}' fill='none' stroke='#ffe9c0' stroke-width='14'/>")


def hac():
    d = TROI("e1") + rg("e2", 256, 250, 250, (0, "#ffd9a0", .75), (1, "#ffb070", 0))
    m = (("M70 214L252 330L214 196Z", "#ffb45e"), ("M214 196L252 330L322 90Z", "#ffd592"), ("M322 90L252 330L352 268Z", "#ff9548"), ("M252 330L352 268L446 154L424 172L352 300Z", "#ffc277"), ("M446 154L470 186L430 178Z", "#e9682f"), ("M252 330L352 268L330 372Z", "#ff8440"), ("M252 330L330 372L190 384Z", "#ffb45e"), ("M190 384L252 330L118 300Z", "#f0793a"))
    return svg("e", d, "<rect width='512' height='512' fill='url(#e1)'/><rect width='512' height='512' fill='url(#e2)'/>" + "".join(f"<path d='{a}' fill='{b}'/>" for a, b in m))


def thuyen():
    d = TROI("g1") + lg("g2", (0, "#ffb765"), (1, "#fb7350")) + lg("g3", (0, "#7a4a8e"), (.4, "#3d3679"), (1, "#1d2254")) + lg("g4", (0, "#fffaf0"), (1, "#ffe3b0")) + lg("g5", (0, "#d9693a"), (1, "#96371f"))
    s = "<rect width='512' height='512' fill='url(#g1)'/><circle cx='256' cy='232' r='168' fill='url(#g2)'/><path d='M276 66V330' stroke='#7d3520' stroke-width='11' stroke-linecap='round'/>"
    s += "<path d='M264 84C196 132 142 212 124 304C172 318 220 318 264 310Z' fill='url(#g4)'/><path d='M290 112C344 160 378 224 388 298C352 312 320 314 290 310Z' fill='#ffd79a'/><path d='M200 164C222 170 244 172 264 170M152 236C190 246 228 248 264 244' fill='none' stroke='#eeb877' stroke-width='6'/>"
    s += "<path d='M84 330C140 350 372 350 432 322C420 378 384 420 340 430H176C128 420 96 380 84 330Z' fill='url(#g5)'/>"
    return svg("g", d, s + f"<path d='{SONG}V512H0Z' fill='url(#g3)' transform='translate(0 14)'/><path d='{SONG}' fill='none' stroke='#ffe9c0' stroke-width='12' transform='translate(0 14)'/>")


if __name__ == "__main__":
    ra = Path(sys.argv[1]); L = [("2. Vịt mềm, hoàng hôn", hai()), ("4. Vịt nhìn thẳng", mat()), ("5. Hạc giấy", hac()), ("6. Thuyền buồm", thuyen())]
    for i, (_, s) in enumerate(L[1:], 4): (ra / f"logo-{i}.svg").write_text(s, encoding="utf-8")
    o = lambda s, c: f"<div style='width:{c}px;height:{c}px;flex:none'>{s}</div>"
    gia = lambda c: f"<i style='background:{c}'></i>"
    cot = "".join(f"<div style='width:290px'><h3>{t}</h3>{o(s, 280)}<div class=nha>{gia('#1db954')}{gia('#1877f2')}{o(s, 58)}{gia('#fff')}<b></b>{gia('#111')}{gia('#e1306c')}{gia('#0088cc')}{gia('#ffb900')}</div><div class=toi>{o(s, 48)}{o(s, 32)}{o(s, 20)}</div></div>" for t, s in L)
    css = "*{box-sizing:border-box}body{margin:0;padding:24px;background:#eef0f6;font-family:'Segoe UI';width:1290px}h3{font:600 17px 'Segoe UI';margin:0 0 12px;color:#1c2350}svg{display:block;width:100%;height:100%}.h{display:flex;gap:24px}.nha{width:280px;margin-top:16px;padding:16px 12px;border-radius:18px;background:linear-gradient(150deg,#cba6dc,#f0cf8a 55%,#8f8bd0);display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px 0}.nha i{width:56px;height:56px;border-radius:13px}.nha b{width:100%;height:0}.toi{width:280px;height:84px;margin-top:12px;border-radius:18px;background:#15171d;display:flex;align-items:center;justify-content:center;gap:26px}"
    with tempfile.TemporaryDirectory() as t, sync_playwright() as p:
        b = p.chromium.launch(channel="chrome"); f = Path(t) / "x.html"; f.write_text(f"<!doctype html><meta charset=utf-8><style>{css}</style><div class=h>{cot}</div>", encoding="utf-8")
        g = b.new_page(viewport={"width": 1290, "height": 300}, device_scale_factor=2); g.goto(f.as_uri()); g.wait_for_timeout(300); g.screenshot(path=str(ra / "y-khac.jpg"), type="jpeg", quality=93, full_page=True); b.close()
