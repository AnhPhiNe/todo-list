# Rà giao diện và độ mượt, 27/12/2026

## Trả lời thẳng

**Đẹp và chuyên nghiệp chưa?** Máy tính: rồi. Điện thoại: đẹp, nhưng màn quan trọng nhất là Hôm nay vẫn bắt người dùng đoán. Tranh hồ, chữ, màu và nút đồng nhất ở gần hết các màn, và nhìn ra ngay là Nhịp chứ không phải app khác.

**Có khiến người ta muốn quay lại chưa?** Chưa đủ. App mở đầu ngày rất tốt nhưng không có cái kết cho ngày. Buổi tối người còn việc dở thấy "Bốn chiếc đèn trôi lạc vào bờ", và phần khép ngày chỉ hiện sau 22:00 hoặc khi đã xong hết.

**Còn giật ở đâu?** Máy tính gần như không. Trên điện thoại yếu (giả lập), nặng nhất là lần đầu mở form Thêm và Hộp việc có trên trăm việc. Cả hai chưa hết giật.

**Chưa đo máy thật.** Galaxy A25 không cắm vào máy tính lúc rà. Mọi số điện thoại dưới đây là Chrome giả lập khổ 390x844 với CPU chậm 4 lần, trên laptop i5-13450HX. Số này dùng để so trước với sau, không phải số của A25.

## Vấn đề, xếp theo mức ảnh hưởng

### 1. Hôm nay trên điện thoại: thuyền không có tên (đã sửa trong app)
![Hôm nay hiện tại](ben-ho-chieu/ngay/anh-27-12/truoc-nay-dt.webp)

- Bốn chiếc thuyền giống hệt nhau. Muốn biết là việc gì phải mở danh sách (1 chạm) hoặc chạm từng chiếc (3 chạm). Phải có thẻ "Mỗi chiếc thuyền là một việc" để giải thích, tức là hình chưa tự nói được.
- 16:50, việc "Đi chợ" lúc 17:00 còn 10 phút nhưng màn chỉ nói việc đã lỡ.
- "Hai chiếc thuyền trôi lạc vào bờ" không nói thẳng là hai việc đã lỡ giờ.
- Nút "Cài app" sáng nhất màn, hơn cả việc cần làm.
- Tệp: `src/pages/today/HoHits.tsx`, `src/pages/today/today.css`, `src/lib/ho.ts:48`, `src/components/MoiCai.tsx`.
- Cách sửa: mẫu 1.

### 2. Không có cái kết cho ngày (mẫu chờ duyệt)
![Buổi tối hiện tại](ben-ho-chieu/ngay/anh-27-12/truoc-toi-dt.webp)

- Phần khép ngày chỉ hiện sau 22:00 (`src/lib/todayState.ts:24`) và chỉ có một nút dời hết. Muốn dời việc này, bỏ việc kia thì phải mở từng việc. Ghi cảm xúc phải sang Nhật ký.
- Cách sửa: mẫu 2.

### 3. Hộp việc trên trăm việc bị khựng khi tích xong (mới sửa một phần)
Danh sách 158 việc, điện thoại giả lập: tích xong một việc, hình đứng khoảng 200 tới 250 ms. Có hai nguyên nhân: app dựng lại cả 158 hàng, và trình duyệt dàn trang cả những hàng ngoài màn.

- Đã sửa nguyên nhân đầu: chỉ hàng thay đổi mới dựng lại (`src/pages/hop-viec/TaskRow.tsx`, `Pending.tsx`), có test giữ lại (`TaskRow.nhe.test.tsx`). Một mình phần này chỉ lợi ít, xem phần đo.
- Đã thử để trình duyệt bỏ qua hàng ngoài màn (`content-visibility`): tích và đổi tab nhanh hơn, nhưng sang trang khác chậm hơn nhiều, nên **đã bỏ**.
- Đề xuất: hiện khoảng 60 việc đầu, cuộn tới đâu nạp thêm tới đó. Hộp việc vài chục việc thì không gặp chuyện này.

