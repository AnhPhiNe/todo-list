# Đánh giá UI/UX Trợ lý Nhịp (29/11/2026)

**Cách thử:**
- Chạy app cùng máy chủ Trợ lý ở chế độ giả lập (`AGENT_FAKE=1`), không có Supabase nên không bị chặn đăng nhập.
- Thử trên desktop 1440×900 và mobile 375×812.
- Các trạng thái đã thử: chưa bật, màn chào, đang trả lời, thẻ đề xuất, khung trượt ở Hộp việc, lỗi mất kết nối.
- Nội dung câu trả lời đến từ mô hình giả nên không chấm. Chỉ chấm giao diện.

## Kết luận

| | Đẹp | Thu hút | Dễ chịu, dễ dùng |
|---|---|---|---|
| Desktop | 7/10 | 5/10 | 7/10 |
| Mobile | 6/10 | 4/10 | 5/10 |

- **Desktop sau khi bật thì gọn, sạch, đúng chất.** Màn chào có tóm tắt ngày và 4 thẻ gợi ý rõ ràng. Thẻ đề xuất có ô chọn, cờ "sau hạn" và nút Bỏ qua / Duyệt.
- **Màn "chưa bật" ở cả hai bản là chỗ làm người dùng nản nhất.** Người dùng gặp một hộp chữ về dữ liệu, OpenAI và Supabase trước khi thấy Trợ lý làm được gì.
- **Mobile thiếu thông tin quan trọng trên thẻ đề xuất.** Không phải lỗi giao diện thuần túy mà có thể khiến người dùng duyệt nhầm (mục 1 bên dưới).
- **Không gây khó chịu kiểu spam,** nhưng có hai chỗ hơi phiền:
  - Badge đỏ "9" trên nút ✦ tạo cảm giác như có thông báo chưa đọc.
  - Trợ lý có tới khoảng 6 lối vào khác nhau.

## Cần sửa

1. **P0 · Thẻ đề xuất mobile mất ngày và mất cờ cảnh báo.** Vị trí: `src/mobile/MobileAssistant.tsx:293-314`.
   - Mỗi dòng chỉ hiện "08:00 (60p) · Sửa lỗi…". Không có **ngày**, không có tag **"sau hạn CN 29/11"**, không có **"trái điều đã nhớ"**. Desktop thì hiện đủ (ảnh 3 so với ảnh 7).
   - Ô chọn đúng là để trống, nhưng người dùng không biết vì sao. Họ dễ hiểu "08:00" là sáng nay rồi tự tích để duyệt.
   - Với kế hoạch cả tuần (nhiều ngày), mobile không gộp theo ngày, nên chỉ thấy một chuỗi giờ mà không biết của ngày nào.
   - Sau khi áp, mobile luôn báo "Đã áp dụng vào Lịch ✓". Không có kết quả từng dòng ("Không áp: lý do") như desktop.
   - Nút chọn là `<button>` thường, thiếu `role="checkbox"`/`aria-checked`.
   - Cách sửa: dùng chung các hàm `groupByDay`, `CompactLine` và phần tag của desktop. Chỉ giữ phần trình bày riêng cho mobile.
   - Kèm thêm: `stale` trên mobile dùng `data.memories` đầy đủ, còn desktop dùng `slice(0, MAX_MEMORIES)`. Nếu có nhiều ký ức hơn giới hạn thì mobile luôn báo "Dữ liệu vừa thay đổi" oan.
2. **P1 · Màn "Bật Trợ lý" là một bức tường chữ** (ảnh 1, 5).
   - Hiện có một biểu tượng, ba gạch đầu dòng về pháp lý và dữ liệu, rồi một nút. Không có ví dụ nào cho thấy giá trị.
   - Cách sửa:
     - Đổi thứ tự: đưa lên trên một đề xuất mẫu dựng bằng dữ liệu thật, không gọi AI (ví dụ "Mình có thể xếp 3 việc vào 14:00–16:00 chiều nay").
     - Một câu cam kết ngắn: "Bạn duyệt trước khi có gì thay đổi".
     - Nút "Bật Trợ lý".
     - Đưa phần dữ liệu và OpenAI vào mục "Dữ liệu nào được gửi?" mở ra khi cần.
   - Trên mobile, nút "Mới" ở góc vẫn hiện khi chưa có cuộc trò chuyện nào. Nên ẩn.
