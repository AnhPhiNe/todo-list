import type { BeforeSend } from '@vercel/analytics/react';

/**
 * Vercel Web Analytics chỉ đếm lượt xem trang, không cookie. Địa chỉ trang trong Nhịp có thể mang chữ của người dùng
 * (ví dụ /tap-trung?task=<tên việc>, ?q=…) nên bỏ phần sau dấu ? và # trước khi gửi đi: chỉ còn đường dẫn như /muc-tieu.
 * Mã trong link mời phòng học (/phong/<mã>) là chìa khóa vào phòng nên cũng bỏ.
 */
const giauMa = (path: string) => path.replace(/^\/phong\/.+/, '/phong');

export function stripUrl(raw: string): string {
  try {
    const u = new URL(raw);
    u.search = '';
    u.hash = '';
    u.pathname = giauMa(u.pathname);
    return u.toString();
  } catch {
    return giauMa(raw.split(/[?#]/)[0]);
  }
}

export const analyticsBeforeSend: BeforeSend = (event) => ({ ...event, url: stripUrl(event.url) });