### 4. Lần đầu mở form Thêm trên máy yếu (chưa sửa)
- Khung dài nhất 632 ms, phản hồi 704 ms; các lần sau 243 ms. Khoảng 309 ms là trình duyệt phải dàn lại trang ngay khi đặt con trỏ vào ô tên (`src/components/task-form/TaskForm.tsx`).
- Đã thử hoãn phần nạp trước khi người dùng đang chạm (`src/lib/hamChu.ts`): chậm hơn, từ 167 lên 306 ms, nên đã hoàn lại.
- Đề xuất: hiện khung form và ô tên trước, phần ngày, giờ, nhãn dựng ở khung kế tiếp. Nên đo trên A25 trước và sau khi làm.

### 5. Chữ khó đọc trên tranh (đã sửa phần lớn)
Đo 11 màn ở 4 thời điểm trong ngày: chỗ dưới ngưỡng dễ đọc (4,5) từ **56 xuống 14**, chỗ thấp nhất từ **1,53 lên 2,99**. Nặng nhất là số phút đang chọn ở Tập trung và tên bạn học trong phòng ban ngày.

![Tập trung lúc hoàng hôn, trước và sau](ra-giao-dien-2026-12-27/tap-trung.jpg)
![Tên trong phòng học ban ngày, trước và sau](ra-giao-dien-2026-12-27/phong-hoc.jpg)

Còn 14 chỗ từ 2,99 tới 4,36, chủ yếu: "2/4 thói quen" ở Hôm nay buổi sáng, việc đã xong trên Lịch (cố ý mờ), "Âm thanh nền" ở Tập trung, tên trên thuyền ở Xếp hạng.

### 6. Mục tiêu và Thói quen trên điện thoại thiếu thông tin mà máy tính có (chưa sửa)
![Mục tiêu và Thói quen](ra-giao-dien-2026-12-27/muc-tieu-thoi-quen.jpg)

Danh sách Mục tiêu chỉ có phần trăm, không có "Kế tiếp", dù màn còn trống một nửa. Danh sách Thói quen không hiện số ngày liền. Đây là hai lý do quay lại sẵn có mà đang bị giấu. Tệp: `src/mobile/MobileGoals.tsx`, `src/mobile/MobileHabits.tsx`. Đề xuất: thêm một dòng "Kế tiếp: Đề 4, T4 19:00" và "5 ngày liền".

### 7. Nhìn lại nói sai vào đầu tuần (chưa sửa)
Thứ Hai đã ghi "Một tuần nhẹ nhàng" và "0/4 thói quen đạt", dù tuần mới có một ngày. Tệp: `src/lib/recap.ts:467`. Đề xuất: trước thứ Tư thì ghi "Tuần mới bắt đầu" và không kết luận đạt hay chưa.

### 8. Chỗ lệch tông, nhỏ
- Huy hiệu hạng (bướm, phượng, đại bàng sáng loáng) là hình kiểu game, lạc với tranh hồ vẽ tay. Đáng vẽ lại, nhưng tốn công nên để sau.
- Nút cam trong phòng học khác nút trắng kem ở mọi nơi khác (`src/pages/phong/phong.css`).
- Chấm xám trước "Tập trung tự do" không có nghĩa gì (`src/pages/focus/`).
- Thẻ mẹo che một dòng danh sách lúc mới mở.
- Màn trống của Mục tiêu và Thói quen dùng cùng một hình.
- Lịch 7 ngày trên điện thoại: cột hẹp nên tên bị cụt gần hết. 3 ngày thì đọc tốt.

### Trợ lý (chỉ nhận xét, phiên khác đang sửa)
Màn trống có việc để bấm ngay và thẻ đề xuất rõ ràng. Không thấy lỗi bố cục ở 360, 390 và 1440. Chưa thử hội thoại thật vì không dùng máy chủ thật.

