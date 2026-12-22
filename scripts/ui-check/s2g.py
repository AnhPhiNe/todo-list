"""Chụp bảng "Thêm việc" dùng chung trên điện thoại (và máy tính để chắc không đổi) theo các trạng thái của mockup them-mobile.

Cần máy chủ dev:  npx vite --port 5316 --strictPort
Chạy:  python scripts/ui-check/s2g.py --port 5316 --out scripts/ui-check/out/s2g [--sizes 390x844,320x640,1440x900] [--states trang-hv,mo,...]
Tên ảnh: <trạng-thái>-<rộng>.png. Cố định ngày 2026-12-15 (thứ Ba), giờ 11:47 (t=707); Lịch dùng 08:00 để khung 08:30 còn ở phía trước.
Chạy không có bàn phím thật nên đặt tay --kb (290px, 262px khi màn thấp) để bảng nằm trên bàn phím như mockup.
"""
import argparse
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

DAY = '2026-12-15'
LONG = 'Học 20 từ vựng chủ đề văn phòng và ôn lại ngữ pháp bài 5'
LONGLAB = 'Đồ án tốt nghiệp khoa học máy tính'
STATES = ['trang-hv', 'mo', 'go', 'chip-tg', 'chip-nhan', 'chip-ngay', 'dai', 'nhieu', 'da-them', 'da-them-dai', 'nhan-dai', 'tu-lich', 'tu-lich-go', 'may-tinh-hv', 'may-tinh-lich']
CLIP = """() => { const o=[],W=innerWidth; for (const el of document.querySelectorAll('.m-add *, .hv-addrow, .hv-addrow *')) {
  if (![...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())) continue; const r=el.getBoundingClientRect(), s=getComputedStyle(el);
  if(!r.width||s.visibility==='hidden'||s.display==='none') continue; const t=el.textContent.trim().slice(0,30);
  if (r.right>W+1||r.left<-1) { if (!el.closest('.tmChips,.tmOpts')) o.push('ngoài màn: '+t); }
  else if (s.textOverflow==='ellipsis' && el.scrollWidth>el.clientWidth+1) o.push('rút gọn (...): '+t); } return o }"""
TOUCH = """() => { const o=[]; for (const el of document.querySelectorAll('.m-add button, .m-add .tmPickDate, .hv-addrow')) { const r=el.getBoundingClientRect(); if (r.width && (r.height<43.5||r.width<43.5)) o.push('nhỏ: '+(el.textContent||el.getAttribute('aria-label')).trim().slice(0,20)+' '+Math.round(r.width)+'x'+Math.round(r.height)); } return o }"""


