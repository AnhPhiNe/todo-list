"""Chụp ảnh các trang của app ở nhiều kích thước và cảnh, đồng thời quét lỗi.

Chạy:  python scripts/ui-check/chup.py --port 5301 --out scripts/ui-check/out
Tùy chọn: --routes /hop-viec,/lich   --sizes 1440x900,390x844   --scenes sunset   --all-scenes /hop-viec,/_ui   --no-shots

Mặc định: mọi trang (kể cả /_ui) ở 1440x900, 1024x768, 390x844, 320x640 với cảnh sunset; các trang trong --all-scenes
(mặc định /hop-viec và /_ui) được chụp đủ 5 cảnh ở 1440x900 và 390x844. Cố định ?d=2026-12-13&t=1065&reset=1.

In ra:
  errors:    lỗi trang và lỗi console (bỏ qua 404 favicon)
  OVERFLOW:  trang tràn ngang (scrollWidth lớn hơn chiều rộng màn)
  VIEN:      nút viên, đổ màu chuyển, phát sáng (xem phụ lục spec S0), kèm vùng KHUNG (thanh bên, dock, đầu trang, toast, /_ui) hoặc CU (nội dung trang cũ)
  TOUCH:     vùng chạm nhỏ hơn 44 ở dock và đầu trang mobile
  DOCK:      dock và nút chính mobile có nằm trong 40% dưới màn hay không
"""
import argparse
import json
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROUTES = ['/hom-nay', '/hop-viec', '/lich', '/tap-trung', '/muc-tieu', '/thoi-quen', '/nhin-lai', '/nhat-ky', '/de-sau', '/tro-ly', '/goi', '/_ui']
SCENES = ['dawn', 'day', 'sunset', 'rain', 'night']
FIXED = 'd=2026-12-13&t=1065&reset=1'

# bộ quét nút viên / đổ màu chuyển / phát sáng (khớp docs/tich-hop-ben-ho/vien-mau.py), có thêm vùng KHUNG hoặc CU
VIEN_JS = r"""() => {
  const out = [];
  const KHUNG = '.rail, .m-nav, .m-head, .toast, .m-toast, .ui-demo, .u-sheet, .acct-menu, .nmod, .u-scrim';
  const blurOf = (sh) => {
    if (!sh || sh === 'none') return 0;
    let m = 0;
    for (const layer of sh.split(/,(?![^(]*\))/)) {
      const nums = layer.replace(/(rgba?|color)\([^)]*\)/g, '').match(/-?\d+(\.\d+)?px/g) || [];
      if (nums.length >= 3) m = Math.max(m, parseFloat(nums[2]));
    }
    return m;
  };
  for (const el of document.querySelectorAll('button,a,[role=button],.cta')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.height < 20) continue;
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none') continue;
    const rad = parseFloat(s.borderTopLeftRadius);
    const round = Math.abs(r.width - r.height) < 6;
    const pill = rad >= r.height / 2 - 1 && r.width > r.height * 1.4;
    const glow = blurOf(s.boxShadow) >= 10;
    const grad = s.backgroundImage.includes('gradient');
    if (round && !grad && !glow) continue;
    if (pill || grad || glow) {
      const t = (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 30);
      out.push({ area: el.closest(KHUNG) ? 'KHUNG' : 'CU', k: t + ' | ' + (el.className || '').toString().slice(0, 40) + ' | ' + (pill ? 'pill ' : '') + (grad ? 'grad ' : '') + (glow ? 'glow' : '') });
    }
  }
  return out;
}"""

OVERFLOW_JS = r"""() => {
  const de = document.documentElement;
  const r = [];
  if (de.scrollWidth > innerWidth + 1) r.push('document ' + de.scrollWidth + '>' + innerWidth);
  for (const sel of ['.page', '.m-layer', '.m-stage', '.rail', '.m-nav', '.m-head']) {
    const el = document.querySelector(sel);
    if (el && el.scrollWidth > el.clientWidth + 1) r.push(sel + ' ' + el.scrollWidth + '>' + el.clientWidth);
  }
  return r;
}"""