### Phần đã tốt, nên giữ
Cảnh mở app và màn chào có vịt; form Thêm hiểu câu gõ "thứ hai 14h 45 phút"; chi tiết thói quen và mục tiêu; mọi màn trống đều có việc để làm tiếp; phòng học chạy 145 khung/giây ở điện thoại giả lập.

## Đo độ mượt

"Khung dài nhất" là lúc hình đứng lâu nhất, dưới 50 ms gần như không thấy. Số là trung vị 3 lần, trong ngoặc là lần đầu tiên.

### Bản hiện tại
| Thao tác | Máy tính 1440 | Điện thoại 390 giả lập, CPU chậm 4 lần |
|---|---|---|
| Chuyển trang | 8 ms, riêng Lịch 90 | 69 tới 104 ms (Hộp việc 320, Nhìn lại 271, Lịch 237) |
| Cuộn Hộp việc 158 việc | 8 ms | 153 ms |
| Mở form Thêm | (62 ms) | 243 ms (632) |
| Bấm Thêm | chưa tách riêng | 292 ms (333) |
| Kéo việc trên Lịch | 8 ms (35) | 8 ms (111) |
| Cuộn lưới giờ Lịch | 8 ms | 14 ms |
| Hôm nay đứng yên | 145 khung/giây | 64 khung/giây, khựng nhất 132 ms (đo 1 lần) |
| Vào phòng học | 90 ms (111) | 112 ms (278) |
| Trong phòng 5 người | 120 khung/giây, khựng nhất 70 ms | 145 khung/giây |

Lần đầu vào Mục tiêu (208 ms) và Xếp hạng (271 ms) trên máy tính có một khung dài dù mã app không chạy gì lúc đó. Tôi nghi khâu nạp và vẽ ảnh nhưng chưa chứng minh được.

### Hộp việc 158 việc: ba bản đo xen kẽ
390x844, CPU chậm 4 lần, trung vị khung dài nhất (ms). Lấy vòng đo mà máy không bị phiên khác chiếm, 4 lần mỗi ô, nên chênh lệch nhỏ chưa chắc là thật.

| Thao tác | Bản cũ | Bản đã commit (chỉ dựng lại hàng đổi) | Thử thêm `content-visibility` (đã bỏ) |
|---|---|---|---|
| Tích xong một việc | 254 | 233 | 146 |
| Đổi sang tab Đang chờ | 164 | 170 | 63 |
| Đổi sang tab Đã xong | 132 | 157 | 105 |
| Sang Hôm nay | 8 | 8 | 35 (lần đầu 174) |
| Về Hộp việc | 11 | 18 | 73 |

Bản đã commit chỉ nhanh hơn chừng 8% khi tích xong và không nhanh hơn khi đổi tab, tức là gần mức nhiễu. Chưa nên coi Hộp việc dài là đã hết giật.

## Đã sửa trong đợt này
- Hộp việc: tích một việc thì các hàng khác không dựng lại (lợi ít, xem phần đo).
- Chữ rõ hơn trên tranh: Tập trung (`focus.css`), phòng học (`phong.css`), Hôm nay (`today.css`).
- Xếp hạng: tab dùng gạch sóng như trang khác; ở máy 360, dòng của mình không còn vỡ thành 4 dòng (`xep-hang.css`).
- Nhìn lại: ví dụ "6g30" thành "6h30", đúng cách ghi giờ của app (`StatsPage.tsx`).

![Xếp hạng 360, trước và sau](ra-giao-dien-2026-12-27/xep-hang-360.jpg)

Kiểm tra: `tsc` và build đạt; toàn bộ test đạt (1751 đạt, 2 bỏ qua), chạy trước khi bỏ `content-visibility`; sau đó chạy lại các test của Hộp việc, Hôm nay, Tập trung, Phòng học, Xếp hạng, Nhìn lại và điện thoại, đều đạt. Chưa gộp vào `main`, chưa đẩy, chưa phát hành.

