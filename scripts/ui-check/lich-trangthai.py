"""Chụp trang Lịch theo từng tình huống (?th) và cách xem (?xem), giống mockup lich-moi.html.

Cần máy chủ dev:  npx vite --port 5304 --strictPort
Chạy:  python scripts/ui-check/lich-trangthai.py --port 5304 --out scripts/ui-check/out [--sizes 1440x900,390x844] [--ths binh-thuong,...] [--xems d,w,m,3] [--all-scenes binh-thuong]
Tên ảnh: lich-<th>-<xem>-<rộng>-<cảnh>.png; ảnh binh-thuong của cách xem mặc định còn được lưu thêm là lich-<rộng>-<cảnh>.png (khớp anh-xa.json).
Dữ liệu ghi thẳng vào localStorage sau ?reset=1 (cố định ngày 2026-12-13, giờ 14:00).
"""
import argparse, re, sys
from datetime import date, timedelta
from pathlib import Path
from playwright.sync_api import sync_playwright

TODAY = date(2026, 12, 13)
SCENES = ['dawn', 'day', 'sunset', 'rain', 'night']
THS = ['binh-thuong', 'trung-gio', 'qua-han', 'qua-tai', 'trong']
NOW = 1065  # 17:45 như mockup


def iso(d): return d.isoformat()


def build(th):
    seq = [0]
    out = []

    def add(title, label, dur, d, start, **x):
        seq[0] += 1
        t = {'id': f'lt{seq[0]}', 'title': title, 'labelId': label, 'duration': dur, 'status': 'scheduled', 'date': iso(d), 'start': start, 'createdAt': iso(TODAY - timedelta(days=5))}
        t.update(x)
        out.append(t)
        return t
    if th == 'trong':
        return out
    w0 = TODAY - timedelta(days=TODAY.weekday())
    w1 = w0 + timedelta(days=7)
    # hai chuỗi lặp thật: buổi từ hôm nay trở đi do app tự sinh, buổi đã qua ghi sẵn là đã xong
    for k in (0, 2, 4):
        d = w0 + timedelta(days=k)
        if d < TODAY:
            add('Chạy bộ 30 phút', 'sk', 30, d, 390, status='done', doneAt=iso(d), repeatSeriesId='sr1', repeatOn=iso(d))
    d = w0 + timedelta(days=1)
    add('Họp nhóm đồ án', 'hoc', 60, d, 1140, status='done', doneAt=iso(d), repeatSeriesId='sr2', repeatOn=iso(d))
    past = [(0, 'Học từ vựng TOEIC', 'hoc', 30, 1260), (0, 'Ca làm thêm ở quán', 'viec', 180, 1020), (1, 'Ôn chương 3 Giải tích', 'hoc', 90, 540), (2, 'Viết phần mở đầu đồ án', 'hoc', 120, 840), (2, 'Ca làm thêm ở quán', 'viec', 180, 1020),
            (3, 'Luyện đọc đề 3', 'hoc', 60, 480), (3, 'Gọi điện về nhà', 'canhan', 30, 1230), (4, 'Ca làm thêm ở quán', 'viec', 180, 1020), (4, 'Nộp bài tập nhóm', 'hoc', 45, 600), (5, 'Dọn phòng', 'canhan', 45, 540), (5, 'Đọc tài liệu đồ án', 'hoc', 90, 840)]
    for k, ti, l, du, st in past:
        d = w0 + timedelta(days=k)
        t = add(ti, l, du, d, st, status='done', doneAt=iso(d))
        if ti == 'Đọc tài liệu đồ án':
            t['status'] = 'scheduled'
            t.pop('doneAt')
    nxt = [(0, 'Ca làm thêm ở quán', 'viec', 180, 1020), (0, 'Luyện nghe đề 5', 'hoc', 45, 540), (1, 'Gặp thầy hướng dẫn', 'hoc', 45, 600), (2, 'Ca làm thêm ở quán', 'viec', 180, 1020), (3, 'Thi thử TOEIC', 'hoc', 120, 480), (4, 'Ca làm thêm ở quán', 'viec', 180, 1020), (5, 'Cà phê với Mai', 'canhan', 90, 900)]
    for k, ti, l, du, st in nxt:
        add(ti, l, du, w1 + timedelta(days=k), st)
    if th == 'qua-tai':
        add('Ca làm thêm ở quán', 'viec', 180, TODAY, 1140)
        add('Viết báo cáo thực tập', 'viec', 240, TODAY, 1140)
        add('Sửa slide theo góp ý', 'hoc', 60, TODAY, 750)
    if th == 'trung-gio':
        add('Họp nhóm đồ án qua Meet', 'hoc', 45, TODAY, 1050)
    # hôm nay như mockup: hai việc lỡ chiều nay, một việc đang diễn ra, hai việc sắp tới
    add('Đọc tài liệu đồ án', 'hoc', 90, TODAY, 840)
    add('Sửa slide thuyết trình', 'hoc', 90, TODAY, 840)
    add('Luyện nghe đề 4', 'hoc', 45, TODAY, 1050)
    add('Đi bộ ven hồ', 'sk', 30, TODAY, 1110)
    add('Tổng kết tuần', 'canhan', 30, TODAY, 1230)
    if th == 'qua-han':
        add('Gửi bản báo giá', 'viec', 30, TODAY, 780)
    # vài việc chưa xếp giờ
    for i, n in enumerate(['Soạn email cho cô', 'Đọc chương 4', 'Đặt lịch khám']):
        out.append({'id': f'lu{i}', 'title': n, 'labelId': 'canhan', 'duration': 30 + 15 * i, 'status': 'inbox', 'createdAt': iso(TODAY)})
    return out


