# Đánh giá giao diện Nhịp: desktop và mobile (29/11/2026)

**Phương pháp:** critique của impeccable, gồm hai đánh giá độc lập.
- **A, chấm thiết kế:** xem trực tiếp 9 trang ở 1440×900 và 375×812, dùng dữ liệu mẫu, có thao tác thử.
- **B, detector tự động:** engine impeccable 0.1.31, quét `src` và 5 URL × 2 viewport.

Hai đánh giá không thấy kết quả của nhau trước khi tổng hợp.

**So với lần trước:** lần critique ngày 27/11 do Codex chạy được **26/40**. Lần này được **≈27/40**.

## Kết luận nhanh

- **Hôm nay đẹp thật**, nhất là trên mobile. Đây là màn hình duy nhất khiến người ta dừng lại nhìn. Bản sắc riêng (trời theo giờ, hoa nở, bụi cây được tưới) không app nào bê sang được.
- **Các trang còn lại chưa đạt chuẩn của Hôm nay.**
  - Chúng nhất quán về chất liệu (kính mờ, font, màu nhãn) nhưng mất chất "vườn".
  - Tập trung, Nhật ký, Thói quen gần chuẩn nhất.
  - Hộp việc, Lịch, Mục tiêu, Thống kê ở mức "SaaS tối đẹp".
  - Trợ lý tụt hẳn.
- **Dễ dùng:** tốt trên cả hai bản, mobile nhỉnh hơn. Tab đáy, bảng "Thêm" và Tập trung dùng một tay đều thuận.

## Điểm từng trang (Đẹp · Dễ dùng, thang 10)

| Trang | Desktop | Mobile |
|---|---|---|
| Hôm nay | 9 · 7 | 9.5 · 8 |
| Hộp việc | 6.5 · 8 | 7 · 8 |
| Lịch | 6.5 · 7 | 7 · 8 |
| Mục tiêu | 6 · 7 | 7 · 7 |
| Thói quen | 7.5 · 8 | 8 · 8.5 |
| Tập trung | 8 · 8.5 | 8.5 · 9 |
| Thống kê | 6.5 · 7 | 7 · 7 |
| Nhật ký | 8 · 7.5 | 8 · 8 |
| Trợ lý | 4 · 5 | 4.5 · 5 |

## Nielsen (0–4): tổng ≈ 27/40

| # | Tiêu chí | Điểm | Ghi chú |
|---|---|---|---|
| 1 | Trạng thái hệ thống | 3 | Toast "hoa vừa nở", đếm ngược trên tab. Mobile thêm việc chưa có xác nhận rõ. |
| 2 | Khớp thế giới thực | 3 | Không ai đoán được "mây = việc chưa xong". Mobile hiện ngày dạng ISO "2026-11-29". |
| 3 | Kiểm soát | 3 | Có Hoàn tác. Toast trên mobile che nút. |
| 4 | Nhất quán | 2 | Lời chào, số Mục tiêu (3/4), Giờ vàng (10–11/10–12), đơn vị "1g15"/"75p" khác nhau giữa hai bản. |
| 5 | Phòng lỗi | 3 | Nhập tự nhiên được tách thành chip trước khi lưu. |
| 6 | Nhận ra hơn nhớ | 3 | Nút ✦ "Nhịp tự xếp" trên mobile chỉ có icon. |
| 7 | Linh hoạt | 3 | Có Ctrl K, N, Tự xếp. |
| 8 | Tối giản | 3 | Sidebar 10 mục kèm 4 nhãn nhóm viết hoa, trái No-Eyebrow Rule. |
| 9 | Phục hồi lỗi | 2 | Trợ lý khi chưa bật chỉ là một bức tường chữ. |
| 10 | Trợ giúp | 2 | Không có gợi ý ngay tại chỗ cho cách tương tác với vườn. |

**Tải nhận thức:** trượt 3/8 tiêu chí, mức trung bình.
- Thanh lọc Hộp việc desktop có hơn 12 hành động nhìn thấy cùng lúc.
- Phải tự nhớ quy ước mây/hoa/bụi cây.

## Cần sửa (xếp theo mức độ)

1. **P1 · Hôm nay desktop: cảnh bị trượt.** Đã xác nhận bằng ảnh `3-loi-truot-canh-desktop.jpg`.
   - Sau khi bấm ✓, `main.stage` bị cuộn ngang 86px (scrollWidth 1735 lớn hơn 1440). Lộ ra dải tối ở mép phải và trạng thái này giữ nguyên.
   - Sửa: đổi `overflow:hidden` thành `overflow:clip` ở `src/pages/today/today.css:11`, và tìm phần tử con đang tràn.
