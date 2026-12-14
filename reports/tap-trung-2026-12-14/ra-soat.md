# Tập trung · Rà soát và đề xuất

Ngày 14/12/2026.

- **Code đã đọc:** `src/pages/FocusPage.tsx`, `src/pages/focus/*`, `src/lib/focus.ts`, `src/store/focus.ts`, `src/components/useFocusWatcher.ts`, `Rail.tsx`, `src/mobile/MobileFocus.tsx`.
- **Kế hoạch:** mục 04 trong `docs/ke-hoach-hoan-thien-nhip.md`.
- **Giới hạn:** chỉ đọc code, chưa chạy app.
- **Lưu ý:** `FocusPage.tsx` và `focus.css` đang có thay đổi chưa commit của phiên khác. Mockup đặt riêng trong `reports/`, không đụng hai file đó.

## Hiện có

| Phần | Hiện trạng |
|---|---|
| Chọn việc | `TaskPicker`: việc hôm nay và tối đa 6 việc Hộp việc. Phiên chỉ lưu **tên việc và nhãn**, không lưu mã việc (`FocusRun`, `lib/focus.ts:41`). |
| Mở từ trang khác | Dùng `?task=<tên>&min=&p=&go=1`. Nếu đang có phiên thì báo "chưa đổi việc". |
| Độ dài | Dải nút 25, 50, 90 phút và Tùy chỉnh (nhập số phút làm và nghỉ). |
| Khi chạy | Nút Tạm dừng, +5 phút, Kết thúc. Phím Space để tạm dừng. Tên tab hiện giờ còn lại. |
| Hết giờ làm | Có 10 giây chờ: Nghỉ ngay, Đang flow làm tiếp, Kết thúc. Nếu tắt "Tự nghỉ" thì đồng hồ đếm thêm, cứ 15 phút báo nhẹ một lần. |
| Xong phiên | Nghỉ X phút, Làm tiếp X phút, Xong. **"Xong" chỉ xóa phiên**, không hỏi việc đã xong chưa và không gợi ý việc tiếp theo. |
| Rời trang | Bộ theo dõi chung vẫn chạy: chuông, thông báo, tên tab. Thanh bên desktop có hiện phiên. Mobile chưa thấy chỉ báo ở trang khác. |
| Phụ | Loa chuông, công tắc "Tự nghỉ" kèm nút "!" giải thích, ô ghi nhanh vào Hộp việc, chế độ yên tĩnh. Cột phải có 3 thẻ: Hôm nay (tổng phút và chấm phiên), Tiếp theo trên lịch, Các phiên. |
| Mobile | `MobileFocus.tsx` riêng. Chọn việc, Tùy chỉnh, Các phiên và Ghi nhanh đều mở bằng bảng trượt. |

## Vấn đề chính

1. **Phiên không gắn với việc thật.** Hai việc trùng tên sẽ bị lẫn. Không thể đánh dấu xong đúng việc, cũng không cộng được thời gian vào việc hay vào mục tiêu.
2. **Kết thúc không có bước tiếp.** Kế hoạch yêu cầu khi hết giờ cho chọn hoàn thành, tiếp tục hoặc để sau, và không tự đánh dấu xong. Hiện chỉ có Làm tiếp hoặc Xong (xóa phiên).
3. **Quá nhiều nút cùng lúc.** Lúc chạy có đồng thời dải độ dài (bị khóa), 3 nút, gợi ý phím, loa, công tắc, nút "!", ô ghi nhanh và nút yên tĩnh. Dễ phân tâm, trái với mục đích của trang.
4. **"Tự nghỉ" khó hiểu.** Phải bấm "!" mới biết tắt đi nghĩa là đồng hồ đếm thêm.
5. **Giao diện lệch hệ mới.** Vẫn còn viên kính và dải nút bo tròn, chưa đổi cảnh theo giờ như Hôm nay, Hộp việc và Lịch. Trên mobile còn vùng đen thừa (kế hoạch đã ghi).
6. **Rời trang trên mobile mất dấu phiên.** Không có thanh nhỏ để quay lại.

## Đề xuất

| # | Đề xuất | Ghi chú |
|---|---|---|
| 1 | Phiên lưu **mã việc** (thêm `taskId` không bắt buộc). Đường dẫn nhận `?id=`, vẫn giữ `?task=` cho tương thích. Tập trung tự do vẫn được. | Không đổi dữ liệu cũ. |
| 2 | **Màn xong phiên** hỏi về việc: "Xong việc này", "Làm tiếp 25 phút", "Để sau", "Xếp lại giờ". Thêm một dòng gợi ý việc tiếp theo, lấy từ lịch hoặc việc Hộp việc vừa với thời gian còn lại. | Không bao giờ tự đánh dấu xong. |
| 3 | **Màn đang chạy tối giản:** tên việc, đồng hồ lớn, câu trạng thái, nút chính Tạm dừng và nút chữ Kết thúc. +5 phút, chuông và ghi nhanh gom vào hàng chữ nhỏ dưới cùng. | Phím Space giữ nguyên. |
| 4 | **Chọn độ dài bằng hàng chữ** "25 · 50 · 90 · Tùy chỉnh", giống hàng "rảnh bao lâu" ở Hộp việc. Chỉ hiện khi chưa bắt đầu. | Bỏ viên kính. |
| 5 | Thay công tắc "Tự nghỉ" bằng câu **"Khi hết giờ: Hỏi mình · Tự nghỉ · Đếm thêm"**. | Mặc định là Hỏi mình, giữ đúng hành vi 10 giây chờ. |
| 6 | **Theo cảnh Hôm nay** (`canh-chung.css`), đồng hồ đặt trên tranh. Chế độ yên tĩnh ẩn thanh bên và cột phải nhưng giữ tranh. Giờ nghỉ chuyển sang tông mát. | Có tắt chuyển động. |
| 7 | **Thanh phiên ở mọi trang**: "● 18:24 · Gửi email cho thầy". Trên desktop nằm ở thanh bên, trên mobile nằm ngay trên dock. Bấm vào để quay lại Tập trung. | Dùng cùng dữ liệu đã lưu, nhiều tab vẫn khớp nhau. |
| 8 | **Gọn cột phải** thành một thẻ "Hôm nay": tổng phút, các phiên, mục tiêu phút. Thẻ "Tiếp theo" có nút chữ "Tập trung việc này". Mobile gom vào một bảng trượt. | |
| 9 | **Bắt đầu từ trang khác** (Hôm nay, Hộp việc, Lịch): nếu đang có phiên, hỏi "Đổi sang việc này?" thay vì chỉ báo lỗi. | |
| 10 | **Ghi nhanh** giữ một dòng gạch chân, có xác nhận "Đã thả vào Hộp việc" kèm Hoàn tác. | Như bản của phiên khác đang làm. |

## Trạng thái cần vẽ trong mockup

Chưa bắt đầu (có việc hoặc tự do), đang chạy, tạm dừng, 10 giây chờ khi hết giờ, đếm thêm (flow), giờ nghỉ, hết giờ nghỉ, màn xong phiên kèm bước tiếp, đang có phiên mà mở việc khác, thanh phiên ở trang khác. Mỗi trạng thái vẽ đủ 5 cảnh, ở cỡ desktop 1440, 1024 và mobile 390, 320.
