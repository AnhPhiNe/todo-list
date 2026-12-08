import type { BeforeSend } from '@vercel/analytics/react';

/**
 * Vercel Web Analytics chỉ đếm lượt xem trang, không cookie. Địa chỉ trang trong Nhịp có thể mang chữ của người dùng
 * (ví dụ /tap-trung?task=<tên việc>, ?q=…) nên bỏ phần sau dấu ? và # trước khi gửi đi: chỉ còn đường dẫn như /muc-tieu.
 */
export function stripUrl(raw: string): string {
  try {
    const u = new URL(raw);
    u.search = '';
    u.hash = '';
    return u.toString();
  } catch {
    return raw.split(/[?#]/)[0];
  }
}

export const analyticsBeforeSend: BeforeSend = (event) => ({ ...event, url: stripUrl(event.url) });