## Mẫu chờ duyệt
Mở [hom-nay-khep-ngay-27-12.html](ben-ho-chieu/ngay/hom-nay-khep-ngay-27-12.html): bấm thử được, có điện thoại và máy tính, trước và sau. Mẫu chạy 126 tới 144 khung/giây ở điện thoại giả lập (CPU chậm 4 lần), khung dài nhất 118 ms lúc mở Khép ngày; máy tính 143 tới 144 khung/giây.

1. **Hôm nay có tên từng việc.** Dưới mỗi thuyền có giờ và tên; việc lỡ thì hạ buồm; việc sắp tới ghi "10 phút nữa"; câu lớn nói "Hai việc đã lỡ, hai việc sắp tới".
2. **Khép ngày.** Từ 20:00, bốn chạm: đèn thắp theo việc đã xong, chọn Sang mai, Để sau hoặc Đã làm cho từng việc, chọn cảm xúc, đèn bay lên, thấy mai bắt đầu bằng gì. App không tự dời việc nào.

**Khác điều đã chốt trước đây**, nên cần bạn quyết:
- Nút "Cài app" rời đầu trang Hôm nay, chỉ còn ở Tất cả (đã duyệt để ở Hôm nay ngày 25/12).
- Mời khép ngày từ 20:00 thay vì 22:00.
- Câu nói thẳng thay cho "trôi lạc vào bờ" khi có việc lỡ.
- Có hiện "Ba đêm liền" hay chỉ hiện bảy chiếc đèn. Đề xuất: chỉ hiện đèn, vì đếm chuỗi dễ thành áp lực khi lỡ một đêm.

## Nên làm tiếp
1. Duyệt mẫu 1 trước: ảnh hưởng mọi lần mở app và ít việc hơn mẫu 2.
2. Cắm A25, đo form Thêm và Hộp việc dài, rồi sửa cả hai theo mục 3 và 4.
3. Mục 6 và 7: nhỏ, có thể làm cùng đợt với mẫu 1.

---

# Phần 2: soi từng nút, form, hộp và dùng thử như tester khó tính

## Trả lời thẳng

Nút, form và hộp của Nhịp đã đẹp và gần như cùng một kiểu. Điểm chưa chuyên nghiệp nằm ở **đáy hộp**: năm cách đặt nút khác nhau, có hộp đặt nút nguy hiểm lên trên, có hộp để nút Đóng sáng nhất. Phần này làm thành mẫu chờ duyệt: [nut-hop-27-12.html](ben-ho-chieu/ngay/nut-hop-27-12.html).

Dùng thử kỹ tìm ra 9 lỗi rõ ràng, **đã sửa cả 9**. Hai lỗi thuộc phần Trợ lý chỉ ghi lại. Không gặp lỗi mất dữ liệu đã lưu, không trang nào tràn ngang ở các khổ đã thử.

## Lỗi đã sửa

