import { whenIdle } from './lazyRoute';

/** Đủ chữ Việt có dấu, số và dấu câu hay dùng để trình duyệt tải đúng các phần (unicode-range) của phông. */
export const FONT_SAMPLE =
  'AaBbĂăÂâĐđÊêÔôƠơƯư áàảãạ ấầẩẫậ ắằẳẵặ éèẻẽẹ ếềểễệ íìỉĩị óòỏõọ ốồổỗộ ớờởỡợ úùủũụ ứừửữự ýỳỷỹỵ 0123456789 :·–…“”';

/** Các cách gọi phông (kiểu, độ đậm, họ) có trong trang, mỗi mặt chữ một lần. */
export function fontQueries(faces: Iterable<Pick<FontFace, 'family' | 'style' | 'weight'>>): string[] {
  const out = new Set<string>();
  for (const f of faces) {
    const family = f.family.replace(/^["']|["']$/g, '');
    // phông biến thiên khai báo dải "400 800": một độ đậm trong dải là đủ để tải tệp
    const weight = String(f.weight).split(/\s+/)[0] || '400';
    out.add(`${f.style || 'normal'} ${weight} 16px "${family}"`);
  }
  return [...out];
}

/**
 * Khi rảnh, tải sẵn mọi mặt chữ của app (kể cả Newsreader của Nhật ký, chữ nghiêng, các độ đậm chưa dùng ở Hôm nay).
 * Không tải sẵn thì lần đầu mở một trang dùng mặt chữ mới, phông về sau khi trang đã vẽ và cả trang phải dàn lại chữ
 * (khựng 100–200 ms khi CPU chậm).
 */
export function warmFonts(): () => void {
  return whenIdle(() => {
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    if (!fonts?.load) return;
    for (const q of fontQueries(fonts as unknown as Iterable<FontFace>)) void fonts.load(q, FONT_SAMPLE).catch(() => undefined);
  });
}
