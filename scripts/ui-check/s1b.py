"""Chụp Hôm nay của app cho đợt S1b (dev: npx vite --port 5307 --strictPort).
Chạy:  PYTHONIOENCODING=utf-8 python scripts/ui-check/s1b.py <kịch bản> [rộng x cao ...]
Kịch bản: base | habit | account | nhap | all
Ảnh -> scripts/ui-check/out/s1b/app-<kịch bản>-<rộng>.png; in ra số đo vùng chạm.
"""
import json, re, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(Path(__file__).parent))
from trangthai import build, MOMENTS, DAY

OUT = Path('scripts/ui-check/out/s1b'); OUT.mkdir(parents=True, exist_ok=True)
BASE = 'http://localhost:5307'
TOUCH_JS = """() => [...document.querySelectorAll('.hn button, .hn a, .rail button, .rail a, .m-head button')].filter(e=>{const r=e.getBoundingClientRect();const s=getComputedStyle(e);return r.width&&s.visibility!=='hidden'&&getComputedStyle(e).display!=='none'}).map(e=>{const r=e.getBoundingClientRect();return [ (e.className||e.tagName).toString().slice(0,28), (e.getAttribute('aria-label')||e.textContent||'').trim().slice(0,22), Math.round(r.width), Math.round(r.height)]}).filter(x=>x[2]<44||x[3]<44)"""

def open_state(pg, st, w, sc='sunset', extra='', init=None):
    t = MOMENTS[st]
    pg.goto(f'{BASE}/hom-nay?d={DAY}&t={t}&reset=1&canh={sc}', wait_until='load'); pg.wait_for_selector('.hn h1'); pg.wait_for_timeout(400)
    tasks, habits = build(st)
    pg.evaluate("""([tasks, habits]) => { const k = Object.keys(localStorage).find(x => x.startsWith('nhip-v2')); const j = JSON.parse(localStorage.getItem(k)); const d = j.state.data; d.tasks = tasks; d.habits = habits; localStorage.setItem(k, JSON.stringify(j)); }""", [tasks, habits])
    pg.goto(f'{BASE}/hom-nay?d={DAY}&t={t}&canh={sc}{extra}', wait_until='load'); pg.wait_for_selector('.hn h1'); pg.wait_for_timeout(1200)

def main():
    scen = sys.argv[1] if len(sys.argv) > 1 else 'base'
    sizes = [tuple(map(int, s.split('x'))) for s in sys.argv[2:]] or [(1440, 900), (390, 844), (320, 640)]
    errs = []
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge')
        for (w, h) in sizes:
            ctx = b.new_context(viewport={'width': w, 'height': h})
            flags = "localStorage.setItem('nhip-welcomed','1');localStorage.setItem('nhip-agent-consent','1');localStorage.setItem('nhip-nudge-off','x');localStorage.setItem('nhip-start','off')"
            if scen in ('nhap',): flags = flags.replace("localStorage.setItem('nhip-start','off')", "localStorage.setItem('nhip-start','on')")
            ctx.add_init_script(f"try{{{flags}}}catch(e){{}}")
            pg = ctx.new_page()
            pg.on('console', lambda m: errs.append(f'{w} console: {m.text[:200]}') if m.type == 'error' and 'favicon' not in m.text and not re.search(r'fonts\.(googleapis|gstatic)', m.text) else None)
            pg.on('pageerror', lambda e: errs.append(f'{w} pageerror: {str(e)[:200]}'))
            def snap(name):
                pg.screenshot(path=str(OUT / f'app-{name}-{w}.png'))
                ov = pg.evaluate('document.documentElement.scrollWidth > innerWidth')
                if ov: errs.append(f'{w} {name}: tràn ngang')
            if scen == 'base':
              for st in ['usual', 'khuya']:
                open_state(pg, st, w)
                snap(f'{scen}-{st}')
                print(w, st, 'dưới 44:', json.dumps(pg.evaluate(TOUCH_JS), ensure_ascii=False))
            elif scen == 'habit':
                open_state(pg, 'usual', w)
                (pg.locator('.hn-habit-h') if w < 900 else pg.locator('.hn-habit')).first.click(); pg.wait_for_timeout(600)
                snap('habit-open')
                pg.get_by_role('button', name=re.compile('Đánh dấu đã làm: Đọc sách')).click(); pg.wait_for_timeout(500)
                snap('habit-tuoi')
                print(w, 'toast:', pg.evaluate("document.querySelector('.toast, .m-toast')?.textContent"))
            elif scen == 'account':
                open_state(pg, 'khuya', w)
                if w < 900:
                    pg.get_by_label('Menu', exact=True).click()
                else:
                    pg.locator('.me-trigger').first.click()
                pg.wait_for_timeout(600); snap('account')
            elif scen == 'nhap':
                # đăng nhập thật cần Supabase: bật cờ "hộp nhập dữ liệu đang mở" bằng module dùng chung để xem dải ẩn/hiện
                open_state(pg, 'usual', w)
                pg.wait_for_selector('[data-testid=bat-dau]'); snap('nhap-1-dai-hien')
                pg.evaluate("import('/src/lib/guestImportOpen.ts').then(m => m.setGuestImportOpen(true))"); pg.wait_for_timeout(500)
                print(w, 'dải khi hộp mở:', pg.locator('[data-testid=bat-dau]').count()); snap('nhap-2-hop-mo')
                pg.evaluate("import('/src/lib/guestImportOpen.ts').then(m => m.setGuestImportOpen(false))"); pg.wait_for_timeout(500)
                print(w, 'dải khi hộp đóng:', pg.locator('[data-testid=bat-dau]').count()); snap('nhap-3-hop-dong')
            elif scen == 'late':
                open_state(pg, 'late', w)
                snap('late-hom-nay')
                pg.locator('.hn-sum').click(); pg.wait_for_timeout(600); snap('late-list')
            ctx.close()
        b.close()
    print('lỗi:', errs or 'không')

if __name__ == '__main__':
    main()