| # | Cách gặp lại | Mong đợi | Thật ra | Sửa ở |
|---|---|---|---|---|
| 1 | Điện thoại, form Thêm việc, chạm đúp "Thêm vào Hộp việc" | Thêm một việc, form đóng | Thêm một việc, nhưng form tự mở lại vì cú chạm thứ hai rơi trúng nút "Thêm" bên dưới | `src/components/useDialogFocus.ts` |
| 2 | Điện thoại, đang tập trung, chạm đúp "Kết thúc" | Kết thúc phiên | Kết thúc rồi mở luôn form Việc mới | `src/pages/focus/FocusView.tsx` |
| 3 | Điện thoại, mở "Báo lỗi gấp", bấm Back | Đóng hộp | Rời khỏi trang | `src/components/FeedbackModal.tsx`, `src/mobile/BottomSheet.tsx` |
| 4 | Điện thoại, Tập trung, chạm hạng "Sắt", bấm Back | Đóng hộp | Rời trang Tập trung | `src/components/hang/TrangHang.tsx` |
| 5 | Xóa mục tiêu, xóa thói quen, rời bảng xếp hạng, chỉ dùng bàn phím | Con trỏ vào nút an toàn, Esc là giữ lại | Con trỏ ở lại nút cũ; Esc không tác dụng ở hai hộp xóa | `GoalsPage.tsx`, `HabitDetail.tsx`, `HopXepHang.tsx` |
| 6 | Máy tính, Lịch, menu ba chấm, Thêm việc | Nhãn đang chọn có vòng và dấu tích | Nhãn vỡ thành một chấm nhỏ và dấu tích rời | `src/styles/form-canh.css` |
| 7 | 16:50, thêm "Họp 9h" | Biết là giờ đã qua | Lưu xong thành việc lỡ, không báo gì | `src/components/task-form/TaskForm.tsx`: hiện "Giờ này đã qua", vẫn cho lưu |
| 8 | Mạng chặn hoặc chưa tải được phông, máy Windows | Chữ đủ dấu | "Hê´t việc rô`i", dấu rời khỏi chữ | Đổi phông dự phòng ở 6 tệp, đầu là `src/styles/canh.css` |
| 9 | Lịch, đi bằng phím Tab tới việc bị lỡ | Có viền sáng | Không có viền | `src/pages/lich/lich.css` |

Kèm theo: nút "Báo lỗi gấp" và nút đóng của nó to lên đủ ngón tay, nút "Lọc" ở Nhật ký và "Đặt nhắc" ở Nhìn lại cũng vậy, tiêu đề hộp "Cài Nhịp" theo đúng chuẩn.

Nhãn trên Lịch, trước và sau:

![Nhãn đang chọn, trước và sau](ra-giao-dien-2026-12-27/nhan-lich.jpg)

Báo lỗi gấp, trước và sau:

![Báo lỗi gấp, trước và sau](ra-giao-dien-2026-12-27/bao-loi-gap.jpg)

Báo giờ đã qua (mới), và chữ rời dấu (trước khi sửa):

![Giờ này đã qua](ra-giao-dien-2026-12-27/gio-da-qua.jpg)
![Chữ rời dấu](ra-giao-dien-2026-12-27/phong-roi-dau.jpg)

## Lỗi ở phần Trợ lý, chỉ ghi lại

1. Điện thoại, trang Trợ lý chưa bật, mở "Dữ liệu nào được gửi cho AI?": vịt đè lên nút "Bật Trợ lý". ![Vịt che nút](ra-giao-dien-2026-12-27/vit-che-nut.jpg)
2. Khi không nối được máy chủ, câu báo quá kỹ thuật: "nhận về trang HTML thay vì luồng dữ liệu, kiểm tra lại cấu hình". Nên là "Chưa nối được với Trợ lý. Thử lại sau ít phút."

## Chưa sửa, cần quyết hoặc để sau

- **Phông chữ tải từ Google mỗi lần mở lần đầu (đã sửa, xem phần cuối).** Khi thử, phông có lúc không về được sau 2,5 giây. Để phông nằm sẵn trong app thì chữ đúng ngay cả khi mất mạng, nhưng phải tải tệp phông về dự án nên cần bạn đồng ý.
- **Tải lại trang khi đang gõ dở form thì mất chữ.** Esc, Back, chạm ra ngoài và xoay máy thì vẫn giữ. Nút ✕ bỏ bản nháp là đúng thiết kế.
- **Ngày không có thật** ("31/2 9h") bị coi là một phần tên việc và xếp vào hôm nay, không nhắc gì.
- **Rê chuột chưa thấy đổi gì** ở vài hàng bấm được: tên chặng và tên việc trong Mục tiêu, "Chi tiết tuần" ở Nhìn lại, "Cách tính" ở Xếp hạng, dòng "việc bị lỡ" trên Lịch.
- **Chữ 11 đến 12 điểm** ở thứ trong tuần, giờ trên Lịch, biểu đồ thói quen.

