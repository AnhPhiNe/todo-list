# Đánh giá giao diện lần 2, sau đợt sửa (29/11/2026)

**Cách đánh giá:** quy trình critique của impeccable, gồm hai đánh giá độc lập.
- **A:** chấm thiết kế dựa trên 9 trang × desktop/mobile, có thao tác thật.
- **B:** detector chạy trên 9 trang × 2 viewport, kèm quét mã nguồn.

**Điểm Nielsen: 29/40.** Lần 1 (sáng 29/11) được 27/40, lần của Codex ngày 27/11 được 26/40.

## Kết luận

| Câu hỏi | Trả lời |
|---|---|
| Bắt mắt chưa? | **Hôm nay đạt** (desktop 9/10, mobile 8/10). Lịch tháng dạng vườn và Nhật ký cũng có chất riêng. Các trang còn lại (Hộp việc, Lịch tuần, Mục tiêu, Thói quen, Thống kê, Trợ lý) vẫn là "kính tối kiểu SaaS": gọn nhưng thiếu cảm xúc. |
| Gọn gàng chưa? | Nhìn chung gọn. Còn chật ở thanh lọc Hộp việc desktop (hơn 11 điều khiển), cột phải của Thói quen và Mục tiêu (thông tin lặp, thẻ lồng thẻ). |
| Có nên thêm animation? | **Có, nhưng không phải thêm chuyển động chạy liên tục.** Hôm nay đã đủ, thậm chí dư trên mobile. Các trang khác đang có **0 chuyển động** ở trạng thái nghỉ. Thứ còn thiếu là **chuyển động phản hồi lúc chuyển trạng thái**, nối thao tác với khu vườn. |

## Bảng theo trang (Đẹp · Dễ dùng · Sống động, thang /10)

| Trang | Desktop | Mobile |
|---|---|---|
| Hôm nay | 9 · 8 · 9 | 8 · 7 · 9 |
| Hộp việc | 6 · 7 · 3 | 6.5 · 8 · 2 |
| Lịch tuần/ngày | 5.5 · 7 · 2 | 6.5 · 8 · 2 |
| Lịch tháng | 8 · 7 · 4 | – |
| Mục tiêu | 6 · 6 · 2 | 5.5 · 6 · 2 |
| Thói quen | 6.5 · 7 · 2 | 7 · 8 · 2 |
| Tập trung | 7.5 · 8 · 6 | 7 · 8 · 5 |
| Thống kê | 7 · 7 · 2 | 7 · 7 · 2 |
| Nhật ký | 8 · 7 · 4 | 7.5 · 7 · 4 |
| Trợ lý | 5 · 7 · 3 | 6.5 · 6 · 3 |

## Kế hoạch chuyển động (xếp theo giá trị)

1. **Xong việc ở Hộp việc hoặc Lịch:**
   - Dòng việc thu lại trong 180ms.
   - Một hạt sáng bay theo cung về icon "Hôm nay" trong 420ms.
   - Mục đích: nối thao tác với khu vườn.
2. **Thêm việc:**
   - Dòng mới mọc lên từ chấm nhãn trong 160–220ms, kèm highlight vàng nhạt mờ dần.
   - Có toast kèm nút Hoàn tác. Hiện thêm việc chưa có xác nhận nào.
3. **Duyệt đề xuất của Trợ lý:** khối việc bay vào ô giờ trên Lịch hoặc Hôm nay (FLIP, 350ms), để người dùng thấy AI vừa làm gì.
4. **Tưới thói quen ở trang Thói quen:** ô tuần đổ màu từ dưới lên trong 240ms, số chuỗi lật.
5. **Đổi giữa Ngày, Tuần, Tháng ở Lịch:** dùng View Transition, giữ nguyên ô ngày đang chọn, phần còn lại crossfade trong 260ms.
6. **Kết thúc phiên tập trung đủ giờ:** vòng sáng tỏa một lần trong 600ms.
7. **Thống kê:** cột mọc lên 400ms, chỉ chạy ở lần xem đầu tiên trong ngày.
8. **Hover trên desktop:** khối lịch sáng viền, không di chuyển; hiện mô tả ngắn cho hoa.

**Nên bớt:**
- Hôm nay mobile đang chạy 37 vòng lặp; giảm còn khoảng 10–15.
- Pháo giấy trên desktop: 30 mảnh trong 3,4s là quá ồn (`engine.ts:340`). Chỉ bắn khi xong 100% việc trong ngày, giảm còn khoảng 12 mảnh trong 1,6s.
- `mBloom` đang có overshoot 1.56; đổi sang dạng giảm tốc dần.
- Chế độ giảm chuyển động hiện tắt sạch mọi thứ (`khung.css:276`), mất luôn phản hồi khi hoa nở. Nên giữ lại phản hồi đó dưới dạng crossfade.

## Vấn đề ưu tiên

- **P1 · Trang Operate mất bầu trời.** Thêm dải trời đổi màu theo giờ ở đầu mỗi trang, cùng chi tiết thực vật nhỏ như hạt hoặc mầm. Trợ lý desktop đang để trống khoảng 60% màn hình.
- **P1 · Thẻ đề xuất mobile.** Cảnh báo "sau hạn" quá nhỏ, nên dùng màu coral rõ hơn và thêm một câu giải thích vì sao giờ đề xuất lệch khỏi yêu cầu. Ẩn dòng "0,0 giây".
  - *Lưu ý của phiên chính:* đánh giá A gợi ý tự tích sẵn khi chỉ có một đề xuất. Tôi **không áp dụng gợi ý này cho đề xuất sau hạn hoặc trái điều đã nhớ**, vì để trống ô chọn là bất biến an toàn đã thống nhất.
- **P2 · Thêm việc trên mobile:**
  - Ngày đang hiện dạng ISO "2026-12-04".
  - "lúc 9h" bị hiểu là hạn chót thay vì giờ hẹn.
  - Thêm xong không có phản hồi.
- **P2 · Vườn trên mobile bị nén.** Thẻ "Sắp tới" và tab bar chiếm khoảng 1/3 màn hình. Nên thu thẻ thành pill có thể kéo lên.
- **P2 · Tương phản (detector):**
  - Placeholder Nhật ký chỉ 2.9:1.
  - Chữ phụ ở Thống kê, Hộp việc, Lịch desktop đạt 3.5–3.9:1.
  - Chữ cắt dòng `m-trunc` ở Lịch mobile 3.8:1.
  - Hộp việc và Lịch nhảy từ h1 xuống h3.
- **P3 · Số liệu lệch giữa hai bản:** Mục tiêu desktop báo 3, mobile báo 4. Dữ liệu mẫu có tâm trạng không khớp nội dung.

## Detector

- **Mobile:** 6/9 trang chỉ còn advisory.
- **Desktop:** mỗi trang còn 1–5 cảnh báo, chủ yếu là tương phản chữ phụ trên nền trời và thẻ lồng thẻ.
- **Quét mã nguồn:** 0 cảnh báo thật, 782 advisory (lệch so với DESIGN.md).

## Ảnh

1. Hôm nay desktop
2. Hôm nay mobile
3. Bật Trợ lý mobile
4. Thẻ đề xuất mobile
5. Trợ lý desktop
6. Mục tiêu mobile
7. Lịch tuần desktop
8. Lịch tháng desktop
