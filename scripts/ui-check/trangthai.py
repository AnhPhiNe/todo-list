"""Chụp từng trạng thái của Hôm nay và từng bước của /chao (cần máy chủ dev: npx vite --port 5302 --strictPort).

Chạy:  python scripts/ui-check/trangthai.py --port 5302 --out scripts/ui-check/out [--sizes 1440x900,390x844] [--states usual,qua-tai] [--all-scenes usual]
Tên ảnh: hom-nay-<trạng thái>-<rộng>-<cảnh>.png và chao-<bước>-<rộng>-<cảnh>.png (khớp scripts/ui-check/anh-xa.json).

Dữ liệu từng trạng thái được ghi thẳng vào localStorage sau một lần tải ?reset=1, rồi tải lại không có reset
(cố định ngày 2026-12-13 và giờ ?t= theo phút). Dữ liệu dựng lại theo mockup khung.html.
"""
import argparse
import json
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

DAY = '2026-12-13'
SCENES = ['dawn', 'day', 'sunset', 'rain', 'night']
# trạng thái -> (phút trong ngày, ghi chú)
MOMENTS = {'usual': 1065, 'clash': 1065, 'soon': 610, 'busy': 675, 'late': 900, 'trong': 370, 'done': 1305, 'qua-tai': 450, 'khuya': 1365, 'viec-dau': 1065, 'phien': 1065}
INITIAL = [['Gửi báo cáo tuần', 540, 40, True], ['Họp nhóm dự án', 840, 50, True], ['Luyện nghe đề 4', 1050, 45, False], ['Đi bộ ven hồ', 1110, 30, False], ['Đọc 10 trang sách', 1200, 20, False], ['Chuẩn bị cho thứ Hai', 1260, 15, False], ['Gọi lại cho Minh', None, 15, False]]
PLAN = [['Ôn từ vựng TOEIC', 480, 60], ['Đọc tài liệu đồ án', 545, 90], ['Họp nhóm đồ án', 640, 60], ['Viết báo cáo tuần', 705, 75], ['Luyện nghe đề 5', 790, 60], ['Sửa slide thuyết trình', 855, 90], ['Gọi cho khách', 950, 30], ['Bài tập Kinh tế vĩ mô', 985, 90], ['Đi bộ ven hồ', 1080, 30], ['Ôn ngữ pháp', 1115, 60], ['Chuẩn bị cho thứ Hai', 1180, 45]]
HABITS = ['Thiền', 'Uống nước', 'Đọc sách', 'Đi bộ']


# chữ bị cắt: phần tử có chữ vượt mép màn, hoặc bị cắt do overflow/ellipsis của chính nó
CLIP_JS = """() => {
  const out = [], W = innerWidth;
  for (const el of document.querySelectorAll('.hn *')) {
    if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    if (!r.width || s.visibility === 'hidden' || s.display === 'none') continue;
    const t = el.textContent.trim().slice(0, 30);
    if (r.right > W + 1 || r.left < -1) out.push('ngoài màn: ' + t);
    else if (s.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) out.push('rút gọn (...): ' + t);
  }
  return out;
}"""


def task(i, name, start, dur, done):
    t = {'id': f'ts{i}', 'title': name, 'labelId': 'viec', 'duration': dur, 'status': 'done' if done else ('scheduled' if start is not None else 'inbox'), 'createdAt': DAY}
    if start is not None:
        t['date'] = DAY
        t['start'] = start
    if done:
        t['doneAt'] = DAY
    return t


