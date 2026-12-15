"""Chụp các bảng "điện thoại gọn" (đợt A, mockup mobile-goi) với tên dài và tên thường, kèm kiểm tự động.

Cần máy chủ dev:  npx vite --port 5318 --strictPort
Chạy:  python scripts/ui-check/s2h.py --port 5318 --out scripts/ui-check/out/s2h [--sizes 320x640,390x844,1024x768,1440x900] [--states khep,nhe,...] [--names dai,thuong]
Tên ảnh: <trạng-thái>-<tên>-<rộng>.png. Kiểm: tràn ngang, nút < 44px (điện thoại), chữ ngoài màn, lỗi console.
"""
import argparse
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

D15 = '2026-12-15'
D13 = '2026-12-13'
LONGLAB = 'Dự án tốt nghiệp chuyên ngành khoa học dữ liệu'


def nm(short):
    long_ = 'Học 20 từ vựng chủ đề văn phòng và ôn lại ngữ pháp bài 5'
    if short:
        return dict(long='Học từ vựng', lab='Dự án', cham='Nộp chấm công', slide='Làm slide đồ án', nghe='Luyện nghe TOEIC', ielts='Ôn từ vựng IELTS', tk='Tổng kết tuần',
                    qh='Quá hạn: Học từ vựng', goi='Gọi phòng đào tạo', atomic='Đọc Atomic Habits chương 3', rang='Đặt lịch khám răng', mail='Gửi email cho thầy')
    return dict(long=long_, lab=LONGLAB, cham='Nộp bảng chấm công tháng 12 cho phòng nhân sự', slide='Chuẩn bị slide thuyết trình nhóm đồ án tốt nghiệp môn học máy',
                nghe='Luyện nghe đề số 4 phần 3 và phần 4 TOEIC', ielts='Ôn từ vựng IELTS chủ đề văn phòng và công nghệ', tk='Tổng kết tuần và lên kế hoạch cho tuần tiếp theo',
                qh='Việc quá hạn: ' + long_, goi='Gọi điện xác nhận lịch hẹn với phòng đào tạo', atomic='Đọc Atomic Habits chương 3', rang='Đặt lịch khám răng',
                mail='Gửi email cho thầy hướng dẫn về đề cương')


def sched(i, title, d, start, dur=30, label='hoc', **x):
    t = {'id': f's{i}', 'title': title, 'labelId': label, 'duration': dur, 'status': 'scheduled', 'date': d, 'start': start, 'createdAt': D13}
    t.update(x)
    return t


def inbox(i, title, dur=30, label='hoc', **x):
    t = {'id': f'i{i}', 'title': title, 'labelId': label, 'duration': dur, 'status': 'inbox', 'createdAt': '2026-12-10'}
    t.update(x)
    return t


