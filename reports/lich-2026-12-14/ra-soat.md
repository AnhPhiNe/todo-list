# Lịch · Rà soát và đề xuất (bước 1–2)

Ngày 14/12/2026. Đọc code `src/pages/LichPage.tsx`, `src/pages/lich/*`, `lich.css`, `src/mobile/MobileCalendar.tsx`, `src/mobile/calendar/useTouchSchedule.ts`, `src/lib/calendar.ts`, `schedule.ts`, `autoplan.ts`, `src/store/repeat.ts`, `src/components/RepeatPicker.tsx`, `docs/ke-hoach-hoan-thien-nhip.md`. Chỉ đọc code, chưa chạy app, chưa thử với người dùng thật.

## Hiện có

| Chức năng | Desktop | Mobile |
|---|---|---|
| Chế độ xem | Ngày, 7 ngày, Tháng (`?v=d/w/m`, mặc định 7 ngày) `LichPage.tsx:114` | Ngày, 3 ngày, Tháng (mặc định Ngày) `MobileCalendar.tsx:98,342` |
| Tạo việc | Nút Thêm việc, phím N (giờ trống kế tiếp), bấm ô trống, kéo chọn khoảng, nhấp đôi; hộp thoại `CalendarQuickAdd` | Nút +, chạm ô trống mở bảng trượt, cùng `CalendarQuickAdd` |
| Kéo thả, đổi thời lượng | Kéo khối, kéo mép dưới (`.rz` cao 7 px), kéo từ khay vào lưới, kéo ra khay hoặc Hộp việc, kéo sang ngày trong Tháng; bước 15 phút | Giữ 280 ms rồi kéo, kéo mép đáy, rung 10 ms, tự cuộn khi kéo sát mép; phím mũi tên đổi thời lượng ±15 phút `:571` |
| Khay "Chưa xếp giờ" | Cột bên trái (7 ngày), thẻ bên phải (Ngày), nút "Xếp giờ" mở hộp chọn giờ; dải "Chưa có giờ" cho việc có ngày | Bảng trượt từ nút "Chưa xếp giờ (n)", mỗi dòng có nút Xếp giờ; thanh "Chưa có giờ hôm nay" |
| Trùng lịch | Huy hiệu "! Trùng giờ", chấm `!` ở 7 ngày, dải "Có N việc trùng giờ · Xem & dời" (chế độ Ngày), nút "Dời vào giờ trống" trong chi tiết. Cả giờ bận Google | Chỉ nhắc trong toast sau khi dời hoặc đổi thời lượng ("· trùng với …") `:180,196`. Không có dấu trên khối |
| Việc lặp | Chi tiết có "Dời lịch lặp": Chỉ buổi này / Từ buổi này trở đi, có xem trước và liệt kê buổi trùng (`RepeatPicker.tsx:343`); Dừng lặp; không đưa về Hộp việc | Cùng `MoveRepeatEditor`; Dừng lặp; nút xóa đổi thành "Bỏ qua kỳ này". Kéo thả buổi lặp: desktop mở chi tiết với ngày giờ mới điền sẵn (`commitMove :258`); mobile chưa rõ (`:170` vá thẳng) |
| Dời việc lỡ | Chi tiết việc quá ngày có "Dời vào hôm nay" (giờ trống đủ thời lượng); "Dời ngày mai" 1 chạm; "Dời vào giờ trống" | "Dời mai" 1 chạm; chưa thấy nút dời việc lỡ vào hôm nay (chưa rõ) |
| Hoàn tác | Toast 5 giây có nút, Ctrl/Cmd+Z toàn app (`Layout.tsx:54`), kho giữ 30 bước | Toast 5 giây có nút, không có phím |
| Phím tắt | N thêm, E sửa, Delete xóa, Esc đóng, Enter mở chi tiết, menu chuột phải có mũi tên | Không có (trừ mũi tên đổi thời lượng khi focus) |
| Khung giờ | Lưới 0–24 h (`GRID_START=0`), 72 px/giờ (7 ngày), 84 px/giờ (Ngày); cuộn tới giờ hiện tại, hoặc 9 h nếu trước 7 h | Lưới 0–24 h, 84 px/giờ (Ngày), 68 px/giờ (3 ngày) |
| Đầu tuần | Thứ hai (`WEEKDAY_SHORT` T2–CN), tuần T2–CN | Thứ hai (`startOfWeek`); 3 ngày là cửa sổ trượt quanh ngày chọn, không theo tuần |
| Mở tập trung từ khối | Nút trong khối, chi tiết, menu chuột phải, thẻ "Tiếp theo" (`startFocus :394`) | Nút "Tập trung" trong chi tiết |
| Thói quen, cây | Cây (`Plant`) ở ô Tháng theo tỉ lệ xong; thói quen hiện là khối nhắc (`habitId`), không kéo ra khay được | Cây ở ô Tháng; khối thói quen cùng cơ chế (chưa rõ nhận diện riêng) |
| Nút Nhịp xếp giúp | Hỏi Trợ lý, có đường lui "Xếp nhanh (không cần Trợ lý)" chạy `autoPlan` | Hỏi Trợ lý ("Xem giúp lịch hôm nay…"), không thấy đường lui không-Trợ-lý |
| Trạng thái trống | "Mọi việc đã có giờ. Tuyệt!" (khay), "Ngày trống. Mở ngày này để kéo việc vào." (Tháng) | Có (chưa kiểm câu chữ từng chỗ) |
| Khác | Lọc ẩn theo nhãn, thanh phân bổ thời gian theo nhãn, tooltip khi rê, lịch bận Google | Dải 7 ngày để chọn ngày, Tháng + danh sách ngày |

