"""Chụp Hộp việc (Đang chờ, Để sau, Đã xong, Dọn, Bảng) theo từng tình huống của mockup (cần máy chủ dev và máy chủ mockup 5180).

Chạy:  python scripts/ui-check/hopviec.py --port 5303 --out scripts/ui-check/out [--sizes 1440x900,390x844] [--states binh-thuong,...] [--all-scenes binh-thuong]
Tên ảnh: hop-viec-<tình huống>-<rộng>-<cảnh>.png. Dữ liệu lấy từ reports/mockup-chung/du-lieu-mau.js (chạy qua mockup 5180) rồi ghi vào localStorage.
"""
import argparse
import json
import re
import sys
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

DAY = '2026-12-13'
SCENES = ['dawn', 'day', 'sunset', 'rain', 'night']
MOCK = 'http://localhost:5180/mockup-chung/du-lieu-mau.js'
# tên ảnh -> (tình huống dữ liệu, đường dẫn thêm, hành động)
STATES = {
    'binh-thuong': ('binh-thuong', '', None),
    'trong': ('trong', '', None),
    'it': ('it', '', None),
    'day': ('day', '', None),
    'ten-dai': ('ten-dai', '', None),
    'qua-han': ('qua-han', '', None),
    'sach': ('sach', '', None),
    'de-sau': ('binh-thuong', '&xem=de-sau', None),
    'da-xong': ('binh-thuong', '&xem=da-xong', None),
    'de-sau-trong': ('it', '&xem=de-sau', None),
    'da-xong-trong': ('trong', '&xem=da-xong', None),
    'don': ('binh-thuong', '', 'don'),
    'bang': ('binh-thuong', '', 'bang'),
    'chon': ('binh-thuong', '', 'chon'),
    'loc': ('binh-thuong', '', 'loc'),
    'nhieu-dong': ('binh-thuong', '', 'nhieu'),
    'menu-viec': ('binh-thuong', '', 'menu'),
    'xep-lich': ('binh-thuong', '', 'xep'),
    'tim': ('binh-thuong', '&xem=da-xong', 'tim'),
}
CLIP_JS = """() => {
  const out = [], W = innerWidth;
  for (const el of document.querySelectorAll('.hv *, .u-sheet *')) {
    if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    if (!r.width || s.visibility === 'hidden' || s.display === 'none') continue;
    const t = el.textContent.trim().slice(0, 30);
    if (r.right > W + 1 || r.left < -1) out.push('ngoài màn: ' + t);
    else if (s.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) out.push('rút gọn (...): ' + t);
    else if (s.overflow !== 'visible' && el.scrollWidth > el.clientWidth + 2 && s.overflowX !== 'auto' && s.overflowX !== 'scroll') out.push('cắt: ' + t);
  }
  return out;
}"""
LATER_EXTRA = [('Xem lại ghi chú lớp Kinh tế', 'hoc', 25, -9), ('Dọn bàn học', 'canhan', 20, -20), ('Làm quen Figma', 'doan', 60, -45)]
DONE_EXTRA = [('Gửi bản nháp cho thầy', 'doan', 30, 0), ('Nộp học phí', 'viec', 10, 0), ('Chạy bộ 3km', 'sk', 30, -1), ('Ôn từ vựng Unit 5', 'hoc', 20, -1), ('Họp nhóm tuần', 'doan', 45, -3), ('Mua đồ ăn tuần', 'canhan', 40, -5), ('Sửa bug đăng nhập', 'viec', 60, -9), ('Viết nhật ký', 'canhan', 15, -12)]


def add_days(iso, n):
    from datetime import date, timedelta
    d = date.fromisoformat(iso) + timedelta(days=n)
    return d.isoformat()


