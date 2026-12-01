# Đánh giá UX theo thao tác, 01/12/2026

Câu hỏi: Nhịp còn thiếu hoặc làm chưa tốt thao tác nào mà người dùng app việc và lịch hay làm?

## Cách kiểm và giới hạn

- Bản dev cục bộ trên nhánh `fix/moi-nhap-du-lieu-khach`, chế độ khách, dữ liệu mẫu, giờ cố định 01/12/2026 10:30.
- Desktop 1440×900 và mobile giả lập 375×812. **Chưa thử trên điện thoại thật.** Giữ-rồi-kéo được thử bằng sự kiện chạm giả lập và đối chiếu mã (lịch mobile không có bộ xử lý chạm hay kéo).
- Chưa thử lại: luồng đăng nhập, Trợ lý với mô hình thật, Cài đặt, màn chào, trang Gói.
- Ba lượt đánh giá trước (`reports/critique-2026-11-29/`) tập trung vào thẩm mỹ, tương phản, chuyển động, tiếp cận. Phần đã đọc không nêu việc không sửa được việc.

Nhãn bằng chứng: **[thử]** thấy khi dùng trên trình duyệt; **[mã]** kết luận từ mã.

## A. Chặn người dùng thử (nên sửa trước khi mời người dùng)

| # | Vấn đề | Bằng chứng |
|---|---|---|
| A1 | **Không sửa được việc đã tạo.** Không có chỗ sửa tên, hạn chót, độ gấp. Thời lượng chỉ đổi được bằng kéo mép trên lịch desktop. Việc thường trên mobile không đổi được ngày giờ cụ thể: phải bỏ giờ rồi bấm "+ Xếp", app tự chọn giờ trống. Nhãn chỉ đổi được ở Hộp việc. Chuỗi lặp có ô đổi ngày giờ riêng. Trợ lý sửa được (`propose_update_task`) nhưng tốn lượt. | [thử] hộp chi tiết lịch desktop 0 ô nhập, 4 nút; bấm đúp không mở sửa; sheet mobile 3 nút. [mã] rà mọi lời gọi `patchTask`/`updateTask`/`placeTask`. Ảnh 1, 4 |
| A2 | **Mobile: việc "Để sau" biến mất.** Hộp việc chỉ lọc `status === 'inbox'`, không có màn nào liệt kê việc Để sau. Tìm nhanh vẫn thấy, bấm vào thì tới Hộp việc và không thấy việc đó. | [thử] + [mã] `src/mobile/MobileInbox.tsx:39` |
| A3 | **Mobile, xem tháng: chỉ đi tới được.** Bấm tiêu đề: Thg 12 → 1 → 2 → 3. Không có nút lùi. | [thử] `MobileCalendar.tsx:112`. Ảnh 2 |
| A4 | **Mobile, 3 ngày: việc trùng giờ chồng khít**, việc dưới gần như mất. Chế độ Ngày có chia làn, 3 ngày thì không. | [thử] `MobileCalendar.tsx:320-360`. Ảnh 3 |
| A5 | **Thêm nhanh hiểu sai** (hôm nay là thứ 3, 01/12). "Đi khám răng 9h30 thứ 6 tuần sau" → hạn **04/12** (đúng ra 11/12), tên còn "tuần sau". "Tập gym từ 17h30 đến 19h30 hôm nay" → tên "Tập gym từ đến 19h30", không có thời lượng. "Nộp báo cáo ngày 15/12" → tên "Nộp báo cáo ngày". "mỗi ngày", "cuối tuần" nằm lại trong tên. | [thử] gọi `parseQuickAdd` trực tiếp |
| A6 | **Tìm trên mobile phân biệt dấu** (gõ "on chuong" không ra "Ôn chương"); Ctrl K desktop thì không phân biệt. | [mã] `MobileShell.tsx:347` dùng `toLowerCase` |

## B. Kém hơn thói quen từ app khác

| # | Vấn đề | Bằng chứng |
|---|---|---|
| B1 | Mobile không giữ-rồi-kéo để dời, không kéo đổi thời lượng. | [thử] giả lập + [mã] |
| B2 | Mobile không vuốt ngang đổi ngày; chế độ Ngày không có nút tuần trước/sau. | [thử] + [mã] |
| B3 | Mobile tạo lịch: giờ chỉ chỉnh ±15 phút, thời lượng chỉ 15–90 phút, không quá 22:00. | [mã] `MobileCalendar.tsx:500-515` |
| B4 | Desktop: kéo để dời **có hoạt động**, nhưng tay nắm đổi thời lượng chỉ cao 8px và chỉ rõ khi rê chuột; không có menu chuột phải. | [thử] |
| B5 | Lịch tháng (desktop và mobile) không hiện tên việc trong ô, không kéo việc giữa các ngày. | [thử] + [mã] `MonthView.tsx`. Ảnh 5 |
| B6 | Giờ gõ trong thêm nhanh được hiểu là giờ **hạn chót**, việc vào Hộp việc chứ không lên lịch. Mobile có lựa chọn Hẹn giờ. | [thử] bộ đọc câu |
| B7 | Tìm kiếm bỏ qua việc đã xong; không thấy danh sách việc đã xong của các ngày trước. | [mã] |
| B8 | Mobile: khối việc ở chế độ Ngày là `div` không focus được bằng bàn phím hay trình đọc. | [thử] |