## Đối chiếu với kế hoạch

| Hạng mục | Trạng thái | Ghi chú |
|---|---|---|
| Từ việc chưa xếp giờ đến khung trống | Một phần | Có khay, nút Xếp giờ, kéo thả, `freeStartOptions`/`smartSlotOptions`. Chưa có hiện khung trống ngay trên lưới (`slotsOn` chỉ dùng cho dòng "còn trống" ở Tháng, `LichPage.tsx:1189`); chưa có "việc này vừa khung nào" |
| Xử lý lịch chồng, báo trùng trước khi áp dụng | Một phần | Việc thường: kéo thả áp dụng ngay, chỉ báo sau (desktop huy hiệu, mobile toast). Việc lặp dời "từ buổi này": có báo trùng trước khi lưu. Bản xem trước khi kéo không tô đỏ khi đè (chưa thấy `clash` trong preview) |
| Lặp: sửa một lần vs cả chuỗi | Một phần | Dời có chọn phạm vi và xem trước. Đổi nhãn, thời lượng, xóa, bỏ giờ ở chi tiết lặp: phạm vi chưa rõ (`Popover.tsx:352+`); mobile xóa = "Bỏ qua kỳ này" |
| Dời và hoàn tác | Một phần | Hoàn tác có (toast + Ctrl+Z). Toast 5 giây, kho 30 bước. Mobile không có nút khi toast tắt. Chưa có "trả về chưa xếp giờ nhưng giữ hạn" nút riêng cho việc lỡ trên mobile |
| Đường thay thế cho kéo thả | Một phần | Desktop: menu, chi tiết, "Dời ngày mai", "Dời vào giờ trống", chọn giờ trong hộp thoại. Không có phím mũi tên dời giờ/ngày khối đang chọn. Mobile: mũi tên chỉ đổi thời lượng; dời giờ cần giữ rồi kéo, đường khác là Sửa việc |
| Thống nhất đầu tuần, ngày, thời lượng | Một phần | Thứ hai thống nhất. Tên chế độ khác nhau ("7 ngày" vs "3 ngày"), nhãn nút khác nhau (xem ma sát 2). Định dạng giờ `fmtClock` dùng chung; tháng mobile "Thg 12" vs desktop dùng `rangeLabel` (chưa đối chiếu) |
| Chung quy tắc việc hiện tại/tiếp theo với Hôm nay | Chưa có | "Tiếp theo" ở Lịch tính `start > now && !done` (`LichPage.tsx:811`), không dùng `isLiveAt`/`isPastAt` trong `src/lib/nextUp.ts`; việc đang diễn ra không hiện. Mobile chưa thấy thẻ này |
| Nhịp vừa đủ (cảnh báo quá tải) | Chưa có | Có tổng "Đã xếp / còn trống" ở Tháng, thanh phân bổ ở Ngày; không có cảnh báo khi ngày vượt sức, không so với thời gian rảnh |
| Nền yên tĩnh, dễ đọc | Một phần | Nền Bên hồ chiều có `dsky` gradient và cây. Chữ khối 12 px, nhãn giờ nhỏ; chưa đo tương phản (chưa rõ) |

