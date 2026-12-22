import { describe, expect, it, vi } from 'vitest';
import manifestRaw from '../../public/manifest.webmanifest?raw';
import indexHtml from '../../index.html?raw';
import type { Task } from '../store/types';
import { appBadgeSupported, applyAppBadge, countTodayOpen } from './appBadge';

const t = (date: string | undefined, status: Task['status']) => ({ id: 'x', title: 'x', date, status }) as unknown as Task;

describe('countTodayOpen', () => {
  it('chỉ đếm việc hôm nay chưa xong', () => {
    const tasks = [t('2026-12-07', 'scheduled'), t('2026-12-07', 'scheduled'), t('2026-12-07', 'done'), t('2026-12-08', 'scheduled'), t(undefined, 'inbox')];
    expect(countTodayOpen(tasks, '2026-12-07')).toBe(2);
  });
});

describe('applyAppBadge', () => {
  it('đặt số khi > 0 và xóa khi 0', async () => {
    const nav = { setAppBadge: vi.fn().mockResolvedValue(undefined), clearAppBadge: vi.fn().mockResolvedValue(undefined) } as unknown as Navigator;
    await applyAppBadge(3, nav);
    expect(nav.setAppBadge).toHaveBeenCalledWith(3);
    await applyAppBadge(0, nav);
    expect(nav.clearAppBadge).toHaveBeenCalledTimes(1);
  });
  it('không lỗi khi API không có hoặc bị từ chối', async () => {
    expect(appBadgeSupported({} as Navigator)).toBe(false);
    await expect(applyAppBadge(2, {} as Navigator)).resolves.toBeUndefined();
    const nav = { setAppBadge: vi.fn().mockRejectedValue(new Error('no')), clearAppBadge: vi.fn() } as unknown as Navigator;
    await expect(applyAppBadge(2, nav)).resolves.toBeUndefined();
  });
});

describe('manifest', () => {
  const m = JSON.parse(manifestRaw);
  const files = new Set(Object.keys(import.meta.glob('/public/**/*.{png,webp}')).map((k) => k.replace('/public', '')));
  it('mọi tệp được tham chiếu đều tồn tại', () => {
    const srcs: string[] = [...m.icons, ...m.screenshots, ...m.shortcuts.flatMap((s: { icons: unknown[] }) => s.icons)].map((i) => (i as { src: string }).src);
    expect(srcs.length).toBeGreaterThan(6);
    // bỏ phần ?v=… (phiên bản để máy đã cài nhận biểu tượng mới) trước khi đối chiếu tệp
    for (const s of srcs) expect(files.has(s.split('?')[0]), s).toBe(true);
  });
  it('ảnh khởi động trong index.html đều tồn tại', () => {
    const html = indexHtml;
    const hrefs = [...html.matchAll(/apple-touch-startup-image" href="([^"]+)"/g)].map((x) => x[1]);
    expect(hrefs.length).toBeGreaterThanOrEqual(8);
    for (const h of hrefs) expect(files.has(h.split('?')[0]), h).toBe(true);
  });
});
