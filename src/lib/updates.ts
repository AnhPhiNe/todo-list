/**
 * "Nhịp vừa cập nhật": danh sách bản mới, viết tay mỗi lần ra bản (mới nhất ở đầu).
 * `id` không đổi sau khi đã phát hành: người dùng đánh dấu "đã xem" theo id của bản mới nhất.
 * `thanks`: bản làm theo góp ý của người dùng, hiện nhãn "Nhờ góp ý của bạn".
 */
export interface AppUpdate {
  id: string;
  date: string; // dd/mm
  title: string;
  body: string;
  thanks?: boolean;
}

export const UPDATES: AppUpdate[] = [
  { id: '2026-12-20-gop-y', date: '20/12', title: 'Trang Góp ý mới', body: 'Xem lại góp ý đã gửi, biết Nhịp đang làm tới đâu và đọc câu trả lời.', thanks: true },
  { id: '2026-12-20-mau', date: '20/12', title: 'Một màu nhấn chung cho mọi cảnh', body: 'Nút chính dễ thấy hơn, nhất là cảnh đêm. Form và menu gọn, dễ bấm hơn.' },
  { id: '2026-12-18-keo', date: '18/12', title: 'Kéo việc vào Lịch trên điện thoại', body: 'Giữ một việc trong khay Chưa xếp giờ rồi thả vào giờ trống.', thanks: true },
  { id: '2026-12-16-nhin-lai', date: '16/12', title: 'Nhìn lại mới', body: 'So với tuần trước, thời gian theo nhãn, thói quen giữ được.' },
];

const SEEN_KEY = 'nhip-updates-seen';
const NOTICED_KEY = 'nhip-updates-noticed';

export const latestUpdate = (): AppUpdate | undefined => UPDATES[0];

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* bỏ qua */
  }
}

/** Còn bản mới chưa xem (chấm màu ở dòng "Mới" và ở mục Góp ý trong menu). */
export function hasUnseenUpdate(): boolean {
  const l = latestUpdate();
  return Boolean(l && read(SEEN_KEY) !== l.id);
}
export function markUpdatesSeen() {
  const l = latestUpdate();
  if (l) write(SEEN_KEY, l.id);
  write(NOTICED_KEY, l?.id ?? '');
}

/**
 * Có nên hiện thông báo nhỏ "Nhịp vừa cập nhật" một lần không.
 * Người mới (chưa từng mở app trước bản này) không cần: ghi nhận luôn là đã xem để khỏi làm phiền.
 */
export function takeUpdateNotice(isNewUser: boolean): AppUpdate | null {
  const l = latestUpdate();
  if (!l) return null;
  if (isNewUser) {
    write(SEEN_KEY, l.id);
    write(NOTICED_KEY, l.id);
    return null;
  }
  if (read(SEEN_KEY) === l.id || read(NOTICED_KEY) === l.id) return null;
  write(NOTICED_KEY, l.id);
  return l;
}
