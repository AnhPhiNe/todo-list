"""Đo vùng chạm thật (elementFromPoint, tính cả phần tử giả) của các nút trên Hôm nay/khung. Dev: cổng 5307."""
import sys, re
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(Path(__file__).parent))
from s1b import open_state, BASE

SELS = ['.rail-fold', '.rail-create-trigger', '.hn-title-b', '.hn .u-btn--primary', '.hn-habit-h', '.hn-buds', '.hn-done']
PROBE = """(sel) => {
  const el = document.querySelector(sel); if (!el) return null;
  const r = el.getBoundingClientRect(); const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
  const hit = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && (t === el || el.contains(t)); };
  let up = 0, down = 0, left = 0, right = 0;
  while (up < 40 && hit(cx, r.top - up - 1)) up++;
  while (down < 40 && hit(cx, r.bottom + down)) down++;
  while (left < 40 && hit(r.left - left - 1, cy)) left++;
  while (right < 40 && hit(r.right + right, cy)) right++;
  return [Math.round(r.width + left + right), Math.round(r.height + up + down)];
}"""
with sync_playwright() as p:
    b = p.chromium.launch(channel='msedge')
    for (w, h) in [(1440, 900), (390, 844), (320, 640)]:
        ctx = b.new_context(viewport={'width': w, 'height': h})
        ctx.add_init_script("localStorage.setItem('nhip-welcomed','1');localStorage.setItem('nhip-agent-consent','1');localStorage.setItem('nhip-nudge-off','x');localStorage.setItem('nhip-start','off')")
        pg = ctx.new_page()
        open_state(pg, 'usual', w)
        out = {s: pg.evaluate(PROBE, s) for s in SELS}
        print(w, out)
        ctx.close()
    b.close()