## Ma sát đã thấy

1. Dưới 44 px (desktop có cảm ứng): nút trước/sau 34 px, chip nhãn 31 px, "Xếp giờ" 26 px, `ut-chip` ~22 px, tay nắm đổi thời lượng cao 7 px (`lich.css:18,39,69,86,170`). Mobile tốt hơn (nút 44 px) nhưng ô Tháng cao 52 px và khối ngắn tối thiểu 46 px.
2. Tên khác nhau giữa hai nền tảng: "7 ngày" / "3 ngày"; "Dời ngày mai" / "Dời mai"; "Nhân bản" / "Nhân bản sang ngày mai"; "Về hôm nay" / biểu tượng quay lại; "Chưa xếp giờ" (có) / "Chưa có giờ" (dải); nút `Trước, Sau` / `Lùi, Tới`.
3. Nút "Xếp giờ" trong khay chỉ hiện khi rê chuột (opacity 0), chỉ lộ ra ở `@media (hover:none)`. Tay nắm đổi thời lượng và nút hoàn thành/tập trung trong khối cũng chỉ thấy khi rê.
4. Kéo thả không báo trùng trước: người dùng chỉ biết sau khi thả. Mobile chỉ là một dòng toast 5 giây, khối không có dấu trùng, chi tiết mobile không có dòng "Trùng với …" (chỉ desktop có `Popover.tsx:325`).
5. Hoàn tác phụ thuộc toast 5 giây; sau đó mobile không còn đường nào (không có phím, không có "Hoàn tác" trong menu).
6. Không có đường bàn phím để dời khối (chỉ N, E, Delete, Esc). Dời bằng kéo thì người dùng bàn phím và trình đọc màn hình phải đi qua hộp thoại Sửa. Việc lặp dời bằng kéo lại mở chi tiết (bất ngờ so với việc thường).
7. Lưới 24 giờ 84 px/giờ = 2016 px, cuộn dọc dài; giờ ngoài 6–22 h hiếm dùng nhưng chiếm chỗ. Không có thu gọn giờ đêm.
8. Một nơi rải nhiều logic xếp: `slotsOn`, `nextFreeStart`, `autoPlan`, `freeStartOptions` đều có, nhưng khung trống không được vẽ lên lưới, người dùng phải đoán chỗ trống.
9. Mobile thiếu "Dời việc lỡ vào hôm nay" và "Xếp nhanh không cần Trợ lý" (đường lui khi hết lượt, desktop có).
10. Hiệu năng: `LichPage.tsx` 1445 dòng, `MobileCalendar.tsx` 1274 dòng; `eventsOn`, `allOn`, `blockedOn` tính lại mỗi lần render và gọi lặp theo ngày (7 cột + dải). Handler kéo thả gắn `document` và `st.current` đổi mỗi render. Chưa đo, chỉ là nghi vấn.
11. Việc lặp: kéo khối lặp mở chi tiết, kéo ra khay bị chặn (`canUnplace` bỏ `repeatSeriesId` và `habitId`) mà không giải thích.
12. Cây ở Tháng (`Plant`) là chi tiết đẹp nhưng `aria-hidden`, tiến độ ngày chỉ có ở số liệu trong ô.

## Dữ liệu

| Trường `Task` (`src/store/types.ts:105`) | Lịch dùng để |
|---|---|
| `status` (inbox, scheduled, done, later) | Khay = inbox hoặc scheduled không giờ; lưới = scheduled/done có giờ |
| `date`, `start` (phút từ 0 h), `duration` | Vị trí, độ dài khối, `clashes`, `freeSlots`; `start` thiếu = "chưa có giờ" |
| `labelId` | Màu, lọc ẩn, thanh phân bổ |
| `repeatSeriesId`, `repeatOn`, `taskSeries` | Buổi lặp, dời "từ buổi này", dừng, bỏ qua kỳ |
| `habitId` | Khối thói quen, không kéo ra khay |
| `due`, `dueTime`, `urgent` | Chỉ hiện ở khay ("Hạn …", "Quá hạn") và hộp sửa; không dùng khi xếp hay cảnh báo |
| `moves` | Có đếm số lần dời; Lịch chưa dùng để gợi ý |
| `note`, `links`, `subtasks`, `remindBefore` | Biểu tượng, chi tiết, nhắc |
| Giờ bận Google (`useGoogleBusy`) | Tính trùng và khung trống |

