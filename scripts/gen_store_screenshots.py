"""Chụp lại ảnh giới thiệu trong manifest (public/screenshots/) từ app đang chạy ở dev server.

Chạy: npm run dev (cổng 5173) rồi `python scripts/gen_store_screenshots.py`. Cần playwright và Pillow.
Dùng dữ liệu mẫu, giờ cố định 9:40 thứ hai để ảnh ổn định. Chạy lại mỗi khi logo hay giao diện chính đổi.
"""

from __future__ import annotations

import datetime
import io
from pathlib import Path

from PIL import Image
from playwright.sync_api import Page, sync_playwright

BASE = "http://localhost:5173"
OUT = Path(__file__).resolve().parent.parent / "public" / "screenshots"
WHEN = datetime.datetime(2026, 12, 7, 9, 40)

# Một cuộc trò chuyện mẫu: Trợ lý đề xuất lịch buổi sáng, thẻ chờ duyệt (giống lượt thật).
CHAT = """async () => {
  const A = await import('/src/store/assistant.ts');
  const S = await import('/src/store/store.ts');
  const V = await import('/src/lib/agentSnapshot.ts');
  const d = S.useStore.getState().data;
  const version = V.snapshotVersion(d.tasks, d.memories.slice(0, 30), [], d.taskSeries);
  const inbox = d.tasks.filter((t) => t.status === 'inbox').slice(0, 3);
  const a = A.useAssistant.getState();
  a.clear();
  a.push({ role: 'user', text: 'Xếp giúp mình mấy việc trong Hộp việc vào sáng nay nhé', steps: [] });
  let start = 600;
  const ops = inbox.map((t, i) => {
    const op = { id: 'o' + i, type: 'schedule', args: { task_id: t.id, date: '2026-12-07', start, duration: t.duration, title: t.title }, preview: t.title, risk: 'low' };
    start += t.duration + 15;
    return op;
  });
  a.push({
    role: 'assistant',
    text: 'Sáng nay còn trống từ 10:00, mình xếp ' + ops.length + ' việc liền nhau, chừa 15 phút nghỉ giữa mỗi việc. Bạn bỏ tích chỗ nào chưa ưng nhé.',
    steps: [{ tool: 'get_tasks', done: true, ok: true }, { tool: 'find_free_slots', done: true, ok: true }, ...ops.map(() => ({ tool: 'propose_schedule', done: true, ok: true }))],
    meta: { tokens: 9000, ms: 5200 },
    proposal: { threadId: 't1', version, state: 'pending', ops },
  });
}"""


def start(page: Page) -> None:
    page.clock.install(time=WHEN)
    page.goto(f"{BASE}/hom-nay")
    page.wait_for_timeout(1500)
    page.get_by_text("Xem thử với dữ liệu mẫu").click()
    page.get_by_role("button", name="Bắt đầu").click()
    page.wait_for_timeout(1500)


def save(page: Page, name: str) -> None:
    Image.open(io.BytesIO(page.screenshot())).convert("RGB").save(OUT / name, "WEBP", quality=82, method=6)
    print("ghi", name)


def main() -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        # 390x844 @3 = 1170x2532, khớp "sizes" trong manifest
        mobile = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=3, is_mobile=True, has_touch=True)
        page = mobile.new_page()
        start(page)
        page.wait_for_timeout(2500)
        save(page, "hom-nay-mobile.webp")
        page.goto(f"{BASE}/tro-ly")
        page.wait_for_timeout(1500)
        try:
            page.get_by_role("button", name="Bật Trợ lý").click(timeout=3000)
            page.wait_for_timeout(800)
        except Exception:  # noqa: BLE001 - đã bật từ trước
            pass
        page.evaluate(CHAT)
        page.wait_for_timeout(1200)
        page.locator(".m-prop").first.evaluate("e => e.scrollIntoView({block: 'end'})")
        page.wait_for_timeout(500)
        save(page, "tro-ly-mobile.webp")
        mobile.close()

        desktop = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
        page = desktop.new_page()
        start(page)
        page.wait_for_timeout(2500)
        save(page, "hom-nay-desktop.webp")
        browser.close()


if __name__ == "__main__":
    main()
