"""Đo Lịch: khung đầu tiên trên mobile 390 (CPU chậm 4 lần) và số khung/giây lúc kéo khối với 50 việc.

Chạy với bản build (npx vite build --outDir <thư mục>; npx vite preview --outDir <thư mục> --port 4304):
  python scripts/ui-check/lich-do.py --base http://127.0.0.1:4304 --label truoc
"""
import argparse
import json
import datetime
from playwright.sync_api import sync_playwright

TODAY = datetime.date.today().isoformat()


def seed_js():
    tasks = []
    for i in range(50):
        tasks.append({'id': f'p{i}', 'title': f'Việc thử {i + 1}', 'labelId': 'viec', 'duration': 18, 'status': 'scheduled', 'date': TODAY, 'start': 390 + i * 18, 'createdAt': TODAY})
    return json.dumps(tasks)


SEED = """(tasks) => { const k = Object.keys(localStorage).find(x => x.startsWith('nhip-v2')); const j = JSON.parse(localStorage.getItem(k)); j.state.data.tasks = tasks; localStorage.setItem(k, JSON.stringify(j)); }"""
FPS = """(ms) => new Promise(r => { const t = []; const s = performance.now(); const f = (ts) => { t.push(ts); if (ts - s < ms) requestAnimationFrame(f); else { const d = t.slice(1).map((x, i) => x - t[i]).sort((a, b) => a - b); r({ fps: +(t.length / (ms / 1000)).toFixed(1), p95: +(d[Math.floor(d.length * .95)] || 0).toFixed(0) }); } }; requestAnimationFrame(f); })"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', default='', help='bản build để đo khung đầu; bỏ trống thì chỉ đo kéo')
    ap.add_argument('--label', default='truoc')
    ap.add_argument('--dev', default='http://127.0.0.1:5304', help='máy chủ dev cho phần kéo (cần ?reset=1 để có dữ liệu)')
    a = ap.parse_args()
    out = {}
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge')
        init = "try{localStorage.setItem('nhip-welcomed','1');localStorage.setItem('nhip-agent-consent','1');localStorage.setItem('nhip-nudge-off','x');localStorage.setItem('nhip-start','off')}catch(e){}"
        # khung đầu tiên, mobile 390, CPU x4, dữ liệu mẫu
        runs = []
        for _ in range(5 if a.base else 0):
            ctx = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
            ctx.add_init_script(init)
            pg = ctx.new_page()
            cdp = ctx.new_cdp_session(pg)
            cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
            pg.goto(a.base + '/lich', wait_until='commit')
            pg.wait_for_function("document.querySelector('[data-ev-id], .ev, .mCell, .m-cal-ev') !== null", timeout=60000, polling='raf')
            t = pg.evaluate("performance.now()")
            runs.append(round(t))
            ctx.close()
        runs.sort()
        out['firstFrame390_cpu4_ms_median'] = runs[len(runs) // 2] if runs else None
        out['firstFrame390_runs'] = runs
        # kéo 50 việc, desktop 1440
        for rate in (1, 4):
            ctx = b.new_context(viewport={'width': 1440, 'height': 900})
            ctx.add_init_script(init)
            pg = ctx.new_page()
            pg.goto(a.dev + '/lich?v=d&reset=1', wait_until='load'); pg.wait_for_timeout(2500)
            pg.evaluate(SEED, json.loads(seed_js()))
            pg.goto(a.dev + '/lich?v=d', wait_until='load'); pg.wait_for_timeout(2500)
            cdp = ctx.new_cdp_session(pg)
            cdp.send('Emulation.setCPUThrottlingRate', {'rate': rate})
            el = pg.locator('.ev[data-id="p20"], [data-id="p20"]').first
            el.scroll_into_view_if_needed()
            bb = el.bounding_box()
            if not bb:
                out[f'dragFps_cpu{rate}'] = 'không thấy khối'
                ctx.close(); continue
            x, y = bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2
            start = lambda: pg.evaluate("(()=>{const k=Object.keys(localStorage).find(x=>x.startsWith('nhip-v2'));return JSON.parse(localStorage.getItem(k)).state.data.tasks.find(t=>t.id==='p20').start})()")
            s0 = start()
            pg.mouse.move(x, y); pg.mouse.down()
            pg.mouse.move(x, y + 4, steps=2)
            fut = pg.evaluate_handle(f"({FPS})(2000)")
            for i in range(80):  # giữ và kéo xuống 200px trong khoảng 2 giây
                pg.mouse.move(x, y + 4 + i * 2.5, steps=1)
                pg.wait_for_timeout(22)
            r = fut.json_value()
            pg.mouse.up(); pg.wait_for_timeout(600)
            # việc lặp/trùng giờ có thể hiện bảng hỏi; chốt bảng nếu có
            r['startTruoc'] = s0
            r['startSau'] = start()
            r['khoiDaDoi'] = r['startSau'] != s0
            # bản mới hỏi "Trùng giờ" thay vì dời thẳng khi thả lên việc khác (50 việc xếp sát nhau)
            r['bangTrungGio'] = pg.get_by_role('dialog', name='Trùng giờ').count() > 0
            out[f'dragFps_cpu{rate}'] = r
            ctx.close()
        b.close()
    print(a.label, json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