Thiếu cho các hạng mục kế hoạch:
- Không có trường lưu giờ gốc để "trả về chưa xếp giờ nhưng giữ hạn"; hạn chót vẫn giữ nhờ `due`, nên chỉ cần bảo đảm thao tác không xóa `due` (chưa rõ ở mọi đường, cần kiểm thử).
- Không có nơi lưu giờ làm việc hay sức chứa mỗi ngày (cảnh báo quá tải cần một ngưỡng; hiện cố định 480–1320 trong `slotsOn`).
- Không có phạm vi sửa "một lần / cả chuỗi" cho nhãn, thời lượng, hoàn thành ngoài dời (`updateSeriesFrom` có ở store, giao diện chưa bật hết, chưa rõ).
- Chưa có cờ "đang làm" chung với Hôm nay; cần dùng `src/lib/nextUp.ts` thay vì tính riêng.

## Đề xuất cho mockup (bước 2, chờ chốt)

Lịch là trang làm việc, nên theo kiểu "Mặt hồ" của Hộp việc: dải chân trời nhỏ đổi theo giờ, lưới mảnh, khối việc bo tròn theo màu nhãn, nút và pill chung `mat-ho.css`. Giữ cây ở chế độ Tháng.

| # | Đề xuất | Giải quyết |
|---|---|---|
| 1 | Khung trống hiện trên lưới như mặt nước lặng. Bấm vào thì hiện "Có 45 phút · 3 việc vừa" từ Hộp việc, chọn là xếp | Ma sát 8, kế hoạch "từ việc chưa xếp giờ đến khung trống" |
| 2 | Báo trùng ngay khi đang kéo: bóng khối đổi màu san hô kèm "Đè lên Đi bộ ven hồ". Thả xong hỏi: đẩy việc sau xuống, hay giữ cả hai | Ma sát 4 |
| 3 | Nhịp vừa đủ: mực nước nhỏ ở đầu mỗi cột ngày, vượt ngưỡng thì đổi màu và gợi ý dời bớt (dùng chung luật "Nhẹ bớt" của Hôm nay) | Kế hoạch: cảnh báo quá tải |
| 4 | Thu giờ đêm: mặc định 6–23 h, hai đầu gập thành dải mỏng, bấm để mở | Ma sát 7 |
| 5 | Dời không cần kéo: chọn khối rồi phím mũi tên (↑↓ 15 phút, ←→ ngày). Mobile có nút "Dời" mở bảng: +15 phút, giờ trống kế tiếp, mai, chọn giờ | Ma sát 6, kế hoạch "đường thay thế kéo thả" |
| 6 | Việc lặp: mọi thay đổi (giờ, nhãn, thời lượng, xóa) đều hỏi "Chỉ buổi này / Từ buổi này", kéo việc lặp không bật chi tiết bất ngờ | Ma sát 11, kế hoạch lặp |
| 7 | Hoàn tác bền: sau mỗi thay đổi có nút Hoàn tác ở đầu trang đến khi làm thao tác khác; mobile thêm vào menu ⋯ | Ma sát 5 |
| 8 | "Đang diễn ra / Tiếp theo" dùng chung `nextUp` với Hôm nay; vạch "bây giờ" là đường chân trời có mặt trời nhỏ | Kế hoạch: chung quy tắc với Hôm nay |
| 9 | Thống nhất chữ: Ngày · Tuần · Tháng (mobile Ngày · 3 ngày · Tháng), "Dời sang mai", "Trước / Sau" | Ma sát 2 |
| 10 | Vùng chạm ≥ 44 px, không còn nút chỉ hiện khi rê chuột | Ma sát 1, 3 |
| 11 | Mobile bổ sung "Dời việc lỡ vào hôm nay" và "Xếp nhanh không cần Trợ lý" | Ma sát 9 |

Trạng thái sẽ vẽ: ngày bình thường, ngày trống, ngày quá tải, trùng giờ, việc bị lỡ, đang kéo, tuần, tháng; desktop 1440 và mobile 390.

Cần thêm dữ liệu khi tích hợp: ngưỡng sức chứa mỗi ngày (mặc định 8 giờ, chỉnh trong Cài đặt). Ngoài phạm vi: lịch Google giữ như hiện tại, không đổi luật lặp.
