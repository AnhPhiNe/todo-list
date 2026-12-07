import { preventIosInputZoom } from './iosInputZoom';

const BASE = 'width=device-width, initial-scale=1.0, viewport-fit=cover';

function setup() {
  document.head.innerHTML = `<meta name="viewport" content="${BASE}">`;
  return document.querySelector('meta[name="viewport"]')!;
}

const nav = (userAgent: string, platform = '', maxTouchPoints = 0) => ({ userAgent, platform, maxTouchPoints }) as Navigator;

describe('preventIosInputZoom', () => {
  it('iPhone và iPad (kể cả iPad báo là Mac) thêm maximum-scale=1 đúng một lần', () => {
    const meta = setup();
    expect(preventIosInputZoom(document, nav('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'))).toBe(true);
    expect(meta.getAttribute('content')).toBe(`${BASE}, maximum-scale=1`);
    preventIosInputZoom(document, nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5));
    expect(meta.getAttribute('content')).toBe(`${BASE}, maximum-scale=1`);
  });

  it('Android và máy Mac thường giữ nguyên để vẫn thu phóng được', () => {
    const meta = setup();
    expect(preventIosInputZoom(document, nav('Mozilla/5.0 (Linux; Android 14; Pixel 8)', 'Linux armv8l', 5))).toBe(false);
    expect(preventIosInputZoom(document, nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0))).toBe(false);
    expect(meta.getAttribute('content')).toBe(BASE);
  });
});
