"""Vẽ logo Nhịp (duyệt 28/12/2026): vịt con nhìn thẳng, ló mặt trên hồ, đổi theo ba buổi. gen_brand_icons.py và gen_android_icons.py dùng."""

from __future__ import annotations

DOC = "gradientUnits='userSpaceOnUse' x1='0' x2='0' y1='%s' y2='%s'"


def lg(i, *s, v="x2='0' y2='1'"):
    return f"<linearGradient id='{i}' {v}>" + "".join(f"<stop offset='{o}' stop-color='{c}'/>" for o, c in s) + "</linearGradient>"


def rg(i, cx, cy, r, *s):
    return f"<radialGradient id='{i}' gradientUnits='userSpaceOnUse' cx='{cx}' cy='{cy}' r='{r}'>" + "".join(f"<stop offset='{o}' stop-color='{c}' stop-opacity='{a}'/>" for o, c, a in s) + "</radialGradient>"


DAU = "M256 112C360 112 422 188 422 288C422 358 406 412 386 446H126C106 412 90 358 90 288C90 188 152 112 256 112Z"
CHOM = ("M224 130C196 100 196 66 222 44C225 72 236 88 251 99C255 68 276 49 308 46C291 68 287 98 293 130Z",)
MO_TREN = "M256 266C300 266 340 288 344 309C346 322 326 328 302 327C284 326 270 320 256 320S228 326 210 327C186 328 166 322 168 309C172 288 212 266 256 266Z"
MO_DUOI = "M186 314C200 348 228 360 256 360S312 348 326 314Z"
SAU = "M-160 380C-120 412 -62 414 -20 392C22 370 64 370 106 388S190 408 232 390S322 368 366 386S470 410 532 378S640 356 680 380"
TRUOC = "M-160 420C-130 446 -66 382 -20 410C26 438 72 440 118 420S204 396 256 414S348 442 398 422S486 398 532 416S640 440 680 418"


def mo(i, d): return f"<filter id='{i}' x='-60%' y='-60%' width='220%' height='220%'><feGaussianBlur stdDeviation='{d}'/></filter>"


# màu theo buổi: trời, mặt trời hoặc trăng, quầng, núi xa và gần, sóng sau, nước, vệt sáng, vệt màu
BUOI = {
    "chieu": dict(troi=((0, "#35298a"), (.32, "#7a3f9e"), (.58, "#d65f93"), (.8, "#ff9a76")), tron=((0, "#ffc56e", 1), (.62, "#ff9d52", 1), (1, "#ff7350", 1)), quang=((.5, "#ffb47a", .8), (1, "#ff8f80", 0)), nui=("#8a4a8c", "#5f3a80"), sau=("#a65a96", "#5b3f8c"), nuoc=("#5a3f92", "#352f78", "#191d4c"), vet="#ffd694", vet2="#e8a0b4", chan="#b9689a", vien="#ffd08c"),
    "ngay": dict(troi=((0, "#1f6fd0"), (.4, "#4a9fe6"), (.8, "#bfe6f7")), tron=((0, "#ffe07a", 1), (.62, "#ffc244", 1), (1, "#ffa52e", 1)), quang=((.5, "#fff2b8", .75), (1, "#d6f0ff", 0)), nui=("#6fa9c9", "#3f8a86"), sau=("#58b4d8", "#2c86bd"), nuoc=("#2f93cf", "#1c68ac", "#123f7c"), vet="#fff0b8", vet2="#a9e0f2", chan="#5fb0cf", vien="#ffe6a0"),
    "toi": dict(troi=((0, "#0b1238"), (.45, "#1c2b68"), (.85, "#4a5a9e")), tron=((0, "#7f97ea", 1), (.62, "#5a72cb", 1), (1, "#4258ae", 1)), quang=((.5, "#aebcf0", .55), (1, "#6f82d0", 0)), nui=("#2c3a74", "#1d2857"), sau=("#33478a", "#1f2e66"), nuoc=("#2a3a80", "#172358", "#0a1033"), vet="#f3e9c0", vet2="#8fa2e0", chan="#4a5a9e", vien="#ffdf9e"),
}


