import { LINK_DANG_NHAP } from './laApp';

const LINK_TRANG = `${LINK_DANG_NHAP.split('://')[0]}://mo`;

/**
 * Link mở vào app dẫn đi đâu: trang trong app, hay mã đăng nhập Google gửi về.
 * Chỉ nhận nhip.io.vn và địa chỉ riêng của app; link lạ trả null.
 */
export function duongTrongApp(link: string): { di: string } | { code: string | null } | null {
  if (link === LINK_DANG_NHAP || link.startsWith(`${LINK_DANG_NHAP}?`) || link.startsWith(`${LINK_DANG_NHAP}#`)) {
    const hoi = link.slice(LINK_DANG_NHAP.length + 1).split('#')[0];
    return { code: new URLSearchParams(hoi).get('code') };
  }
  // lối tắt, thông báo và widget của chính Nhịp
  if (link.startsWith(`${LINK_TRANG}/`)) return { di: link.slice(LINK_TRANG.length) };
  try {
    const u = new URL(link);
    if (u.protocol !== 'https:' || (u.hostname !== 'nhip.io.vn' && u.hostname !== 'www.nhip.io.vn')) return null;
    return { di: u.pathname + u.search + u.hash };
  } catch {
    return null;
  }
}
