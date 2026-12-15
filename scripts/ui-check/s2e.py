"""Chụp bảng Thêm việc gộp của Lịch, bảng Nhãn mới và ô ghi nhanh Hộp việc (P2) theo các trạng thái của mockup gop-y-dung-thu.

Cần máy chủ dev:  npx vite --port 5313 --strictPort
Chạy:  python scripts/ui-check/s2e.py --port 5313 --out scripts/ui-check/out/s2e [--sizes 1440x900,390x844,320x640] [--states them-giua,...]
Tên ảnh: <trạng-thái>-<rộng>.png. Cố định ngày 2026-12-13, giờ 17:45 (t=1065).
"""
import argparse
import importlib.util
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).parent
spec = importlib.util.spec_from_file_location('lt', HERE / 'lich-trangthai.py')
lt = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lt)

DAY = '2026-12-13'
DAY2 = '2026-12-15'  # thứ Ba như mockup; ngày chưa qua nên chạm khoảng trống mở bảng gộp (có việc chờ)
LONG = 'Học 20 từ vựng chủ đề văn phòng và ôn ngữ pháp'
STATES = [
    'them-giua', 'them-giua-go', 'them-giua-co-viec', 'them-giua-nhan', 'them-giua-dai', 'them-giua-nhan-moi', 'them-giua-dai-gio',
    'nhan-moi', 'nhan-moi-go', 'nhan-moi-trung', 'nhan-moi-dai', 'quan-ly-nhan', 'form-viec-nhan-moi',
    'ghi-nhanh-p2', 'ghi-nhanh-p2-mo', 'ghi-nhanh-p2-go', 'ghi-nhanh-p2-dai', 'ghi-nhanh-p2-nhieu',
]
CLIP = """() => { const o=[],W=innerWidth; for (const el of document.querySelectorAll('.u-sheet *, .m-sheet-surface *, .hv-cap *, .hv-tips *, .hv-prev *')) {
  if (![...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())) continue; const r=el.getBoundingClientRect(), s=getComputedStyle(el);
  if(!r.width||s.visibility==='hidden'||s.display==='none') continue; const t=el.textContent.trim().slice(0,30);
  if (r.right>W+1||r.left<-1) o.push('ngoài màn: '+t);
  else if (s.textOverflow==='ellipsis' && el.scrollWidth>el.clientWidth+1) o.push('rút gọn (...): '+t);
  else if (el.scrollWidth>el.clientWidth+2 && s.overflowX==='hidden') o.push('cắt: '+t); } return o }"""