def inbox():
    return [
        {'id': 'i1', 'title': 'Sửa lỗi đăng nhập trên app', 'labelId': 'viec', 'duration': 60, 'status': 'inbox', 'createdAt': DAY, 'urgent': True},
        {'id': 'i2', 'title': LONG, 'labelId': 'hoc', 'duration': 30, 'status': 'inbox', 'createdAt': DAY},
        {'id': 'i3', 'title': 'Mua quà sinh nhật Mai', 'labelId': 'canhan', 'duration': 30, 'status': 'inbox', 'createdAt': DAY},
        {'id': 'i4', 'title': 'Gửi email cho thầy hướng dẫn', 'labelId': 'hoc', 'duration': 15, 'status': 'inbox', 'createdAt': DAY},
    ]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', default='5316')
    ap.add_argument('--out', default='scripts/ui-check/out/s2g')
    ap.add_argument('--sizes', default='390x844,320x640,1440x900')
    ap.add_argument('--states', default=','.join(STATES))
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    base = f'http://localhost:{a.port}'
    errors, n = [], 0
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge')
        for sz in a.sizes.split(','):
            w, h = map(int, sz.split('x'))
            desk = w > 900
            ctx = b.new_context(viewport={'width': w, 'height': h})
            ctx.add_init_script("try{localStorage.setItem('nhip-welcomed','1');localStorage.setItem('nhip-agent-consent','1');localStorage.setItem('nhip-nudge-off','x');localStorage.setItem('nhip-start','off')}catch(e){}")
            pg = ctx.new_page()
            tag = {'t': ''}
            pg.on('console', lambda m: errors.append(f"{tag['t']} console: {m.text[:200]}") if m.type == 'error' and 'favicon' not in m.text and not re.search(r'fonts\.(googleapis|gstatic)', m.text) else None)
            pg.on('pageerror', lambda e: errors.append(f"{tag['t']} pageerror: {str(e)[:200]}"))
            for st in [s for s in a.states.split(',') if s]:
                if desk != st.startswith('may-tinh'):
                    continue
                tag['t'] = f'{st} {w}'
                try:
                    lich = st.startswith('tu-lich') or st == 'may-tinh-lich'
                    path = 'lich' if lich else 'hop-viec'
                    t = 480 if lich else 707
                    pg.goto(f'{base}/{path}?d={DAY}&t={t}&reset=1&canh=sunset', wait_until='load', timeout=40000)
                    pg.wait_for_selector('.pg-lich, .hv h1', timeout=30000)
                    pg.wait_for_timeout(300)
                    pg.evaluate("""([tasks, lab]) => { const k = Object.keys(localStorage).find(x => x.startsWith('nhip-v2')); const j = JSON.parse(localStorage.getItem(k)); localStorage.removeItem('nhip-hop-xem'); localStorage.removeItem('nhip-hop-xem-mobile'); j.state.data.tasks = tasks; if (!j.state.data.labels.some(l => l.id === 'dai')) j.state.data.labels.push({id:'dai', name: lab, color:'#b79cf2'}); localStorage.setItem(k, JSON.stringify(j)); }""", [inbox(), LONGLAB])
                    pg.goto(f'{base}/{path}?d={DAY}&t={t}&canh=sunset' + ('&v=d' if lich else ''), wait_until='load', timeout=40000)
                    pg.wait_for_selector('.pg-lich .calGrid' if lich else '.hv h1', timeout=30000)
                    pg.wait_for_timeout(900)
                    if st in ('trang-hv', 'may-tinh-hv', 'may-tinh-lich'):
                        if st == 'may-tinh-lich':
                            pg.keyboard.press('n')
                            pg.get_by_role('dialog', name='Thêm việc').wait_for(timeout=5000)
                    elif lich:
                        pt = pg.evaluate("""(d) => { const c = document.querySelector('.col[data-day="'+d+'"]'); const a=+c.dataset.from, k=+c.dataset.ppm;
                          let sc = c.parentElement; while (sc && !(sc.scrollHeight > sc.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
                          const y0 = c.getBoundingClientRect().top + (510 - a) * k; if (sc) sc.scrollTop += y0 - 330;
                          const r = c.getBoundingClientRect(); return [r.left + r.width/2, r.top + (510 - a)*k + 3]; }""", DAY)
                        pg.mouse.click(pt[0], pt[1])
                        pg.get_by_role('dialog', name='Thêm việc').wait_for(timeout=5000)
                        if st == 'tu-lich-go':
                            pg.get_by_label('Tên việc').fill('Ôn từ vựng 45 phút #học')
                    else:
                        pg.get_by_role('button', name='Thêm việc', exact=True).first.click()
                        dlg = pg.get_by_role('dialog', name='Thêm việc')
                        dlg.wait_for(timeout=5000)
                        box = dlg.get_by_label('Tên việc')
                        if st == 'go':
                            box.fill('Ôn từ vựng 45 phút #học mai')
                        elif st == 'chip-tg':
                            box.fill('Ôn từ vựng')
                            dlg.get_by_role('button', name=re.compile('^Thời lượng')).click()
                        elif st == 'chip-nhan':
                            box.fill('Ôn từ vựng')
                            dlg.get_by_role('button', name=re.compile('^Nhãn')).click()
                        elif st == 'chip-ngay':
                            box.fill('Ôn từ vựng')
                            dlg.get_by_role('button', name=re.compile('^Ngày')).click()
                        elif st == 'dai':
                            box.fill(LONG + ' 45 phút #học')
                        elif st == 'nhieu':
                            box.fill('Ôn từ vựng 30 phút #học\nNộp báo cáo tuần gấp\nMua quà sinh nhật Mai\nGọi điện cho mẹ tối nay')
                        elif st == 'da-them':
                            box.fill('Ôn từ vựng')
                            box.press('Enter')
                        elif st == 'da-them-dai':
                            box.fill(LONG + ' và nộp bản tóm tắt cho thầy hướng dẫn')
                            box.press('Enter')
                        elif st == 'nhan-dai':
                            box.fill('Học 20 từ vựng chủ đề văn phòng')
                            dlg.get_by_role('button', name=re.compile('^Nhãn')).click()
                            dlg.get_by_role('button', name=LONGLAB).click()
                            dlg.get_by_role('button', name=re.compile('^Nhãn')).click()
                    if not desk and st != 'trang-hv':
                        pg.evaluate(f"() => document.documentElement.style.setProperty('--kb', '{262 if h < 700 else 290}px')")
                    pg.wait_for_timeout(500)
                    for c in pg.evaluate(CLIP):
                        errors.append(f'CLIP {tag["t"]}: {c}')
                    if not desk:
                        for c in pg.evaluate(TOUCH):
                            errors.append(f'TOUCH {tag["t"]}: {c}')
                    pg.screenshot(path=str(out / f'{st}-{w}.png'))
                    n += 1
                except Exception as e:  # noqa: BLE001
                    errors.append(f'{tag["t"]} lỗi: {str(e)[:200]}')
            ctx.close()
        b.close()
    print(f's2g: {n} ảnh -> {out}\nerrors: {len(errors)}')
    for e in dict.fromkeys(errors):
        print('  ', e)
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
