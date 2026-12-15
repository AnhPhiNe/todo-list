"""Chụp form việc (TaskForm) theo từng trạng thái của mockup form-viec.html.

Cần máy chủ dev:  npx vite --port 5306 --strictPort
Chạy:  PYTHONIOENCODING=utf-8 python scripts/ui-check/form-viec.py --port 5306 --out scripts/ui-check/out/form-viec [--sizes 1440x900,390x844,320x640] [--only moi,sua]
Dữ liệu ghi thẳng vào localStorage sau ?reset=1 (cố định ngày 2026-12-13, giờ 17:45 như mockup).
Tên ảnh: app-<trạng thái>-<rộng>.png (và -cuon cho cuộn cuối form).
"""
import argparse, re, sys
from datetime import date, timedelta
from pathlib import Path
from playwright.sync_api import sync_playwright

TODAY = date(2026, 12, 13)
NOW = 1065


def iso(d): return d.isoformat()


def tasks():
    w0 = TODAY - timedelta(days=TODAY.weekday())
    w1 = w0 + timedelta(days=7)
    t = []

    def add(id, title, label, dur, d, start, **x):
        o = {'id': id, 'title': title, 'labelId': label, 'duration': dur, 'status': 'scheduled', 'createdAt': iso(TODAY - timedelta(days=3))}
        if d is not None:
            o['date'] = iso(d)
        if start is not None:
            o['start'] = start
        o.update(x)
        t.append(o)
    add('tg', 'Gửi email cho thầy hướng dẫn', 'hoc', 30, TODAY, 1170, note='Đính kèm đề cương bản 2, hỏi thầy về lịch bảo vệ thử.',
        subtasks=[{'id': 's1', 'title': 'Đính kèm đề cương bản 2', 'done': True}, {'id': 's2', 'title': 'Viết lời nhắn ngắn gọn', 'done': False}, {'id': 's3', 'title': 'Kiểm tra lại địa chỉ email của thầy', 'done': False}])
    add('tl', 'Chuẩn bị báo cáo tiến độ đồ án cho buổi gặp thầy', 'hoc', 120, TODAY + timedelta(days=1), 840, due=iso(TODAY + timedelta(days=7)), dueTime=1020, urgent=True, remindBefore=30,
        note='Tóm tắt chương 1–2 trong một trang. Chuẩn bị ba câu hỏi về phương pháp khảo sát và danh sách việc còn lại của chương 3.',
        subtasks=[{'id': 'a', 'title': 'Tổng hợp số liệu khảo sát', 'done': True}, {'id': 'b', 'title': 'Dựng bảng so sánh phương pháp', 'done': True}, {'id': 'c', 'title': 'Viết trang tóm tắt', 'done': False}, {'id': 'd', 'title': 'Soạn ba câu hỏi cho thầy', 'done': False}, {'id': 'e', 'title': 'In bản giấy', 'done': False}],
        links=[{'title': 'Google Docs', 'url': 'https://docs.google.com/document/d/bao-cao-tien-do'}, {'title': 'Google Meet', 'url': 'https://meet.google.com/abc-defg-hij'}])
    add('tc', 'Họp nhóm đồ án', 'hoc', 60, w1 + timedelta(days=1), 1140)
    add('th', 'Hộp: Soạn email cho cô', 'canhan', 30, None, None, status='inbox')
    add('tz', 'Đọc chương 4', 'hoc', 45, None, None, status='inbox')
    add('tx', 'Gọi điện xác nhận', 'canhan', 15, TODAY, None)
    # buổi lặp của chuỗi sr1 (T2, T4, T6): ngày mai 14/12 là thứ Hai
    return t