## Nút, form, hộp theo một luật (đã duyệt, đã vào app)

- Bốn loại nút, bảy trạng thái. Mới: nút khóa nói còn thiếu gì ("Đặt tên trước"), nút đang chạy có gợn sóng ở đáy, xong thì vẽ dấu tích.
- Đáy hộp một luật: nút chính bên trái rộng hết phần còn lại, nút chữ bên phải. Hộp chỉ để xem hoặc chọn thì bỏ nút Đóng, Hủy, Xong.
- Báo hỏng có dấu san hô và nút làm tiếp. Báo xong giữ vịt con như hiện nay.
- Ba hiệu ứng, mỗi cái có lý do: số lăn khi tiến độ đổi, thanh tiến độ mục tiêu chạy êm tới mức mới, ô nhập sai lắc nhẹ và nhận con trỏ. Tắt khi máy đặt giảm chuyển động.

Số đo trên mẫu: 40 lượt, gồm máy tính 1440 và giả lập điện thoại chậm 4 lần. 39 lượt giữ 143 tới 144 khung/giây, một lượt sóng nút xuống 102 lúc máy đang bận 57%. Đây là số trên laptop, chưa phải điện thoại thật.

## Đã xem những gì

Bộ dò bấm từng nút trên 13 trang, ở điện thoại 390 và máy tính 1440, mở mọi hộp ra xem bằng mắt.

| Trang | Mục đã thử (390 / 1440) | Hộp, menu đã xem |
|---|---|---|
| Hôm nay | 56 / 78 | Sửa việc, Lịch trình, Thói quen, Xếp lại, chọn giờ, Nhãn mới, Việc mới, Có gì mới, Cảnh bên hồ, Âm thanh |
| Hộp việc | 116 / 104 | Hộp việc của từng việc, Sửa việc, Xếp lịch, Xếp nhanh, Quản lý nhãn, Cài đặt, Lưu và đồng bộ |
| Lịch | 57 / 81 | Hộp của từng việc, Thêm việc, Dời việc, Xếp giờ, Xếp nhanh, Chưa xếp giờ |
| Mục tiêu | 14 / 55 | Mục tiêu mới, Sửa, Hỏi xóa, Xếp vào Lịch, Sửa việc |
| Thói quen | 34 / 36 | Thói quen mới, Sửa, Hỏi xóa, Giờ nhắc, Lọc theo nhãn |
| Tập trung | 44 / 44 | Việc hiện tại, Âm thanh nền, Tùy chọn, Phiên hôm nay, Hạng, Ghi nhanh |
| Xếp hạng | 24 / 24 | Tên của bạn, Cách tính, hồ sơ từng người, Rời bảng |
| Nhìn lại, Nhật ký, Góp ý | 44 / 46 | Lọc tâm trạng, Có gì mới |
| Tất cả (máy tính chuyển về Hôm nay) | 29 / 48 | Cài Nhịp, Cài đặt, Báo lỗi gấp |
| Trợ lý | 9 / 9 | Điều đã nhớ, Cách nhắn hiệu quả |
| Phòng học | 48 / 44 | Đổi nhân vật, thẻ từng người, Mời bạn, Việc hiện tại |

Trạng thái đã xem: thường và mở hộp (tất cả); rê chuột (13 trang, mỗi kiểu nút một lần); bàn phím (13 trang); khóa, trống, lỗi nhập và chữ dài (form việc, thói quen, mục tiêu, giờ tập trung); trang trống (5 trang). Nhấn giữ dùng chung một hiệu ứng cho cả app nên chỉ xem vài nút. Màn 300, 360 và máy tính phóng to chỉ xem trang, không mở từng hộp.

