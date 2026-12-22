import { parseChoices } from './choices';

describe('câu hỏi lại có lựa chọn', () => {
  it('danh sách sau câu hỏi, hoặc trước câu "… nào?", thành nút chạm', () => {
    expect(parseChoices('Bạn muốn dời việc nào?\n- **Họp nhóm** 9:00\n- Họp nhóm 14:00')).toEqual({ body: 'Bạn muốn dời việc nào?', options: ['Họp nhóm 9:00', 'Họp nhóm 14:00'] });
    expect(parseChoices('Có hai việc cùng tên:\n1. Gọi mẹ sáng\n2. Gọi mẹ tối\nBạn chọn việc nào?')?.options).toEqual(['Gọi mẹ sáng', 'Gọi mẹ tối']);
  });
  it('danh sách thông tin thường không thành nút', () => {
    expect(parseChoices('Hôm nay bạn có:\n- Ôn thi\n- Đọc sách')).toBeNull();
    expect(parseChoices('Hôm nay bạn có:\n- Ôn thi\n- Đọc sách\nBạn muốn mình xếp thêm không?')).toBeNull();
    expect(parseChoices('Bạn muốn mấy giờ?')).toBeNull();
  });
});