3. **P1 · Thông báo lỗi khó hiểu và không có nút thử lại** (ảnh 7).
   - Nội dung hiện tại: "Chưa kết nối được máy chủ Trợ lý. Gửi lại cùng câu để Nhịp kiểm tra lượt cũ."
   - "Máy chủ" và "lượt cũ" là từ kỹ thuật, và người dùng phải tự gõ lại câu.
   - Cách sửa: dùng câu "Nhịp đang mất kết nối. [Thử lại]", nút thử lại gửi lại đúng câu cũ.
4. **P2 · Màn chào mobile trống ở giữa** (ảnh 6).
   - Lời chào nằm trên cùng, gợi ý nằm sát đáy dạng chip cuộn ngang và bị cắt chữ ("Dời việc tối sang sáng ma…"). Khoảng giữa trống trơn.
   - Cách sửa: đưa 3–4 thẻ gợi ý như desktop vào giữa màn. Bỏ dòng "Chạm một gợi ý ngay phía dưới…".
5. **P2 · Quá nhiều lối vào Trợ lý, lại không nhất quán.**
   - Các lối vào hiện có:
     - Ô "Hỏi Nhịp… Ctrl K" và mục "Trợ lý Nhịp" trên rail.
     - Nút "Nhịp tự xếp" ở Hộp việc và băng gợi ý "2 việc ngắn vừa khít…".
     - Nút "Nhờ Nhịp xếp" và nút ✦ nổi ở Hôm nay.
     - Tab Trợ lý trên mobile.
   - Badge đỏ "9" trên ✦ thực chất là số việc chưa có giờ, không phải tin nhắn. Màu đỏ tạo áp lực.
   - Cách sửa: dùng chấm nhỏ màu tím thay cho số đỏ, và chỉ hiện khi Trợ lý đã bật.
6. **P2 · Khung trượt desktop chèn ép trang** (ảnh 4).
   - Ở Hộp việc, khi mở khung trượt, tên việc bị cắt ("Sửa lỗi đăng nhập trên ap…"), chip lọc rớt xuống dòng ("Quản lý") và tiêu đề xuống 2 dòng.
   - Cách sửa: dưới khoảng 1500px thì cho khung nổi đè lên trang (overlay) thay vì đẩy nội dung.
7. **P3 · Chi tiết nhỏ:**
   - Nút duyệt khi chưa chọn hiện chữ "Chưa chọn đề xuất nào". Đây là câu trạng thái nhét vào nút. Nên giữ chữ "Duyệt" và hiện gợi ý nhỏ bên cạnh.
   - Mobile không hiện avatar ✦ hay "Đã dùng N bước" như desktop, nên câu trả lời trông như văn bản trôi nổi.
   - Mobile có chữ 11.5–12.5px kèm nhiều màu viết cứng (`#DDD5FF`, `#FFB4A4`), lệch khỏi DESIGN.md.

## Điểm tốt nên giữ

- Desktop: màn chào có tóm tắt ngày (8 việc chưa có giờ · 2/4 thói quen · 1 giờ 15 tập trung) và 4 thẻ gợi ý có icon màu. Trông gọn và gây tò mò.
- Thẻ đề xuất desktop rõ ràng:
  - Việc sau hạn có tag đỏ và ô chọn để trống.
  - Có "Đã dùng 3 bước · 0,0 giây" để mở xem.
  - Có nút "Cuộc trò chuyện mới".
- Dòng "Nhật ký luôn được giữ kín, không gửi tới AI" ở chân trang tạo niềm tin mà không phiền.
- Tím Dusk Iris được dùng đúng chỗ, tức chỉ cho AI.

## Ảnh

1. `1-desktop-chua-bat.jpg`
2. `2-desktop-chao.jpg`
3. `3-desktop-de-xuat.jpg`
4. `4-desktop-khung-truot.jpg`
5. `5-mobile-chua-bat.jpg`
6. `6-mobile-chao.jpg`
7. `7-mobile-de-xuat-va-loi.jpg`
