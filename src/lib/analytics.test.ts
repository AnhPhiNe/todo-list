import { describe, expect, it } from 'vitest';
import { analyticsBeforeSend, stripUrl } from './analytics';

describe('analytics: bỏ chữ người dùng khỏi địa chỉ trang', () => {
  it('bỏ query và hash, giữ đường dẫn', () => {
    expect(stripUrl('https://nhip.vercel.app/tap-trung?task=Nộp%20đồ%20án&min=25#x')).toBe('https://nhip.vercel.app/tap-trung');
    expect(stripUrl('https://nhip.vercel.app/muc-tieu?g=abc123')).toBe('https://nhip.vercel.app/muc-tieu');
    expect(stripUrl('https://nhip.vercel.app/hom-nay')).toBe('https://nhip.vercel.app/hom-nay');
  });

  it('địa chỉ lỗi vẫn bị cắt phần sau dấu ?', () => {
    expect(stripUrl('/tap-trung?task=bí mật')).toBe('/tap-trung');
  });

  it('beforeSend giữ nguyên các trường khác của sự kiện', () => {
    const out = analyticsBeforeSend({ type: 'pageview', url: 'https://x.app/lich?d=2026-12-08' });
    expect(out).toEqual({ type: 'pageview', url: 'https://x.app/lich' });
  });
});