def series():
    w0 = TODAY - timedelta(days=TODAY.weekday())
    return [{'id': 'sr1', 'title': 'Ôn từ vựng IELTS', 'labelId': 'hoc', 'duration': 60, 'start': 1200, 'firstDate': iso(w0), 'cadence': 'weekly', 'weekdays': [0, 2], 'skipped': [], 'remindBefore': 10}]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', default='5306')
    ap.add_argument('--out', default='scripts/ui-check/out/form-viec')
    ap.add_argument('--sizes', default='1440x900,390x844,320x640')
    ap.add_argument('--only', default='')
    a = ap.parse_args()
    only = [x for x in a.only.split(',') if x]
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{a.port}'
    errors, n = [], 0

    def want(k): return not only or k in only
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge')
        for sz in a.sizes.split(','):
            w, h = map(int, sz.split('x'))
            mob = w < 900
            ctx = b.new_context(viewport={'width': w, 'height': h})
            ctx.add_init_script("try{localStorage.setItem('nhip-welcomed','1');localStorage.setItem('nhip-agent-consent','1');localStorage.setItem('nhip-nudge-off','x');localStorage.setItem('nhip-start','off')}catch(e){}")
            pg = ctx.new_page()
            tag = {'t': ''}
            pg.on('console', lambda m: errors.append(f"{tag['t']} console: {m.text[:200]}") if m.type == 'error' and 'favicon' not in m.text and not re.search(r'fonts\.(googleapis|gstatic)', m.text) else None)
            pg.on('pageerror', lambda e: errors.append(f"{tag['t']} pageerror: {str(e)[:200]}"))

            def boot(path, extra=''):
                pg.goto(f'{base}{path}?d={TODAY}&t={NOW}&reset=1&canh=sunset{extra}', wait_until='load', timeout=40000)
                pg.wait_for_timeout(500)
                pg.evaluate("""([tasks, ts]) => { const k = Object.keys(localStorage).find(x => x.startsWith('nhip-v2')); const j = JSON.parse(localStorage.getItem(k)); j.state.data.tasks = tasks; j.state.data.taskSeries = ts; localStorage.setItem(k, JSON.stringify(j)); }""", [tasks(), series()])

            def go(path, extra=''):
                pg.goto(f'{base}{path}?d={TODAY}&t={NOW}&canh=sunset{extra}', wait_until='load', timeout=40000)
                pg.wait_for_timeout(1200)

            def shot(name):
                nonlocal n
                pg.wait_for_timeout(350)
                pg.screenshot(path=str(out / f'app-{name}-{w}.png'))
                for c in pg.evaluate("""() => { const o=[],W=innerWidth; const root=document.querySelector('.tf-sheet'); if(!root) return ['không thấy form']; if (document.documentElement.scrollWidth>W+1) o.push('trang cuộn ngang'); for (const el of root.querySelectorAll('*')) { const r=el.getBoundingClientRect(); if(!r.width) continue; if (r.right>W+1||r.left<-1) o.push('ngoài màn: '+(el.className||el.tagName)+' '+(el.textContent||'').trim().slice(0,24)); } const b=root.querySelector('.u-sheet-b'); if (b && b.scrollWidth>b.clientWidth+1) o.push('thân form cuộn ngang'); return o }"""):
                    errors.append(f'CLIP {name} {w}: {c}')
                n += 1

            def scroll_end():
                pg.evaluate("() => { const b=document.querySelector('.tf-sheet .u-sheet-b'); if(b) b.scrollTop=b.scrollHeight }")

            def close_form():
                pg.keyboard.press('Escape')
                pg.wait_for_timeout(300)

            try:
                if want('moi'):
                    tag['t'] = f'moi {w}'
                    if mob:
                        boot('/lich')
                        go('/lich', '&them=1')
                        pg.get_by_role('button', name='Thêm chi tiết…').click()
                    else:
                        boot('/hop-viec')
                        go('/hop-viec')
                        pg.evaluate("() => window.dispatchEvent(new Event('nhip:add'))")
                    pg.wait_for_selector('.tf-sheet', timeout=8000)
                    shot('moi')
                    pg.get_by_label('Tên việc').first.fill('Ôn từ vựng')
                    pg.get_by_role('button', name='Ngày mai', exact=True).click()
                    pg.get_by_label('Giờ bắt đầu').fill('20:00')
                    pg.get_by_role('button', name='Khác', exact=True).click()
                    pg.get_by_label('Thời lượng (phút)').fill('45')
                    pg.get_by_role('radio', name='Học tập').click()
                    shot('da-dien')
                    scroll_end()
                    pg.get_by_role('button', name='Thêm chi tiết').click()
                    pg.wait_for_timeout(200)
                    scroll_end()
                    shot('da-dien-chi-tiet')
                    close_form()
                if want('sua'):
                    tag['t'] = f'sua {w}'
                    boot('/hop-viec')
                    go('/hop-viec', '&editTask=tg')
                    pg.wait_for_selector('.tf-sheet', timeout=8000)
                    shot('sua')
                    scroll_end()
                    shot('sua-cuon')
                    close_form()
                if want('dai'):
                    tag['t'] = f'dai {w}'
                    boot('/hop-viec')
                    go('/hop-viec', '&editTask=tl')
                    pg.wait_for_selector('.tf-sheet', timeout=8000)
                    shot('dai')
                    scroll_end()
                    shot('dai-cuon')
                    close_form()
                if want('lap'):
                    tag['t'] = f'lap {w}'
                    boot('/hop-viec')
                    go('/hop-viec', '&editTask=sr1:2026-12-14')
                    pg.wait_for_selector('.tf-sheet', timeout=8000)
                    shot('lap')
                    pg.get_by_label('Tên việc').first.fill('Ôn từ vựng IELTS nâng cao')
                    pg.get_by_role('button', name='Lưu thay đổi').click()
                    pg.wait_for_timeout(300)
                    shot('lap-q')
                    close_form()
                if want('lich'):
                    tag['t'] = f'lich {w}'
                    boot('/lich')
                    go('/lich', '&them=1')
                    pg.get_by_label('Tên việc').first.fill('Họp nhóm đồ án #doan 1 giờ gấp')
                    pg.get_by_role('button', name='Thêm chi tiết…').click()
                    pg.wait_for_selector('.tf-sheet', timeout=8000)
                    shot('lich')
                    close_form()
                if want('hop'):
                    tag['t'] = f'hop {w}'
                    boot('/hop-viec')
                    go('/hop-viec')
                    pg.get_by_text('Hộp: Soạn email cho cô').first.click()
                    pg.wait_for_timeout(500)
                    pg.get_by_role('button', name='Sửa chi tiết').click()
                    pg.wait_for_selector('.tf-sheet', timeout=8000)
                    shot('hop')
                    close_form()
                if want('homnay'):
                    tag['t'] = f'homnay {w}'
                    boot('/hom-nay')
                    go('/hom-nay')
                    pg.get_by_role('button', name=re.compile('^Sửa việc')).first.click()
                    pg.wait_for_selector('.tf-sheet', timeout=8000)
                    shot('homnay')
                    close_form()
            except Exception as e:  # noqa: BLE001
                errors.append(f'{tag["t"]} lỗi: {str(e)[:300]}')
            ctx.close()
        b.close()
    print(f'form-viec: {n} ảnh -> {out}\nerrors: {len(errors)}')
    for e in dict.fromkeys(errors):
        print('  ', e)
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