def vit(nho: bool = False, buoi: str = "chieu", bo: bool = True, pad: float = 0, lop: str = "het") -> str:
    """Logo dạng SVG trong hệ 512×512.

    nho: bản giản lược cho cỡ dưới 48px. bo: bo góc. pad: nới nền quanh hình (biểu tượng bị máy cắt tròn).
    lop: "het", hoặc tách "nen" (trời, mặt trời, núi) và "truoc" (vịt, nước) cho biểu tượng hai lớp của Android.
    """
    k = buoi + ("n" if nho else "k"); M = BUOI[buoi]; toi = buoi == "toi"
    size, day = 512 + 2 * pad, 512 + pad
    d = lg("s" + k, *M["troi"], v=DOC % (0, 512)) + rg("m" + k, 256, 214, 200, *M["tron"]) + rg("q" + k, 256, 230, 330, *M["quang"])
    d += rg("d" + k, 208, 176, 330, (0, "#fffef6", 1), (.42, "#fff4cd", 1), (.75, "#ffe09a", 1), (1, "#f2b765", 1)) + lg("c" + k, (0, "#fff6d4"), (1, "#ffdf98"))
    d += lg("t" + k, (0, "#ffb95e"), (.55, "#ff9040"), (1, "#f2702c")) + lg("u" + k, (0, "#c8481f"), (1, "#e8662c")) + rg("e" + k, 256, 262, 200, (0, "#33224a", 1), (1, "#1c1333", 1)) + lg("ey" + k, (0, "#1a1230"), (.6, "#2c1d44"), (1, "#6a4468"))
    d += lg("w1" + k, (0, M["sau"][0]), (1, M["sau"][1]), v=DOC % (370, 512)) + lg("w2" + k, (0, M["nuoc"][0]), (.45, M["nuoc"][1]), (1, M["nuoc"][2]), v=DOC % (396, 512)) + lg("f" + k, (0, "#ffd9a8"), (.5, "#fffbe8"), (1, "#ffd9a8"), v="gradientUnits='userSpaceOnUse' x1='-20' x2='532' y1='0' y2='0'")
    d += mo("b4" + k, 4) + mo("b8" + k, 8) + mo("b16" + k, 16) + f"<clipPath id='cd{k}'><path d='{DAU}'/></clipPath><clipPath id='cw{k}'><path d='{TRUOC}V{day}H-160Z'/></clipPath><clipPath id='ct{k}'><path d='{MO_TREN}'/></clipPath><clipPath id='r{k}'><rect width='512' height='512' rx='115'/></clipPath>"
    U = lambda x: f"url(#{x}{k})"
    khung = f"x='{-pad}' y='{-pad}' width='{size}' height='{size}'"
    s = f"<rect {khung} fill='{U('s')}'/><rect {khung} fill='{U('q')}'/>"
    if not nho and buoi != "ngay":
        s += "".join(f"<circle cx='{x}' cy='{y}' r='{q}' fill='#fff' opacity='{o}'/>" for x, y, q, o in ((62, 96, 2.6, .9), (112, 52, 2, .7), (404, 46, 2.8, .9), (452, 104, 2, .75), (346, 28, 1.8, .6), (38, 168, 1.8, .5), (474, 176, 2, .5)) if not (toi and x in (404, 452)))
    s += f"<circle cx='256' cy='226' r='{204 if nho else 200}' fill='{U('m')}'/>"
    if not nho:
        s += f"<path d='M-160 340C-120 310 -60 386 -20 346C20 306 50 300 84 326C104 312 124 318 150 344V420H-160Z' fill='{M['nui'][0]}' opacity='.8'/><path d='M680 340C640 310 564 360 532 330C500 300 470 298 440 322C420 310 396 318 366 346V420H680Z' fill='{M['nui'][0]}' opacity='.85'/><path d='M-160 366C-120 340 -60 396 -20 370C20 344 60 344 110 368V420H-160ZM680 366C640 340 574 386 532 362C490 338 450 342 404 368V420H680Z' fill='{M['nui'][1]}' opacity='.9'/>"
    s += f"<path d='{SAU}V{day}H-160Z' fill='{U('w1')}'/>"
    if not nho: s += f"<path d='{SAU}' fill='none' stroke='#ffd9b8' stroke-width='4' opacity='.55'/>"
    if toi: s += f"<circle cx='408' cy='100' r='58' fill='#9db4ff' opacity='.38' filter='{U('b16')}'/><path d='M416 {60 if nho else 64}A{40 if nho else 36} {40 if nho else 36} 0 1 0 446 118A{33 if nho else 30} {33 if nho else 30} 0 0 1 416 {60 if nho else 64}Z' fill='#ffeeb5'/>"
    nen, s = s, ""
    # vịt
    s += "<g transform='translate(-20.500 -14) scale(1.08)'>"
    s += "".join(f"<path d='{c}' fill='{U('c')}'/>" for c in CHOM)
    if not nho: s += "<path d='M222 112C212 96 210 80 214 66M268 112C268 92 276 74 290 62' fill='none' stroke='#efb35f' stroke-width='5' stroke-linecap='round' opacity='.55'/>"
    s += f"<path d='{DAU}' fill='{U('d')}'/><g clip-path='{U('cd')}'>"
    s += f"<ellipse cx='426' cy='372' rx='74' ry='130' fill='#e79a4e' opacity='.42' filter='{U('b16')}'/><ellipse cx='256' cy='448' rx='190' ry='44' fill='{M['chan']}' opacity='.5' filter='{U('b16')}'/>"
    s += f"<path d='{DAU}' fill='none' stroke='{M['vien']}' stroke-width='14' opacity='.75' filter='{U('b4')}'/><ellipse cx='204' cy='158' rx='76' ry='28' fill='#fff' opacity='.85' filter='{U('b16')}' transform='rotate(-20 204 158)'/>"
    s += f"<ellipse cx='256' cy='366' rx='84' ry='20' fill='#d98d45' opacity='.5' filter='{U('b8')}'/></g>"
    for x in (134, 378): s += f"<ellipse cx='{x}' cy='312' rx='32' ry='20' fill='#ff8a78' opacity='.5' filter='{U('b8')}'/>"
    R = (25, 30) if nho else (22, 27)
    for x in (172, 340):
        if toi:
            s += f"<path d='M{x - 25} 250C{x - 17} 273 {x + 17} 273 {x + 25} 250' fill='none' stroke='#2b2140' stroke-width='{13 if nho else 10}' stroke-linecap='round'/>"; continue
        s += f"<ellipse cx='{x}' cy='252' rx='{R[0]}' ry='{R[1]}' fill='{U('ey')}'/><circle cx='{x + 7}' cy='241' r='{9.5 if nho else 8.5}' fill='#fff'/>"
        if not nho: s += f"<circle cx='{x - 8}' cy='264' r='4' fill='#fff' opacity='.75'/><path d='M{x - 13} 270A17 20 0 0 0 {x + 14} 267' fill='none' stroke='#c98aa0' stroke-width='3' stroke-linecap='round' opacity='.7'/>"
    s += f"<path d='{MO_DUOI}' fill='{U('u')}'/><path d='{MO_TREN}' fill='{U('t')}'/>"
    if not nho: s += f"<g clip-path='{U('ct')}'><ellipse cx='246' cy='280' rx='56' ry='10' fill='#fff3d0' opacity='.85' filter='{U('b4')}'/><path d='{MO_TREN}' fill='none' stroke='#d9541f' stroke-width='7' opacity='.45' filter='{U('b4')}'/></g><ellipse cx='234' cy='294' rx='5' ry='3.200' fill='#b5441c' opacity='.7' transform='rotate(-18 234 294)'/><ellipse cx='278' cy='294' rx='5' ry='3.200' fill='#b5441c' opacity='.7' transform='rotate(18 278 294)'/>"
    if toi: s += f"<path d='{DAU}' fill='#3a4a9a' opacity='.05'/>"
    s += "</g>"
    # nước
    s += f"<path d='{TRUOC}V{day}H-160Z' fill='{U('w2')}'/><g clip-path='{U('cw')}'>"
    if nho: s += f"<rect x='176' y='456' width='160' height='16' rx='8' fill='{M['vet']}' opacity='.8'/>"
    else:
        s += "".join(f"<rect x='{x}' y='{y}' width='{w}' height='{h}' rx='{h / 2}' fill='{c}' opacity='{o}'/>" for x, y, w, h, c, o in ((176, 446, 160, 7, M["vet"], .85), (206, 464, 112, 6, M["vet"], .65), (228, 480, 66, 5, M["vet"], .45), (92, 456, 46, 5, M["vet2"], .5), (376, 462, 54, 5, M["vet2"], .5), (128, 480, 34, 4, M["vet2"], .45), (350, 484, 40, 4, M["vet2"], .4)))
    s += f"</g><path d='{TRUOC}' fill='none' stroke='{U('f')}' stroke-width='{15 if nho else 11}'/>"
    if not nho:
        s += "<g transform='translate(404 440) rotate(-14)'><path d='M0 0C6 -13 24 -17 34 -7C30 -5 30 -2 34 0C26 10 8 11 0 0Z' fill='#ffc2cf'/><path d='M4 0C12 -5 20 -6 28 -5' fill='none' stroke='#ee8aa3' stroke-width='2' stroke-linecap='round'/></g><g transform='translate(74 432) rotate(18) scale(.8)'><path d='M0 0C6 -13 24 -17 34 -7C30 -5 30 -2 34 0C26 10 8 11 0 0Z' fill='#ffb3c4'/></g>"
    s = {"het": nen + s, "nen": nen, "truoc": s}[lop]
    if bo:
        s = f"<g clip-path='{U('r')}'>{s}</g>"
    return f"<svg xmlns='http://www.w3.org/2000/svg' viewBox='{-pad} {-pad} {size} {size}'><defs>{d}</defs>{s}</svg>\n"


# hình đặc một màu (huy hiệu thông báo, chủ đề đơn sắc của Android chỉ dùng kênh alpha): đầu vịt khoét mắt và mỏ, một nét sóng bên dưới
MOT_MAU = (
    "<mask id='k'><path d='M-160 -160H680V680H-160Z' fill='#fff'/><g fill='#000'><ellipse cx='172' cy='246' rx='25' ry='31'/><ellipse cx='340' cy='246' rx='25' ry='31'/>"
    f"<path d='{MO_TREN}'/><path d='{MO_DUOI}'/></g></mask>"
    f"<g mask='url(#k)' fill='#fff'><path d='{CHOM[0]}'/><path d='M256 112C360 112 422 188 422 288C422 340 413 372 402 400C368 380 330 420 296 410S216 372 180 392S132 408 110 400C99 372 90 340 90 288C90 188 152 112 256 112Z'/></g>"
    "<path d='M92 430C122 446 150 440 182 422S260 426 296 440S372 440 420 424' fill='none' stroke='#fff' stroke-width='22' stroke-linecap='round'/>"
)