## C. Chưa có (cân nhắc, đừng thêm hết)

Ghi chú cho việc; việc con (checklist); nhắc riêng từng việc; tạo việc lặp từ Hộp việc hoặc thêm nhanh; chọn nhiều việc để sửa; thêm bằng giọng nói; đồng bộ Google Calendar hai chiều (hiện chỉ đọc giờ bận, đang ở preview).

> **Cảnh báo trước khi thêm trường mới (ghi chú, việc con):** `appDataSchema` dùng `z.object`, mặc định **bỏ khóa lạ**. Một máy còn bản cũ kéo dữ liệu về rồi ghi lại sẽ **xóa trường mới** trên đám mây. Phải phát hành trước một bản giữ được trường lạ (hoặc chặn bản cũ ghi) rồi mới thêm trường. [mã] `src/store/types.ts`, `src/lib/cloudSync.ts`

## So với app khác

Chỉ tra nhanh, nguồn chủ yếu cũ; kiểm lại trong app của họ trước khi đưa vào quảng bá.

- Google Calendar mobile: giữ rồi kéo để dời ở chế độ ngày, 3 ngày, tuần ([9to5Google, 2017](https://9to5google.com/2017/07/19/google-calendar-android-quick-time-edit-gesture/)).
- Todoist: thêm nhanh hiểu ngày và lịch lặp bằng lời, có ô mô tả ([ngày giờ](https://todoist.com/help/articles/205325931), [Quick Add](https://todoist.com/help/articles/115001745265)). Hỗ trợ theo ngôn ngữ; không suy ra là hiểu tiếng Việt.
- TickTick: giữ rồi kéo việc vào lịch để đặt ngày ([blog 2018](https://blog.ticktick.com/2018/08/10/arrangetasks4ios/)).
- Các mục khác ở B và C dựa trên hiểu biết chung về app việc cần làm, chưa tra nguồn.

## Có cần repo impeccable không?

- **Không cần cài thêm.** Skill đã ở `.agents/skills/impeccable`, engine 0.1.31 đã có trên máy, các lượt critique trước đã dùng.
- README mô tả điểm mạnh là chất lượng giao diện: critique theo heuristic, audit tiếp cận/hiệu năng/responsive, và 62 luật detector. **Không thấy README nói nó tìm chức năng còn thiếu hay thử kéo thả.**
- Dùng **sau khi làm xong** từng đợt: `critique`, `adapt` (mobile), `harden`.
- Lưu ý theo [README](https://github.com/pbakaus/impeccable): telemetry bật mặc định (`DO_NOT_TRACK=1` để tắt); engine tự tải; hook đã cài có thể tự chạy; nút Apply của chế độ live có thể chạy CLI `claude`/`codex` **với kiểm tra quyền và sandbox tắt** trừ khi đặt `IMPECCABLE_LIVE_COPY_AGENT=chat` hoặc `off`. Khuyên không dùng chế độ live. Đợt này không chạy công cụ.

## Lộ trình đề xuất

**Đợt 1, trước khi mời người dùng thử**
1. Một **trình sửa việc dùng chung** (tên, ngày, giờ, thời lượng, hạn chót, nhãn, gấp, xong), mở từ mọi nơi: bảng nổi trên desktop, bảng trượt trên mobile. Dùng các trường đã có, không đổi database. (A1, B3 phần chọn giờ)
2. Mục "Để sau" trên mobile. (A2)
3. Lịch mobile: lùi/tới tháng và tuần, vuốt đổi ngày, chia làn 3 ngày. (A3, A4, B2)
4. Sửa bộ đọc câu theo các ví dụ ở A5, có test; tìm không dấu trên mobile. (A5, A6)

**Đợt 2, để cạnh tranh**
5. Giữ rồi kéo và đổi thời lượng trên mobile; tay nắm lớn hơn và menu chuột phải trên desktop. (B1, B4)
6. Lịch tháng hiện tên việc và kéo được; khu vườn giữ làm lớp phụ hoặc chế độ riêng (cần chủ dự án chọn vì đây là bản sắc). (B5)
7. Tìm cả việc đã xong và trang "Đã xong". (B7)

**Đợt 3, sau khi có góp ý thật**
8. Ghi chú, việc con (làm bước tương thích dữ liệu trước), nhắc riêng từng việc.

Điểm khác biệt nên giữ: khu vườn và Trợ lý đề xuất rồi người dùng duyệt. Đợt 1 là để thao tác cơ bản không làm người dùng bỏ đi trước khi thấy phần đó.