def data_for(st, n):
    """(đường dẫn, ngày, phút, việc, chuỗi lặp, nhãn dài?)"""
    series = []
    if st == 'khep':
        names = [n['cham'], n['long'], n['slide'], n['nghe'], n['ielts'], n['tk'], 'Việc 7', 'Việc 8', 'Việc 9', 'Việc 10', 'Việc 11']
        ts = [sched(i, names[i], D13, 360 + i * 70, 30, 'hoc', **({'status': 'done', 'doneAt': D13} if i == 10 else {})) for i in range(11)]
        return '/hom-nay', D13, 1380, ts, series
    if st in ('ds', 'scene'):
        ts = [sched(1, n['cham'], D15, 400, 30), sched(2, n['long'], D15, 480, 60), sched(3, n['slide'], D15, 840, 60), sched(4, n['nghe'], D15, 1000, 45, status='done', doneAt=D15)]
        return '/hom-nay', D15, 720, ts, series
    if st in ('nhe', 'nhe-sau'):
        ts = [sched(i, f'Việc dày {i + 1}: {n["long"]}' if len(n['long']) > 20 else f'Việc dày {i + 1}', D15, m, d) for i, (m, d) in enumerate([(480, 120), (610, 120), (740, 120), (870, 120), (1010, 90)])]
        return '/hom-nay', D15, 420, ts, series
    if st in ('chon', 'chon-ngan', 'menuhop', 'menuhop-nhan', 'menuhop-tg', 'hop-cho', 'hop-more', 'menu-lich-more', 'toast', 'hop-menu', 'pend'):
        ts = [inbox(1, n['qh'], 30, 'dai', due='2026-12-13'), inbox(2, n['long'], 20, 'dai', due=D15), inbox(3, n['atomic'], 40, 'hoc', due=D15), inbox(4, n['rang'], 10, 'canhan', due='2026-12-16'),
              inbox(5, n['goi'], 15, 'viec'), inbox(6, n['mail'], 15, 'hoc'), inbox(7, 'Việc 7', 15), inbox(8, 'Việc 8', 15), inbox(9, 'Việc 9', 15), inbox(10, 'Việc 10', 15), inbox(11, 'Việc 11', 15)]
        return '/hop-viec', D15, 707, ts, series
    if st in ('don', 'don-thap'):
        ts = [inbox(1, n['goi'], 15, 'dai', due='2026-12-13', createdAt='2026-12-01')] + [inbox(i, f'Việc {i}', 15, 'hoc', createdAt='2026-12-01') for i in range(2, 9)]
        return '/hop-viec', D15, 707, ts, series
    if st in ('doi', 'doi-tuy', 'menulap', 'menulap-thuong', 'menulap-lo', 'menulap-xong', 'khay', 'lich-more', 'lich-thang', 'lich-ngay', 'lich-3ngay', 'lich-3ngay-dai'):
        ts = [sched(1, n['ielts'], D15, 1200, 60, 'dai', repeatSeriesId='sr1', repeatOn=D15),
              sched(2, n['tk'], D15, 1230, 60, 'hoc'),
              sched(3, n['long'], D15, 600, 60, 'dai'),
              sched(4, n['nghe'], D15, 840, 45, 'hoc'),
              sched(5, n['cham'], D15, 480, 30, 'viec', status='done', doneAt=D15),
              sched(6, 'Việc lỡ buổi sáng', D15, 540, 30, 'viec'),
              ]
        series = [{'id': 'sr1', 'title': n['ielts'], 'labelId': 'dai', 'duration': 60, 'start': 1200, 'firstDate': D13, 'cadence': 'weekly', 'weekdays': [0, 2, 6], 'skipped': []}]
        return '/lich', D15, 1065, ts, series
    return '/hom-nay', D15, 707, [], series


SETUP_JS = """([tasks, series, lab]) => { localStorage.removeItem('nhip-hop-xem'); localStorage.removeItem('nhip-hop-xem-mobile'); const k = Object.keys(localStorage).find(x => x.startsWith('nhip-v2')); const j = JSON.parse(localStorage.getItem(k));
  j.state.data.tasks = tasks; j.state.data.taskSeries = series;
  if (!j.state.data.labels.some(l => l.id === 'dai')) j.state.data.labels.push({id:'dai', name: lab, color:'#b79cf2'});
  localStorage.setItem(k, JSON.stringify(j)); }"""

CLIP = """() => { const o=[],W=innerWidth; for (const el of document.querySelectorAll('body *')) {
  if (![...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())) continue; const r=el.getBoundingClientRect(), s=getComputedStyle(el);
  if(!r.width||s.visibility==='hidden'||s.display==='none') continue; const t=el.textContent.trim().slice(0,30);
  if ((r.right>W+1||r.left<-1) && !el.closest('.hv-ranh')) o.push('ngoài màn: '+t); } if (document.documentElement.scrollWidth>innerWidth+1) o.push('cuộn ngang trang: '+document.documentElement.scrollWidth); return o }"""
TOUCH = """() => { const o=[]; const roots=[...document.querySelectorAll('.m-sheet-surface,.hv-bulk,.m-toast,.undoBar,.hv-don,.hn-work,.hv-capwrap')]; for (const root of roots) for (const el of root.querySelectorAll('button:not(.hn-title-b),[role=button],a,[role=tab],summary')) { const r=el.getBoundingClientRect(), s=getComputedStyle(el); if (!r.width||s.visibility==='hidden'||s.display==='none') continue;
  if (r.height<43.5||r.width<43.5) o.push('nhỏ: '+((el.textContent||el.getAttribute('aria-label')||'').trim().slice(0,22))+' '+Math.round(r.width)+'x'+Math.round(r.height)); } return o }"""


