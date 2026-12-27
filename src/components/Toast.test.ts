import { isLoiToast, isWinToast } from './Toast';

it('lời báo hỏng có dấu riêng, lời báo xong và lời nhắn thường thì không', () => {
  for (const t of ['Chưa lưu được. Bạn kiểm tra mạng rồi thử lại nhé.', 'Không đọc được tệp này.', 'Sáng mai đã kín lịch, chưa đặt được khối “Học”', 'Hôm nay không còn chỗ trống. Thử xếp sang ngày mai trong Hộp việc.']) expect(isLoiToast(t)).toBe(true);
  for (const t of ['Đã lưu tên.', 'Chưa có gì thay đổi', 'Không có việc bị lỡ nào cần dời', 'Đã hoàn tác', undefined]) expect(isLoiToast(t)).toBe(false);
  expect(isWinToast('Đã lưu tên.')).toBe(true);
});