def build(state):
    rows = [list(r) for r in INITIAL]
    on = [True, True, False, False]
    if state == 'soon':
        rows[1][1], rows[1][3] = 630, False
        on[1] = False
    elif state == 'late':
        rows[1][1], rows[1][3], rows[2][1] = 780, False, 850
    elif state == 'trong':
        rows, on = [], [False] * 4
    elif state == 'done':
        for r in rows:
            r[3] = True
        on = [True] * 4
    elif state == 'qua-tai':
        rows, on = [[n, s, d, False] for n, s, d in PLAN], [False] * 4
    elif state == 'khuya':
        for i, r in enumerate(rows):
            r[3] = i < 4
        on = [True, True, True, False]
    elif state == 'busy':
        names = ['Gửi bản báo giá', 'Sửa bài thuyết trình', 'Kiểm tra thư', 'Đọc lại ghi chú', 'Ôn từ vựng', 'Nhắn cho nhóm', 'Đặt lịch họp', 'Lập kế hoạch tuần']
        rows = [[f'{names[i % 8]} · {i + 1}', 390 + i * 18, 18, i < 15] for i in range(50)]
    elif state == 'clash':
        rows.append(['Họp với nhóm thiết kế', 1060, 35, False])
    elif state == 'viec-dau':
        rows, on = [['Gọi lại cho Minh', None, 15, False]], [False] * 4
    tasks = [task(i, *r) for i, r in enumerate(rows)]
    habits = [{'id': f'hb{i}', 'name': n, 'labelId': 'hoc', 'perWeek': 5, 'log': {DAY: True} if on[i] else {}} for i, n in enumerate(HABITS)]
    if state == 'viec-dau':
        habits = []
    return tasks, habits


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', default='5302')
    ap.add_argument('--out', default='scripts/ui-check/out')
    ap.add_argument('--sizes', default='1440x900,1024x768,390x844,320x640')
    ap.add_argument('--states', default=','.join(MOMENTS))
    ap.add_argument('--all-scenes', default='usual')
    ap.add_argument('--no-chao', action='store_true')
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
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
            for st in states:
                for sc in (SCENES if st in allsc and w in (1440, 1024, 390, 320) else ['sunset']):
                    cur['tag'] = f'{st} {w} {sc}'
                    try:
                        t = MOMENTS[st]
                        pg.goto(f'{base}/hom-nay?d={DAY}&t={t}&reset=1&canh={sc}', wait_until='load', timeout=40000)
                        pg.wait_for_selector('.hn h1', timeout=30000)
                        pg.wait_for_timeout(500)
                        tasks, habits = build(st)
                        pg.evaluate(
                            """([tasks, habits]) => { const k = Object.keys(localStorage).find(x => x.startsWith('nhip-v2')); const j = JSON.parse(localStorage.getItem(k)); const d = j.state.data; d.tasks = tasks; d.habits = habits; localStorage.setItem(k, JSON.stringify(j)); }""",
                            [tasks, habits],
                        )
                        pg.goto(f'{base}/hom-nay?d={DAY}&t={t}&canh={sc}', wait_until='load', timeout=40000)
                        pg.wait_for_selector('.hn h1', timeout=30000)
                        pg.wait_for_timeout(1200)
                        if st == 'phien':
                            pg.get_by_role('button', name=re.compile('Tập trung|Làm ngay')).first.click()
                            pg.wait_for_timeout(1200)
                            pg.get_by_role('button', name=re.compile('Bắt đầu phiên')).first.click()
                            pg.wait_for_timeout(600)
                            pg.goto(f'{base}/hom-nay?d={DAY}&t={t}&canh={sc}', wait_until='load', timeout=40000)
                            pg.wait_for_selector('.hn h1', timeout=30000)
                            pg.wait_for_timeout(1200)
                        for c in pg.evaluate(CLIP_JS):
                            (errors if c.startswith('ngoài màn') else info).append(f'CLIP {st} {w} {sc}: {c}')
                        pg.screenshot(path=str(out / f'hom-nay-{st}-{w}-{sc}.png'))
                        n += 1
                    except Exception as e:  # noqa: BLE001
                        errors.append(f'{cur["tag"]} lỗi: {str(e)[:160]}')
            if not a.no_chao:
                for sc in (SCENES if w in (1440, 390) else ['sunset']):
                    cur['tag'] = f'chao {w} {sc}'
                    try:
                        pg.goto(f'{base}/chao?d={DAY}&t=1065&reset=1&canh={sc}', wait_until='load', timeout=40000)
                        pg.wait_for_selector('.chaoCard', timeout=30000)
                        pg.wait_for_timeout(1000)
                        pg.screenshot(path=str(out / f'chao-b1-{w}-{sc}.png'))
                        pg.get_by_label('Mình gọi bạn là gì?').fill('An')
                        pg.get_by_role('button', name='Tiếp', exact=True).click()
                        pg.wait_for_timeout(900)
                        pg.screenshot(path=str(out / f'chao-b2-{w}-{sc}.png'))
                        pg.get_by_role('button', name=re.compile('Trang trắng')).click()
                        pg.wait_for_timeout(900)
                        pg.screenshot(path=str(out / f'chao-b3-{w}-{sc}.png'))
                        pg.get_by_label('Hôm nay bạn muốn làm gì?').fill('Viết email cho cô')
                        pg.get_by_role('button', name='Thả', exact=True).click()
                        pg.wait_for_timeout(1300)
                        pg.screenshot(path=str(out / f'chao-thadang-{w}-{sc}.png'))
                        # khung đã thả xong (bản dev ?buoc=tha), như chao-moi.html?buoc=tha
                        pg.goto(f'{base}/chao?d={DAY}&t=1065&canh={sc}&buoc=tha', wait_until='load', timeout=40000)
                        pg.wait_for_selector('.chao.tha.fin', timeout=30000)
                        pg.wait_for_timeout(1200)
                        pg.screenshot(path=str(out / f'chao-tha-{w}-{sc}.png'))
                        n += 5
                    except Exception as e:  # noqa: BLE001
                        errors.append(f'{cur["tag"]} lỗi: {str(e)[:160]}')
            ctx.close()
        b.close()
    print(f'trangthai: {n} ảnh -> {out}')
    print('rút gọn có chủ ý (...):', len(info))
    print('errors:', len(errors))
    for e in dict.fromkeys(errors):
        print('  ', e)
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
