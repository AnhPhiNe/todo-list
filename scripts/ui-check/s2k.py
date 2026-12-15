"""S2k: chụp Xếp lịch, Menu việc, hàng nhãn trong form việc, Khép lại hôm nay.
Cần máy chủ dev: npx vite --port 5331 --strictPort
Chạy: python scripts/ui-check/s2k.py --port 5331 --out scripts/ui-check/out/s2k
"""
import argparse
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from playwright.sync_api import sync_playwright  # noqa: E402

import s2h  # noqa: E402

D15 = s2h.D15


def khuya_data(n):
    names = [n['cham'], n['long'], n['slide'], n['nghe'], n['ielts']]
    ts = [s2h.sched(i, names[i], D15, 1100 + i * 20, 30, 'hoc') for i in range(5)]
    ts.append(s2h.sched(9, 'Đã xong', D15, 480, 30, 'hoc', status='done', doneAt=D15))
    return '/hom-nay', D15, 1380, ts, []


def open_menu(pg):
    pg.locator('.hv-row .hv-name').first.click()
    pg.wait_for_timeout(350)


def run_state(pg, st):
    if st.startswith('menu'):
        open_menu(pg)
        if st == 'menu-nhan':
            pg.locator('.tm-row', has_text='Nhãn').first.click()
        elif st == 'menu-tg':
            pg.locator('.tm-row', has_text='Thời lượng').first.click()
    elif st.startswith('xep'):
        open_menu(pg)
        pg.get_by_role('dialog').get_by_role('button', name='Xếp lịch').first.click()
        pg.wait_for_timeout(350)
        if st == 'xep-chon':
            pg.get_by_role('button', name='Chọn ngày').click()
    elif st == 'form':
        open_menu(pg)
        pg.get_by_role('button', name=re.compile('^Sửa chi tiết')).click()
        pg.wait_for_timeout(500)
        pg.get_by_role('radiogroup', name='Nhãn').scroll_into_view_if_needed()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', default='5331')
    ap.add_argument('--out', default='scripts/ui-check/out/s2k')
    ap.add_argument('--sizes', default='1440x900,390x844,320x640')
    ap.add_argument('--states', default='xep,xep-chon,menu,menu-nhan,menu-tg,form,khuya')
    ap.add_argument('--names', default='dai,thuong')
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{a.port}'
    errors, cnt = [], 0
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge')
        for sz in a.sizes.split(','):
            w, h = map(int, sz.split('x'))
            desk = w > 900
            ctx = b.new_context(viewport={'width': w, 'height': h}, has_touch=not desk, is_mobile=False)
            ctx.add_init_script("try{localStorage.setItem('nhip-welcomed','1');localStorage.setItem('nhip-agent-consent','1');localStorage.setItem('nhip-nudge-off','1');localStorage.setItem('nhip-start','off')}catch(e){}")
            pg = ctx.new_page()
            pg.set_default_timeout(8000)
            tag = {'t': ''}
            pg.on('console', lambda m: errors.append(f"{tag['t']} console: {m.text[:200]}") if m.type == 'error' and 'favicon' not in m.text and not re.search(r'fonts\.(googleapis|gstatic)', m.text) else None)
            pg.on('pageerror', lambda e: errors.append(f"{tag['t']} pageerror: {str(e)[:200]}"))
            for st in [s for s in a.states.split(',') if s]:
                for nmk in a.names.split(','):
                    n = s2h.nm(nmk == 'thuong')
                    tag['t'] = f'{st}-{nmk} {w}'
                    try:
                        path, day, t, tasks, series = khuya_data(n) if st == 'khuya' else s2h.data_for('menuhop', n)
                        pg.goto(f'{base}{path}?d={day}&t={t}&reset=1'+ ('' if st == 'khuya' else '&canh=sunset'), wait_until='load', timeout=40000)
                        pg.wait_for_timeout(900)
                        pg.evaluate(s2h.SETUP_JS, [tasks, series, s2h.LONGLAB if nmk == 'dai' else 'Dự án'])
                        pg.goto(f'{base}{path}?d={day}&t={t}' + ('' if st == 'khuya' else '&canh=sunset'), wait_until='load', timeout=40000)
                        pg.wait_for_timeout(1300)
                        run_state(pg, st)
                        pg.wait_for_timeout(600)
                        for c in pg.evaluate(s2h.CLIP):
                            errors.append(f'CLIP {tag["t"]}: {c}')
                        if not desk:
                            for c in pg.evaluate(s2h.TOUCH):
                                errors.append(f'TOUCH {tag["t"]}: {c}')
                        pg.screenshot(path=str(out / f'{st}-{nmk}-{w}.png'))
                        if st in ('xep', 'xep-chon', 'form', 'menu-nhan') and pg.locator('.u-sheet-b').count():
                            pg.evaluate("() => { const b = document.querySelector('.u-sheet-b'); b.scrollTop = b.scrollHeight }")
                            pg.wait_for_timeout(200)
                            pg.screenshot(path=str(out / f'{st}-{nmk}-{w}-end.png'))
                        print('ok', st, nmk, w, flush=True)
                        cnt += 1
                    except Exception as e:  # noqa: BLE001
                        errors.append(f'{tag["t"]} lỗi: {str(e)[:220]}')
            ctx.close()
        b.close()
    print(f's2k: {cnt} ảnh -> {out}\nerrors: {len(errors)}')
    for e in dict.fromkeys(errors):
        print('  ', e)
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