2. **P1 · Trợ lý (cả hai bản) là trang yếu nhất.**
   - Khi chưa bật, trang chỉ có ba gạch đầu dòng về quyền riêng tư và một nút. Badge đỏ "9" trên ✦ hứa hẹn một thứ chưa dùng được.
   - Sửa:
     - Cho xem trước một đề xuất mẫu dựng từ dữ liệu thật.
     - Thu gọn phần quyền riêng tư vào một mục mở rộng.
     - Bỏ badge khi Trợ lý chưa bật.
3. **P1 · Tương phản và cỡ chữ** (theo detector).
   - Nhật ký desktop có 9 cảnh báo tương phản. Màu tâm trạng đo được 2.3–3.9:1, placeholder 2.7:1.
   - Ở Thống kê, Hộp việc và Lịch, giờ và nhãn phụ dùng `--tx3` đo được khoảng 3.1–3.8:1.
   - Trên mobile: nhãn tab 10.5px, giờ trong Lịch 10px, nhãn biểu đồ 10.5px.
4. **P2 · Thống kê dùng tím Dusk Iris cho biểu đồ.**
   - Vị trí: `StatsPage.tsx:25,148`, `MobileStats.tsx:177`.
   - Vi phạm DESIGN.md: tím được dành riêng cho AI. Biểu đồ phải dùng trắng ngọc và sương xám.
5. **P2 · Trang phụ thiếu chất "vườn".**
   - Nên giữ một dải trời ấm ở đầu mỗi trang.
   - Nên đưa hình vườn nhỏ vào trạng thái rỗng và trạng thái hoàn thành của Hộp việc và Mục tiêu.
6. **P2 · Mobile: toast "hoa vừa nở / Hoàn tác" che pill tiến độ và nút Tập trung.**
7. **P3 · Dữ liệu và ngôn ngữ khác nhau giữa desktop và mobile** (xem mục 4 của bảng Nielsen).
   - Trên rail Hộp việc desktop, khối gợi ý 14:45 chồng lên việc 15:15.
8. **P3 · Detector báo lệch cấu trúc:**
   - Nhảy cấp tiêu đề h1 → h3 ở Hộp việc và Lịch.
   - Thẻ lồng thẻ ở Hộp việc, Lịch và Thống kê.
   - Khoảng 776 giá trị màu, cỡ chữ và bo góc lẻ chưa có trong DESIGN.md. Đây là độ lệch tài liệu, không phải lỗi giao diện.

**Dương tính giả đã loại:**
- Hình vườn ghép từ SVG, tia nắng và mặt hồ: là minh họa có chủ đích.
- Quầng sáng chân trời: thuộc chủ đề trời.
- Bounce easing: đến từ token `--spring`, một quyết định chung chứ không phải lỗi từng chỗ.

## Persona

- **Người mới:** không biết mây là việc chưa xong. "Xếp lại hôm nay" trên mobile trông như chữ trôi trên trời, không giống nút.
- **Người dùng thạo:** thích Ctrl K và nhập tự nhiên, nhưng thấy sidebar dài.
- **Sinh viên dùng mobile một tay:**
  - Hôm nay và Tập trung dùng tốt.
  - Toast che nút.
  - Thói quen phải mở qua "Thêm", trong khi tab Trợ lý chưa bật lại chiếm 1/5 tab bar.

## Câu hỏi gợi mở

1. Bỏ hết chữ trên Hộp việc, người dùng có còn nhận ra đây là "khu vườn của Nhịp" không? Hạt giống nên xuất hiện ở đâu?
2. Tab Trợ lý khi chưa bật có xứng đáng chiếm chỗ hơn Thói quen, thứ người dùng chạm mỗi ngày?

## Ghi chú lượt chạy

- **Hai đánh giá chạy độc lập:** A và B là hai agent riêng, mỗi agent dùng tab riêng.
- **Detector:** chạy CLI trên `src` và quét URL. Không bật overlay live-server, vì đây là lượt chỉ đọc. Không chèn script vào file dự án.
- **Không xử lý được trong lượt này:**
  - Pane trình duyệt bị ẩn khiến animation vào trang chậm lại. Các ảnh đã được chụp lại.
  - Chưa đo FPS hay pin trên máy thật.
- **Dữ liệu mẫu bị đổi:** trong lúc thử đã thêm 2 việc mẫu và đánh dấu xong 2 việc trên dữ liệu mẫu của trình duyệt. Muốn đặt lại thì dùng `?reset=1`.
- **Dọn dẹp:** dev server đã dừng.