def series(th):
    if th == 'trong':
        return []
    w0 = TODAY - timedelta(days=TODAY.weekday())
    return [
        {'id': 'sr1', 'title': 'Chạy bộ 30 phút', 'labelId': 'sk', 'duration': 30, 'start': 390, 'firstDate': iso(w0), 'cadence': 'weekly', 'weekdays': [0, 2, 4], 'skipped': []},
        {'id': 'sr2', 'title': 'Họp nhóm đồ án', 'labelId': 'hoc', 'duration': 60, 'start': 1140, 'firstDate': iso(w0), 'cadence': 'weekly', 'weekdays': [1], 'skipped': []},
    ]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', default='5304')
    ap.add_argument('--out', default='scripts/ui-check/out')
    ap.add_argument('--sizes', default='1440x900,390x844')
    ap.add_argument('--ths', default=','.join(THS))
    ap.add_argument('--xems', default='d,w,m,3')
    ap.add_argument('--all-scenes', default='binh-thuong')
    ap.add_argument('--extra-sizes', default='1024x768,320x640')
    a = ap.parse_args()
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{a.port}'
    errors, n = [], 0
    clip = """() => { const o=[],W=innerWidth; for (const el of document.querySelectorAll('.pg-lich *')) { if (![...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())) continue; const r=el.getBoundingClientRect(), s=getComputedStyle(el); if(!r.width||s.visibility==='hidden'||s.display==='none') continue; if (r.right>W+1||r.left<-1) o.push('ngoài màn: '+el.textContent.trim().slice(0,30)); } return o }"""
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge')
        jobs = []
        for sz in a.sizes.split(','):
            for th in a.ths.split(','):
                for xem in a.xems.split(','):
                    scs = SCENES if th in a.all_scenes.split(',') and xem == ('d' if sz.startswith('390') else 'w') else ['sunset']
                    for sc in scs:
                        jobs.append((sz, th, xem, sc))
        for sz in [s for s in a.extra_sizes.split(',') if s]:
            jobs.append((sz, 'binh-thuong', 'w' if not sz.startswith('320') else 'd', 'sunset'))
        by = {}
        for j in jobs:
            by.setdefault(j[0], []).append(j)
        for sz, lst in by.items():
            w, h = map(int, sz.split('x'))
            ctx = b.new_context(viewport={'width': w, 'height': h})
            ctx.add_init_script("try{localStorage.setItem('nhip-welcomed','1');localStorage.setItem('nhip-agent-consent','1');localStorage.setItem('nhip-nudge-off','x');localStorage.setItem('nhip-start','off')}catch(e){}")
            pg = ctx.new_page()
            tag = {'t': ''}
            pg.on('console', lambda m: errors.append(f"{tag['t']} console: {m.text[:200]}") if m.type == 'error' and 'favicon' not in m.text and not re.search(r'fonts\.(googleapis|gstatic)', m.text) else None)
            pg.on('pageerror', lambda e: errors.append(f"{tag['t']} pageerror: {str(e)[:200]}"))
            for (_, th, xem, sc) in lst:
                tag['t'] = f'{th} {xem} {w} {sc}'
                try:
                    pg.goto(f'{base}/lich?d={TODAY}&t={NOW}&reset=1&canh={sc}', wait_until='load', timeout=40000)
                    pg.wait_for_selector('.pg-lich', timeout=30000)
                    pg.wait_for_timeout(400)
                    pg.evaluate("""([tasks, ts]) => { const k = Object.keys(localStorage).find(x => x.startsWith('nhip-v2')); const j = JSON.parse(localStorage.getItem(k)); j.state.data.tasks = tasks; j.state.data.taskSeries = ts; localStorage.setItem(k, JSON.stringify(j)); }""", [build(th), series(th)])
                    pg.goto(f'{base}/lich?d={TODAY}&t={NOW}&canh={sc}&v={xem}', wait_until='load', timeout=40000)
                    pg.wait_for_selector('.pg-lich .calGrid', timeout=30000)
                    pg.wait_for_timeout(1200)
                    for c in pg.evaluate(clip):
                        errors.append(f'CLIP {tag["t"]}: {c}')
                    pg.screenshot(path=str(out / f'lich-{th}-{xem}-{w}-{sc}.png'))
                    if th == 'binh-thuong' and xem == ('d' if w < 600 else 'w'):
                        pg.screenshot(path=str(out / f'lich-{w}-{sc}.png'))
                    n += 1
                except Exception as e:  # noqa: BLE001
                    errors.append(f'{tag["t"]} lỗi: {str(e)[:160]}')
            ctx.close()
        b.close()
    print(f'lich-trangthai: {n} ảnh -> {out}\nerrors: {len(errors)}')
    for e in dict.fromkeys(errors):
        print('  ', e)
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