TOUCH_JS = r"""() => {
  const out = [];
  for (const el of document.querySelectorAll('.m-nav button, .m-head button')) {
    const r = el.getBoundingClientRect();
    if (!r.width) continue;
    if (r.width < 44 || r.height < 44) out.push((el.getAttribute('aria-label') || el.innerText.trim()) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
  }
  const btns = [...document.querySelectorAll('.m-nav button, .m-head button')].map((e) => e.getBoundingClientRect()).filter((r) => r.width);
  const gaps = [];
  for (let i = 1; i < btns.length; i++) {
    const g = btns[i].left - btns[i - 1].right;
    if (g >= 0 && g < 0 && btns[i].top === btns[i - 1].top) gaps.push(g);
  }
  const nav = document.querySelector('.m-nav');
  const nr = nav ? nav.getBoundingClientRect() : null;
  return { small: out, dockTopFrac: nr ? +(nr.top / innerHeight).toFixed(3) : null, dockBottom: nr ? Math.round(innerHeight - nr.bottom) : null };
}"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', type=int, default=5301)
    ap.add_argument('--out', default='scripts/ui-check/out')
    ap.add_argument('--routes', default=','.join(ROUTES))
    ap.add_argument('--sizes', default='1440x900,1024x768,390x844,320x640')
    ap.add_argument('--scenes', default='sunset')
    ap.add_argument('--all-scenes', default='/hop-viec,/_ui')
    ap.add_argument('--no-shots', action='store_true')
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    routes = [r for r in a.routes.split(',') if r]
    sizes = [tuple(map(int, s.split('x'))) for s in a.sizes.split(',') if s]
    scenes = [s for s in a.scenes.split(',') if s]
    all_scenes = set(r for r in a.all_scenes.split(',') if r)
    errors, overflow, vien, touch = [], [], {}, []
    n = 0
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge')
        for (w, h) in sizes:
            ctx = b.new_context(viewport={'width': w, 'height': h})
            ctx.add_init_script("try{localStorage.setItem('nhip-welcomed','1');localStorage.setItem('nhip-agent-consent','1');localStorage.setItem('nhip-nudge-off','x')}catch(e){}")
            pg = ctx.new_page()
            cur = {'tag': ''}

            def on_console(m):
                if m.type == 'error' and 'favicon' not in m.text and not re.search(r'fonts\.(googleapis|gstatic)', m.text):
                    errors.append(f"{cur['tag']} console: {m.text[:200]}")

            pg.on('console', on_console)
            pg.on('pageerror', lambda e: errors.append(f"{cur['tag']} pageerror: {str(e)[:200]}"))
            pg.on('response', lambda r: errors.append(f"{cur['tag']} http {r.status} {r.url[:120]}") if r.status >= 400 and 'favicon' not in r.url else None)
            for route in routes:
                use = SCENES if (route in all_scenes and w in (1440, 390)) else scenes
                for sc in use:
                    cur['tag'] = f'{route} {w}x{h} {sc}'
                    url = f'http://localhost:{a.port}{route}?{FIXED}&canh={sc}'
                    try:
                        pg.goto(url, wait_until='load', timeout=30000)
                        pg.wait_for_timeout(1400)
                        for o in pg.evaluate(OVERFLOW_JS):
                            overflow.append(f'{cur["tag"]}: {o}')
                        for v in pg.evaluate(VIEN_JS):
                            vien.setdefault((v['area'], v['k']), []).append(f'{route} {w}')
                        if w <= 900:
                            t = pg.evaluate(TOUCH_JS)
                            if t['small']:
                                touch.append(f'{cur["tag"]}: nhỏ {t["small"]}')
                            if t['dockTopFrac'] is not None and t['dockTopFrac'] < 0.6:
                                touch.append(f'{cur["tag"]}: dock không nằm trong 40% dưới (top={t["dockTopFrac"]})')
                        if not a.no_shots:
                            slug = route.strip('/').replace('/', '-') or 'goc'
                            pg.screenshot(path=str(out / f'{slug}-{w}-{sc}.png'))
                        n += 1
                    except Exception as e:  # noqa: BLE001
                        errors.append(f'{cur["tag"]} chụp lỗi: {str(e)[:160]}')
            ctx.close()
        b.close()
    print(f'chup: {n} ảnh -> {out}')
    print('errors:', len(errors))
    for e in dict.fromkeys(errors):
        print('  ', e)
    print('OVERFLOW:', len(overflow))
    for o in overflow:
        print('  ', o)
    print('VIEN:', len(vien))
    for (area, k), where in sorted(vien.items()):
        print(f'   [{area}] {k}  <- {", ".join(sorted(set(where))[:6])}')
    print('TOUCH/DOCK:', len(touch))
    for t in dict.fromkeys(touch):
        print('  ', t)
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
