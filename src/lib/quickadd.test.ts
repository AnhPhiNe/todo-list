import { parseQuickAdd } from './quickadd';
import { CORE_LABELS } from '../store/seed';

const ctx = { today: '2026-11-22', labels: CORE_LABELS }; // Chủ nhật
const p = (s: string) => parseQuickAdd(s, ctx);

describe('gõ nhanh', () => {
  it('câu đầy đủ', () => {
    const r = p('Nộp báo cáo thực tập thứ 6 lúc 9h 30p #công-việc !cao');
    expect(r.title).toBe('Nộp báo cáo thực tập');
    expect(r.due).toBe('2026-11-27'); // thứ 6 tới
    expect(r.dueTime).toBe(9 * 60);
    expect(r.duration).toBe(30);
    expect(r.labelId).toBe('viec');
    expect(r.urgent).toBe(true);
    expect(r.guessed).toBeUndefined();
  });

  it('ngày mai và giờ chiều', () => {
    const r = p('họp nhóm mai 3h chiều');
    expect(r.due).toBe('2026-11-23');
    expect(r.dueTime).toBe(15 * 60);
    expect(r.title).toBe('Họp nhóm');
  });

  it('"chiều nay" đẩy giờ sang buổi chiều', () => {
    const r = p('gọi điện chiều nay lúc 4h');
    expect(r.due).toBe('2026-11-22');
    expect(r.dueTime).toBe(16 * 60);
  });

  it('ngày dạng 5/12 và năm sau nếu đã qua', () => {
    expect(p('đóng học phí 5/12').due).toBe('2026-12-05');
    expect(p('khám răng 3/1').due).toBe('2027-01-03');
  });

  it('thời lượng theo tiếng', () => {
    expect(p('đọc sách 1.5 tiếng').duration).toBe(90);
    expect(p('chạy bộ 45 phút').duration).toBe(45);
  });

  it('chủ nhật và t7', () => {
    expect(p('đi chợ cn').due).toBe('2026-11-29');
    expect(p('đi chơi t7').due).toBe('2026-11-28');
  });

  it('nhãn mới chưa tồn tại', () => {
    const r = p('mua sách #đọc-sách');
    expect(r.newLabel).toBe('đọc sách');
    expect(r.labelId).toBeUndefined();
  });

  it('đoán nhãn từ nội dung', () => {
    const r = p('ôn giải tích chương 4');
    expect(r.labelId).toBe('hoc');
    expect(r.guessed).toBe(true);
  });

  it('chữ thường không dấu vẫn hiểu', () => {
    const r = p('nop bao cao thu 6 luc 9h');
    expect(r.due).toBe('2026-11-27');
    expect(r.dueTime).toBe(540);
  });

  it('câu trống thì tên trống', () => {
    expect(p('   ').title).toBe('');
    expect(p('#hoc').title).toBe('');
  });

  it('giữ nguyên chữ không phải ngày giờ', () => {
    const r = p('Mua 2 quà sinh nhật Mai');
    expect(r.title).toBe('Mua 2 quà sinh nhật Mai');
    expect(r.due).toBeUndefined();
  });

  it('emoji không làm lệch vị trí cắt', () => {
    const r = p('🔥 họp nhóm thứ 6 lúc 9h');
    expect(r.title).toBe('🔥 họp nhóm');
    expect(r.due).toBe('2026-11-27');
    expect(r.dueTime).toBe(540);
  });

  it('có giờ mà không có ngày thì hạn là hôm nay', () => {
    const r = p('gọi điện lúc 4h chiều');
    expect(r.due).toBe('2026-11-22');
    expect(r.dueTime).toBe(16 * 60);
  });

  it('bỏ thời lượng vô lý', () => {
    expect(p('đọc sách 5000 phút').duration).toBeUndefined();
    expect(p('đọc sách 90 phút').duration).toBe(90);
  });
});