def run_state(pg, st, n, w, h):
    """Mở trạng thái sau khi dữ liệu đã nạp."""
    B = lambda name, **k: pg.get_by_role('button', name=name, **k)
    if st == 'nhe':
        B(re.compile('Gợi ý dời bớt|Nhẹ bớt')).first.click()
    elif st == 'chon':
        pg.get_by_role('button', name=re.compile('^Thêm thao tác cho Hộp việc')).click()
        pg.get_by_role('button', name='Sheet', exact=False) if False else None
        pg.get_by_role('menuitem', name='Chọn nhiều').click()
        pg.wait_for_timeout(200)
        pg.locator('.hv-row input[type=checkbox]').nth(0).check()
        pg.locator('.hv-row input[type=checkbox]').nth(1).check()
        pg.locator('.hv-row input[type=checkbox]').nth(2).check()
    elif st.startswith('menuhop'):
        pg.locator('.hv-row .hv-name').first.click()
        pg.wait_for_timeout(300)
        if st == 'menuhop-nhan':
            pg.locator('.tm-row', has_text='Nhãn').first.click()
        elif st == 'menuhop-tg':
            pg.locator('.tm-row', has_text='Thời lượng').first.click()
    elif st == 'khay':
        pg.locator('.trayTog').click()
    elif st == 'ds':
        pg.locator('.hn-sum').click()
    elif st == 'scene':
        pg.locator('.m-head-btn').first.click()
    elif st == 'toast':
        pg.locator('.hv-row .hv-tick').first.click()
        pg.wait_for_timeout(500)
    elif st == 'hop-menu':
        pg.get_by_role('button', name=re.compile('^Thêm thao tác cho Hộp việc')).click()
    elif st == 'don':
        pg.get_by_role('button', name=re.compile('^Thêm thao tác cho Hộp việc')).click()
        pg.get_by_role('menuitem', name='Từng việc').click()
    elif st in ('doi', 'doi-tuy') or st.startswith('menulap'):
        pg.locator('.pg-lich .ev', has_text=n['ielts'][:12]).first.click()
        pg.get_by_role('dialog').wait_for(timeout=5000)
        if st in ('doi', 'doi-tuy'):
            pg.get_by_role('button', name=re.compile('^Dời…')).click()
            pg.wait_for_timeout(300)
        if st == 'doi-tuy':
            pg.get_by_role('button', name=re.compile('^Chọn giờ khác')).click()
            pg.wait_for_timeout(200)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', default='5318')
    ap.add_argument('--out', default='scripts/ui-check/out/s2h')
    ap.add_argument('--sizes', default='320x640,390x844')
    ap.add_argument('--states', default='khep,nhe,chon,menuhop,don,doi,menulap')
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
            ctx.add_init_script("try{localStorage.setItem('nhip-welcomed','1');localStorage.setItem('nhip-agent-consent','1');localStorage.setItem('nhip-nudge-off','x');localStorage.setItem('nhip-start','off')}catch(e){}")
            pg = ctx.new_page()
            pg.set_default_timeout(8000)
            tag = {'t': ''}
            pg.on('console', lambda m: errors.append(f"{tag['t']} console: {m.text[:200]}") if m.type == 'error' and 'favicon' not in m.text and not re.search(r'fonts\.(googleapis|gstatic)', m.text) else None)
            pg.on('pageerror', lambda e: errors.append(f"{tag['t']} pageerror: {str(e)[:200]}"))
            for st in [s for s in a.states.split(',') if s]:
                for nmk in a.names.split(','):
                    n = nm(nmk == 'thuong')
                    tag['t'] = f'{st}-{nmk} {w}'
                    try:
                        path, day, t, tasks, series = data_for(st, n)
                        pg.goto(f'{base}{path}?d={day}&t={t}&reset=1&canh=sunset', wait_until='load', timeout=40000)
                        pg.wait_for_timeout(900)
                        pg.evaluate(SETUP_JS, [tasks, series, LONGLAB if nmk == 'dai' else 'Dự án'])
                        pg.goto(f'{base}{path}?d={day}&t={t}&canh=sunset' + ('&v=' + {'lich-thang': 'm', 'lich-3ngay': '3', 'lich-3ngay-dai': '3'}.get(st, 'd') if path == '/lich' else ''), wait_until='load', timeout=40000)
                        pg.wait_for_timeout(1300)
                        run_state(pg, st, n, w, h)
                        pg.wait_for_timeout(600)
                        for c in pg.evaluate(CLIP):
                            errors.append(f'CLIP {tag["t"]}: {c}')
                        if not desk:
                            for c in pg.evaluate(TOUCH):
                                errors.append(f'TOUCH {tag["t"]}: {c}')
                        pg.screenshot(path=str(out / f'{st}-{nmk}-{w}.png'))
                        print('ok', st, nmk, w, flush=True)
                        cnt += 1
                    except Exception as e:  # noqa: BLE001
                        errors.append(f'{tag["t"]} lỗi: {str(e)[:220]}')
            ctx.close()
        b.close()
    print(f's2h: {cnt} ảnh -> {out}\nerrors: {len(errors)}')
    for e in dict.fromkeys(errors):
        print('  ', e)
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