def mock_data(pg, js, key):
    pg.evaluate(js)
    return pg.evaluate("(k) => NHIP_MAU.tinhHuong(k)", key)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', default='5303')
    ap.add_argument('--out', default='scripts/ui-check/out')
    ap.add_argument('--sizes', default='1440x900,390x844')
    ap.add_argument('--states', default=','.join(STATES))
    ap.add_argument('--all-scenes', default='binh-thuong')
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    js = urllib.request.urlopen(MOCK).read().decode('utf8')
    sizes = [tuple(map(int, s.split('x'))) for s in a.sizes.split(',') if s]
    states = [s for s in a.states.split(',') if s]
    allsc = set(a.all_scenes.split(','))
    base = f'http://localhost:{a.port}'
    errors, info = [], []
    n = 0
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge')
        for (w, h) in sizes:
            ctx = b.new_context(viewport={'width': w, 'height': h})
            ctx.add_init_script("try{localStorage.setItem('nhip-welcomed','1');localStorage.setItem('nhip-agent-consent','1');localStorage.setItem('nhip-nudge-off','x');localStorage.setItem('nhip-start','off')}catch(e){}")
            pg = ctx.new_page()
            cur = {'tag': ''}
            pg.on('console', lambda m: errors.append(f"{cur['tag']} console: {m.text[:200]}") if m.type == 'error' and 'favicon' not in m.text and not re.search(r'fonts\.(googleapis|gstatic)', m.text) else None)
            pg.on('pageerror', lambda e: errors.append(f"{cur['tag']} pageerror: {str(e)[:200]}"))
            mp = ctx.new_page()
            mp.goto('about:blank')
            for st in states:
                data_key, extra, act = STATES[st]
                for sc in (SCENES if st in allsc and w in (1440, 390) else ['sunset']):
                    cur['tag'] = f'{st} {w} {sc}'
                    try:
                        key = 'binh-thuong' if data_key == 'sach' else data_key
                        d = mock_data(mp, js, key)
                        tasks = d['tasks']
                        if data_key == 'sach':
                            tasks = [t for t in tasks if t['status'] in ('scheduled',) and t.get('start') is not None]
                        if st in ('de-sau', 'binh-thuong', 'da-xong', 'sach', 'tim', 'it', 'trong') or True:
                            if data_key in ('binh-thuong', 'sach') or st in ('de-sau-trong',):
                                pass
                        if data_key == 'binh-thuong' and st not in ('de-sau-trong',):
                            for i, (name, lab, dur, ago) in enumerate(LATER_EXTRA):
                                tasks.append({'id': f'ml{i}', 'title': name, 'labelId': lab, 'duration': dur, 'status': 'later', 'createdAt': add_days(DAY, ago)})
                            for i, (name, lab, dur, ago) in enumerate(DONE_EXTRA):
                                dd = add_days(DAY, ago)
                                tasks.append({'id': f'md{i}', 'title': name, 'labelId': lab, 'duration': dur, 'status': 'done', 'createdAt': add_days(dd, -2), 'date': dd, 'start': 540 + i * 30, 'doneAt': dd})
                        pg.goto(f'{base}/hop-viec?d={DAY}&t=1065&reset=1&canh={sc}', wait_until='load', timeout=40000)
                        pg.wait_for_selector('.hv h1', timeout=30000)
                        pg.wait_for_timeout(400)
                        pg.evaluate(
                            """([tasks, labels, habits, goals]) => { const k = Object.keys(localStorage).find(x => x.startsWith('nhip-v2')); const j = JSON.parse(localStorage.getItem(k)); const localStorage.removeItem('nhip-hop-xem'); localStorage.removeItem('nhip-hop-xem-mobile'); const d = j.state.data; d.tasks = tasks; d.labels = labels; d.habits = []; d.goals = []; localStorage.setItem(k, JSON.stringify(j)); }""",
                            [tasks, d['labels'], d['habits'], d['goals']],
                        )
                        pg.goto(f'{base}/hop-viec?d={DAY}&t=1065&canh={sc}{extra}', wait_until='load', timeout=40000)
                        pg.wait_for_selector('.hv h1', timeout=30000)
                        pg.wait_for_timeout(900)
                        if act == 'don':
                            pg.get_by_role('button', name='Dọn', exact=True).click() if w > 900 else (pg.get_by_label('Thêm thao tác cho Hộp việc').click(), pg.get_by_role('menuitem', name='Từng việc').click())
                        elif act == 'bang' and w > 900:
                            pg.get_by_role('button', name='Bảng', exact=True).click()
                        elif act == 'chon':
                            pg.get_by_label('Thêm thao tác cho Hộp việc').click()
                            pg.get_by_role('menuitem', name='Chọn nhiều').click()
                            for k in range(3):
                                pg.locator('.hv-pick input').nth(k).check()
                        elif act == 'loc':
                            pg.get_by_role('button', name=re.compile('Mình có 30')).click()
                        elif act == 'nhieu':
                            pg.locator('.hv-cap textarea').fill('Gửi email cho thầy 15p\nĐặt lịch khám răng mai 9h\nMua sữa #canhan\nĐọc paper 60p hạn thứ sáu')
                        elif act == 'menu':
                            pg.locator('.hv-name').first.click()
                        elif act == 'xep':
                            pg.locator('.hv-name').first.click()
                            pg.get_by_role('button', name=re.compile('Xếp lịch')).last.click()
                        elif act == 'tim':
                            pg.locator('.hv-find').get_by_label('Tìm việc').click()
                            pg.locator('input.hv-q').fill('họp')
                        pg.wait_for_timeout(700)
                        for c in pg.evaluate(CLIP_JS):
                            (errors if c.startswith('ngoài màn') or c.startswith('cắt') else info).append(f'CLIP {st} {w} {sc}: {c}')
                        pg.screenshot(path=str(out / f'hop-viec-{st}-{w}-{sc}.png'))
                        n += 1
                    except Exception as e:  # noqa: BLE001
                        errors.append(f'{cur["tag"]} lỗi: {str(e)[:200]}')
            ctx.close()
        b.close()
    print(f'hopviec: {n} ảnh -> {out}')
    print('rút gọn có chủ ý (...):', len(info))
    print('errors:', len(errors))
    for e in dict.fromkeys(errors):
        print('  ', e)
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
