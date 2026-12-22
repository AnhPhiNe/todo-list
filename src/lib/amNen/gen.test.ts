import { renderAm, type AmKey } from './gen';

describe('âm thanh nền', () => {
  it.each<AmKey>(['song', 'mua', 'nau', 'lua', 'gio'])('%s: độ to đều, không vọt đỉnh, nối vòng liền', (k) => {
    const [l, r] = renderAm(k, 8000);
    expect(l.length).toBe(30 * 8000);
    expect(r.length).toBe(l.length);
    let s = 0;
    let pk = 0;
    let d = 0;
    for (let i = 0; i < l.length; i++) {
      s += l[i] * l[i];
      pk = Math.max(pk, Math.abs(l[i]));
      if (i) d += Math.abs(l[i] - l[i - 1]);
    }
    const rms = Math.sqrt(s / l.length);
    expect(rms).toBeGreaterThan(0.08);
    expect(rms).toBeLessThan(0.13);
    expect(pk).toBeLessThan(0.75);
    // chỗ nối cuối → đầu không nhảy hơn bước trung bình nhiều
    expect(Math.abs(l[l.length - 1] - l[0])).toBeLessThan((d / l.length) * 6);
  });
});