Kịch bản đã đạt: nhập trống, tên 560 chữ, emoji, giờ vượt 24:00, bấm đúp nút tạo và nút hoàn tác, đóng form gõ dở bằng bốn cách, Back lồng nhau, mất mạng vẫn thêm được việc, tải lại giữa phiên tập trung, qua nửa đêm, dữ liệu hỏng, hai tab cùng lúc, bàn phím ảo, xoay máy, 112 việc cùng 25 thói quen và 20 mục tiêu.

**Chưa xem được:** đăng nhập Google thật, gửi góp ý và Trợ lý trả lời thật (không dùng tài khoản thật), thông báo của điện thoại, nút đang tải khi mạng chậm (chỉ có trong mẫu), trình đọc màn hình, Safari, và máy thật vì A25 không cắm.

## Sửa mẫu theo góp ý, bản 2

- Hôm nay, cả điện thoại và máy tính: dưới thuyền chỉ còn giờ, riêng việc sắp tới có tên. Tên cả bốn việc thì rối và lặp với dòng chữ lớn.
- Thuyền đã lỡ giữ buồm, chỉ mờ hơn. Thuyền không buồm trông như hỏng.
- Mục tiêu: giữ thanh tiến độ, bỏ thuyền vì thuyền đã có ở nhiều trang.
- Bỏ hiệu ứng số lăn: xong việc đã có hoa rơi và thông báo, thêm nữa là thừa.

## Đã vào app sau khi duyệt

**Hôm nay**
- Điện thoại: dưới thuyền chỉ có giờ. Việc lỡ ghi "Lỡ 14:00", việc còn dưới 1 tiếng ghi "10 phút nữa" kèm tên một dòng. Máy tính giữ tên dưới cả bốn thuyền.
- Thuyền lỡ giữ buồm, mờ hơn; chọn vào thì rõ lại. Câu lớn nói thẳng "Hai việc đã lỡ, hai việc sắp tới."
- Bỏ thẻ "Mỗi chiếc thuyền là một việc" và nút "Cài app" ở đầu trang. Người mới vẫn thấy gợn nước chỉ chỗ chạm.

**Nút, form, hộp**
- Nút khóa nói còn thiếu gì; bấm vào thì con trỏ tới ô cần điền và ô lắc nhẹ một lần.
- Nút đang chạy giữ bề rộng và gợn sóng ở đáy. Không làm dấu tích tự vẽ khi xong: các hộp này đóng hoặc đổi sang lời cảm ơn ngay, dấu tích không kịp thấy.
- Hộp chỉ để xem hoặc chọn bỏ nút Đóng, Hủy, Xong thừa. Nút nguy hiểm là chữ san hô nằm bên phải. Hộp Trùng giờ giữ "Hủy, để như cũ" vì câu đó nói rõ kết quả.
- Báo lỗi gấp: ô nhập có tên, câu lỗi nằm ngay dưới ô.
- Lời báo hỏng có dấu san hô, cả trong Cài đặt. Lưu ảnh và đồng bộ hỏng có nút Thử lại.
- Thanh tiến độ mục tiêu chạy êm tới mức mới.

**Phông chữ** nằm ở `public/chu/`, không còn gọi Google. Tắt mạng rồi mở lại, Newsreader và DM Sans vẫn lên đủ.

**Số đo** trên laptop: Hôm nay giữ 144 khung/giây ở 1440 và 390, kể cả khi CPU chậm 4 lần. Chưa đo điện thoại thật.

## Khép ngày đã vào app (27/12, commit 047ab7a)