def tasks_for(state):
    base = [t for t in lt.build('binh-thuong') if t['id'].startswith('lt')]
    if state == 'them-giua-co-viec':
        base += [
            {'id': 'w1', 'title': 'Sửa lỗi đăng nhập trên app', 'labelId': 'viec', 'duration': 30, 'status': 'inbox', 'createdAt': DAY},
            {'id': 'w2', 'title': 'Gửi email cho thầy hướng dẫn về đề cương', 'labelId': 'hoc', 'duration': 15, 'status': 'inbox', 'createdAt': DAY},
            {'id': 'w3', 'title': 'Chuẩn bị slide', 'labelId': 'hoc', 'duration': 30, 'status': 'inbox', 'createdAt': DAY},
        ]
    if state.startswith('ghi-nhanh') or state in ('quan-ly-nhan', 'form-viec-nhan-moi') or state.startswith('nhan-moi'):
        base = [t for t in base if t['date'] == DAY][:0]
        base += [
            {'id': 'i1', 'title': 'Sửa lỗi đăng nhập trên app', 'labelId': 'viec', 'duration': 60, 'status': 'inbox', 'createdAt': DAY, 'urgent': True},
            {'id': 'i2', 'title': LONG, 'labelId': 'hoc', 'duration': 30, 'status': 'inbox', 'createdAt': DAY},
            {'id': 'i3', 'title': 'Mua quà sinh nhật Mai', 'labelId': 'canhan', 'duration': 30, 'status': 'inbox', 'createdAt': DAY},
        ]
    return base


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', default='5313')
    ap.add_argument('--out', default='scripts/ui-check/out/s2e')
    ap.add_argument('--sizes', default='1440x900,390x844,320x640')
    ap.add_argument('--states', default=','.join(STATES))
    ap.add_argument('--scene', default='sunset')
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{a.port}'
    errors, n = [], 0
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge')
        for sz in a.sizes.split(','):
            w, h = map(int, sz.split('x'))
            ctx = b.new_context(viewport={'width': w, 'height': h})
            ctx.add_init_script("try{localStorage.setItem('nhip-welcomed','1');localStorage.setItem('nhip-agent-consent','1');localStorage.setItem('nhip-nudge-off','x');localStorage.setItem('nhip-start','off')}catch(e){}")
            pg = ctx.new_page()
            tag = {'t': ''}
            pg.on('console', lambda m: errors.append(f"{tag['t']} console: {m.text[:200]}") if m.type == 'error' and 'favicon' not in m.text and not re.search(r'fonts\.(googleapis|gstatic)', m.text) else None)
            pg.on('pageerror', lambda e: errors.append(f"{tag['t']} pageerror: {str(e)[:200]}"))
            for st in [s for s in a.states.split(',') if s]:
                tag['t'] = f'{st} {w}'
                try:
                    lich = st.startswith('them-giua') or st == 'form-viec-nhan-moi'
                    path = 'lich' if lich else 'hop-viec'
                    q = f'd={DAY}&t=1065&canh={a.scene}' + (f'&v=d&date={DAY2}' if lich else '')
                    pg.goto(f'{base}/{path}?d={DAY}&t=1065&reset=1&canh={a.scene}', wait_until='load', timeout=40000)
                    pg.wait_for_selector('.pg-lich, .hv h1', timeout=30000)
                    pg.wait_for_timeout(300)
                    tasks = tasks_for(st)
                    series = lt.series('binh-thuong') if lich else []
                    pg.evaluate("""([tasks, ts]) => { const k = Object.keys(localStorage).find(x => x.startsWith('nhip-v2')); const j = JSON.parse(localStorage.getItem(k)); localStorage.removeItem('nhip-hop-xem'); localStorage.removeItem('nhip-hop-xem-mobile'); j.state.data.tasks = tasks; j.state.data.taskSeries = ts; localStorage.setItem(k, JSON.stringify(j)); }""", [tasks, series])
                    pg.goto(f'{base}/{path}?{q}', wait_until='load', timeout=40000)
                    pg.wait_for_selector('.pg-lich .calGrid' if lich else '.hv h1', timeout=30000)
                    pg.wait_for_timeout(1000)
                    if lich:
                        # chạm khoảng trống 08:30 hôm nay
                        pt = pg.evaluate("""(d) => { const c = document.querySelector('.col[data-day="'+d+'"]'); const a=+c.dataset.from, k=+c.dataset.ppm;
                          let sc = c.parentElement; while (sc && !(sc.scrollHeight > sc.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
                          const y0 = c.getBoundingClientRect().top + (510 - a) * k; if (sc) sc.scrollTop += y0 - 330;
                          const r = c.getBoundingClientRect(); return [r.left + r.width/2, r.top + (510 - a)*k + 3]; }""", DAY2)
                        pg.mouse.click(pt[0], pt[1])
                        dlg = pg.get_by_role('dialog', name='Thêm việc')
                        dlg.wait_for(timeout=5000)
                        box = dlg.get_by_label('Tên việc')
                        if st == 'them-giua-go':
                            box.fill('Ôn từ vựng 45 phút #học')
                        elif st == 'them-giua-dai':
                            box.fill(LONG + ' 45 phút #học')
                        elif st == 'them-giua-dai-gio':
                            box.fill(LONG + ' 45 phút #học thứ sáu')
                        elif st == 'them-giua-nhan':
                            dlg.get_by_role('button', name=re.compile('^Nhãn')).click()
                        elif st == 'them-giua-nhan-moi':
                            dlg.get_by_role('button', name=re.compile('^Nhãn')).click()
                            dlg.get_by_role('button', name='Nhãn mới').click()
                            pg.get_by_role('dialog', name='Nhãn mới').get_by_label('Tên nhãn').fill('Đọc sách')
                        elif st == 'form-viec-nhan-moi':
                            dlg.get_by_role('button', name=re.compile('^Chi tiết')).click()
                            fd = pg.get_by_role('dialog', name='Việc mới')
                            fd.wait_for()
                            fd.get_by_role('button', name=re.compile('Nhãn mới')).click()
                            pg.get_by_role('dialog', name='Nhãn mới').get_by_label('Tên nhãn').fill('Đọc sách')
                    elif st.startswith('nhan-moi') or st == 'quan-ly-nhan':
                        if w > 900:
                            pg.get_by_role('button', name='Quản lý nhãn').first.click()
                        else:
                            pg.get_by_label('Thêm thao tác cho Hộp việc').click()
                            pg.get_by_role('menuitem', name='Quản lý nhãn').click()
                        pg.get_by_role('dialog', name='Quản lý nhãn').wait_for()
                        if st != 'quan-ly-nhan':
                            pg.get_by_role('button', name='Nhãn mới').click()
                            nm = pg.get_by_role('dialog', name='Nhãn mới')
                            nm.wait_for()
                            if st == 'nhan-moi-go':
                                nm.get_by_label('Tên nhãn').fill('Đọc sách')
                                nm.get_by_role('radio').nth(2).click()
                            elif st == 'nhan-moi-trung':
                                nm.get_by_label('Tên nhãn').fill('Học tập')
                            elif st == 'nhan-moi-dai':
                                nm.get_by_label('Tên nhãn').fill('Học từ vựng chủ đề văn phòng')
                    elif st.startswith('ghi-nhanh'):
                        ta = pg.get_by_role('textbox', name='Ghi nhanh việc')
                        if st == 'ghi-nhanh-p2-mo':
                            pg.get_by_role('button', name='Cách gõ nhanh').click()
                        elif st == 'ghi-nhanh-p2-go':
                            ta.fill('Ôn từ vựng 30 phút #học thứ sáu')
                        elif st == 'ghi-nhanh-p2-dai':
                            ta.fill(LONG + ' và ôn ngữ pháp 30 phút #học thứ sáu')
                        elif st == 'ghi-nhanh-p2-nhieu':
                            ta.fill('Gửi email cho thầy 15 phút\nĐặt lịch khám răng mai\nMua sữa #canhan')
                    pg.wait_for_timeout(500)
                    for c in pg.evaluate(CLIP):
                        errors.append(f'CLIP {tag["t"]}: {c}')
                    pg.screenshot(path=str(out / f'{st}-{w}.png'))
                    n += 1
                except Exception as e:  # noqa: BLE001
                    errors.append(f'{tag["t"]} lỗi: {str(e)[:200]}')
            ctx.close()
        b.close()
    print(f's2e: {n} ảnh -> {out}\nerrors: {len(errors)}')
    for e in dict.fromkeys(errors):
        print('  ', e)
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
