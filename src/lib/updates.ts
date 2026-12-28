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
  { id: '2026-12-29-tro-ly', date: '29/12', title: 'Trợ lý báo khi xếp xong', body: 'Bạn cứ sang trang khác, xong là có thẻ báo. Rời app hay khóa máy thì có thông báo, cần app 3.0.' },
  { id: '2026-12-29-tat-ca', date: '29/12', title: 'Trang Tất cả mới, dời việc lỡ dễ hơn', body: 'Khi dời việc lỡ, bạn đổi được ngày giờ của từng việc.' },
  { id: '2026-12-28-phong', date: '28/12', title: 'Phòng học và bàn học mới', body: 'Ngồi chung thư viện bên hồ với bạn bè, hoặc về bàn riêng để tập trung.' },
  { id: '2026-12-28-nhac', date: '28/12', title: 'Nhắc kín màn hình trên Android', body: 'Tới giờ là màn hình tự sáng, kể cả khi máy khóa. Bật ở dòng Nhắc khi sửa việc. Cần app 2.7.' },
  { id: '2026-12-28-khep', date: '28/12', title: 'Khép ngày', body: 'Cuối ngày nhìn lại việc đã xong, dời việc còn dở sang hôm khác.' },
  { id: '2026-12-28-logo', date: '28/12', title: 'Logo, hạc giấy và thuyền mới', body: 'Hồ có hạc giấy và thuyền mới, logo là chú vịt nhìn thẳng vào bạn.' },
  { id: '2026-12-26-nhan-vat', date: '26/12', title: 'Thêm thỏ và cáo', body: 'Vào Học cùng bạn, bấm Đổi nhân vật để thử. Cả sáu con đều thon gọn hơn, có thêm quả quýt đội đầu.' },
  { id: '2026-12-25-gon', date: '25/12', title: 'Cài đặt và Âm thanh gọn hơn', body: 'Cài đặt còn bốn mục. Hộp Âm thanh nằm giữa màn hình, chọn bài nhanh hơn.', thanks: true },
  { id: '2026-12-25-nhan', date: '25/12', title: 'Nhìn lại theo nhãn', body: 'Mỗi nhãn một thanh, thấy ngay giờ của bạn dành cho việc gì.', thanks: true },
  { id: '2026-12-25-phong', date: '25/12', title: 'Học cùng mọi người', body: 'Vào học ngay, không cần rủ trước. Chọn vịt, mèo, gấu hoặc rái cá rồi ngồi xuống bàn.' },
  { id: '2026-12-20-gop-y', date: '20/12', title: 'Trang Góp ý mới', body: 'Xem lại góp ý đã gửi, biết Nhịp đang làm tới đâu và đọc câu trả lời.', thanks: true },
  { id: '2026-12-20-mau', date: '20/12', title: 'Một màu nhấn chung cho mọi cảnh', body: 'Nút chính dễ thấy hơn, nhất là cảnh đêm. Form và menu gọn, dễ bấm hơn.' },
  { id: '2026-12-18-keo', date: '18/12', title: 'Kéo việc vào Lịch trên điện thoại', body: 'Giữ một việc trong khay Chưa xếp giờ rồi thả vào giờ trống.', thanks: true },
  { id: '2026-12-16-nhin-lai', date: '16/12', title: 'Nhìn lại mới', body: 'So với tuần trước, thời gian theo nhãn, thói quen giữ được.' },
];

const SEEN_KEY = 'nhip-updates-seen';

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
}

/** Có nên hiện nút "Có gì mới" ở trang Hôm nay không. Người chưa qua màn chào thì chưa có gì để gọi là mới. */
export const coTinMoi = (): boolean => read('nhip-welcomed') === '1' && hasUnseenUpdate();