- Mời từ 21:00 khi không còn việc sắp tới; còn việc sắp tới thì đợi tới 22:00. Hết việc sớm thì nút "Khép ngày" có ngay ở màn hết việc.
- Bước 1: từng việc chọn Sang mai, Để sau, Đã làm; có dời hết một lần và "Để nguyên, tiếp tục". Hoàn tác thì việc hiện lại đúng chỗ.
- Bước 2: cảm xúc và một điều vui, lưu thẳng vào Nhật ký; phần đã viết trước đó (kể cả nháp) được giữ.
- Bước 3: đèn bay lên, bảy đêm gần nhất (đêm nào có nhật ký thì sáng), việc đầu tiên của ngày mai. Không đếm chuỗi đêm.
- Mã: `src/pages/today/KhepNgay.tsx`, `khep-ngay.css`; đèn ở `xepKhep` trong `src/components/ho/engine.ts`.
- Kiểm: 1758 test đạt, 2 bỏ qua; bấm hết luồng ở 1440, 1024, 390, 320, không tràn, không lỗi. Chưa đo độ mượt, chưa thử điện thoại thật.
- Biết trước: từ ba việc còn lại trở lên trên điện thoại, thẻ ở bước 1 che mất đèn; sang bước 2 mới thấy.

## Dáng lồng đèn mới, chờ chọn

Ba dáng dựng bằng cùng quy trình với đèn cũ và lắp vào hồ thật: hoa đào năm cánh, đèn giấy tròn, lồng đèn lụa. Ảnh và nguồn ở `reports/ben-ho-chieu/ngay/den-moi-27-12/`. Chọn xong thì thay `public/ho/vat.webp`, hai ảnh `khep-*.webp`, đèn ở form và cảnh báo khác có vẽ đèn cũ.

Người dùng thấy hoa đào khó nhìn và vô lý trên mặt nước. Thử tiếp thuyền gỗ chở lồng đèn, ảnh `thuyen-*.jpg`: A đèn ở giữa thuyền (đề xuất: đèn to, rõ nhất trên điện thoại), B đèn treo cần tre. Chờ chọn. Khi đưa vào app nên giảm độ mờ của việc đã lỡ, vì chiếc nằm trên vệt trăng còn nhạt.

Người dùng gửi ảnh mẫu hoa đăng hổ phách vẽ hoa và chọn hướng này, yêu cầu hòa vào dòng sông. Đã vào mã ở nhánh (chưa gộp main): hình dựng bằng `den_bl.py` (dáng `s`), `ghep.py`, `hinh_app.py`; `shaders.ts` thêm ánh nến lung linh trên nước, bóng gập theo đáy hoa, chân hoa ướt, gợn sóng bắt sáng, chiếc xa lẫn vào sương; việc lỡ mờ ít hơn (0,38 xuống 0,25). Test 1758 đạt; 144 khung/giây ở 1440 và ở 390 với CPU chậm 4 lần, bằng bản cũ. Chưa thử điện thoại thật; hình trong widget Android chưa dựng lại.

## Căn nhà bên hồ (mẫu, chưa vào app)
Người dùng thấy căn nhà không có ý nghĩa, muốn thử vật mới. Mẫu nhà thủy tạ ở `ben-ho-chieu/ngay/thuy-ta-27-12/` (`index.html` bấm thử; `nguon/thuy_ta.py` dựng, `nguon/lap.py` ghép vào tranh): đèn góc trái, góc phải, trong nhà sáng dần theo việc đã xong. Mới có cảnh đêm và ngày; nếu duyệt còn bình minh, hoàng hôn, mưa, bản 900, tranh ở các chỗ khác dùng căn nhà, và nối mức sáng vào `uCua`. Ý khác đã nêu: cây cổ thụ treo đèn, cầu ngói, xóm nhỏ.

**Đã duyệt và vào mã ở nhánh** (chưa gộp main): người dùng chọn thủy tạ, đèn sáng đủ mọi lúc thay vì sáng dần. Thay ở `public/ho` (năm cảnh, `mat-na-3.webp`) và `public/canh` (nền trang khác, phòng học); gỡ `sangNha`, `uCua` và khói bếp. `lap.py`, `lap_canh.py` cần tranh còn căn nhà cũ làm đầu vào, lấy từ commit `b2f9fd2`. Test 1757 đạt, 144 khung/giây. Còn căn nhà cũ: hình widget Android, ảnh giới thiệu cài app (`public/cai`), ảnh chia sẻ liên kết.
