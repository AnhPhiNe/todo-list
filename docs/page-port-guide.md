# Hướng dẫn chuyển một trang mockup sang app Nhịp

Đọc hết file này trước khi viết code. Nó gom những gì đã học khi làm Hôm nay, Hộp việc và Lịch.

## 1. Bối cảnh

- App: React 19, Vite, TypeScript, React Router, Zustand, Zod, Vitest. Nhánh làm việc: `app/v2`.
- Mockup (đã duyệt, là bản thiết kế chuẩn) nằm ở `mockups/`. Ảnh bản cuối để so: `mockups/anh/ban-cuoi/<trang>.png`.
- Hình dạng và chữ trên màn hình phải giống mockup. Hành vi lấy từ JS trong mockup, nhưng viết lại sạch bằng React, không chép nguyên.
- Giao diện, thông báo, nhãn đều bằng tiếng Việt, ngắn gọn, ít chữ.
- Các trang đã làm xong để tham khảo cách làm: `src/pages/InboxPage.tsx` (+ `hop-viec.css`), `src/pages/LichPage.tsx` (+ `lich/`, `lich.css`).

## 2. Lệnh

```
npx tsc -b            # kiểm tra kiểu, phải sạch
npx vitest run        # test, phải đạt hết
npx vite --port <số>  # chạy thử, mỗi agent dùng một cổng riêng
```

Xem trong trình duyệt: mở `http://127.0.0.1:<cổng>/<đường-dẫn>?t=870&d=2026-11-22&reset=1` (cửa sổ 1440x900). `?d=` ghim ngày, `?t=` ghim giờ (phút từ 0h), `?reset=1` nạp lại dữ liệu mẫu. Cả ba chỉ có tác dụng ở bản chạy thử. Sau khi thử, xóa `localStorage` (các khóa bắt đầu bằng `nhip`).

## 3. Kho dữ liệu (src/store)

- `useStore` (Zustand). Dữ liệu ở `useStore(s => s.data)`: `labels`, `tasks`, `habits`, `goals`, `focus`, `journal`, `settings`. Kiểu và schema ở `src/store/types.ts`.
- Mọi thay đổi muốn có Hoàn tác phải đi qua `change(message, (d) => newData)`. Nó tự lưu bản cũ vào lịch sử (Ctrl+Z hoàn tác 30 bước) và hiện thông báo có nút Hoàn tác.
- `say(message)` chỉ hiện thông báo. `updateTask`, `toggleHabit` thay đổi lặng lẽ (không hoàn tác được), chỉ dùng khi thật sự cần.
- Logic kho dành riêng cho trang của bạn đặt trong file mới `src/store/<tên-trang>.ts` (hàm nhận hoặc gọi `useStore.getState()`), không thêm vào `store.ts`.
- Đồng hồ: dùng `useClock()` (src/lib/useClock.ts) trong component để ngày giờ tự cập nhật. Không gọi `today()`/`nowMinutes()` một lần rồi giữ. Ngày là chuỗi `YYYY-MM-DD`, giờ trong ngày là số phút từ 0h (xem `src/lib/time.ts`).
- Dữ liệu mẫu ở `src/store/seed.ts`. Nếu trang cần thêm dữ liệu mẫu, thêm trong chính file đó theo kiểu hiện có (hàm `rnd` giả ngẫu nhiên cố định) và báo trong báo cáo.

## 4. Quy trình chuyển một trang

1. Đọc kỹ HTML, CSS, JS của mockup.
2. CSS: lấy khối `<style>` của mockup, lưu tạm rồi chạy
   `python scripts/scope-css.py <vào.css> src/pages/<trang>.css pg-<trang>`
   để gắn tiền tố lớp trang, tránh đè CSS các trang khác. Bỏ các luật của thanh bên, nền, `html`, `body`, `*` (đã có trong `src/styles/khung.css`). Không sửa `khung.css`.
3. Gốc trang: `<div className="pg-<trang>" style={{display:'flex',flexDirection:'column',flex:1,minHeight:0}}>` với `PageHeader` (src/components/PageHeader.tsx). Cửa sổ nhỏ, menu nổi: dựng bằng `createPortal` vào `document.body`, bọc trong `<div className="pg-<trang>" style={{display:'contents'}}>` để vẫn ăn CSS đã gắn tiền tố.
4. Tên lớp CSS của khung (`.tx`, `.me`, `.sec`, `.chip`, `.b`, `.seg`, `.pop`...) có thể trùng. Nếu thấy phần tử bị kéo giãn hoặc sai kiểu, kiểm tra xem lớp có trùng với `khung.css` không.
5. Icon: dùng `<Icon name="..." />` với các tên có sẵn trong `src/components/icons.ts`. Cần icon mới thì khai báo ngay trong file trang của bạn (đừng sửa `icons.ts`).
6. Tách logic thuần (tính toán, định dạng, quy tắc) vào `src/lib/<tên>.ts` và viết test `*.test.ts` bên cạnh.

## 5. Quy tắc thao tác (bắt buộc)

Đọc `docs/ux-checklist.md`. Tóm tắt những điều hay sai:

- Gõ tiếng Việt: Enter trong ô nhập phải dùng `isRealEnter(e)` (src/lib/keys.ts), không dùng `e.key === 'Enter'` trực tiếp.
- Không dùng Backspace để xóa gì. Xóa phải có Hoàn tác (đi qua `change`).
- Bấm một lần không bao giờ tạo hoặc xóa gì; tạo bằng thao tác rõ ràng.
- Mọi thao tác chính dùng được bằng bàn phím; phần tử bấm được phải focus được (Tab) và Enter/Space kích hoạt.
- Có trạng thái trống: một biểu tượng, một câu, một nút.
- Không xếp trùng giờ. Việc cần giờ trống dùng `freeSlots`, `earliestStart` (src/lib/schedule.ts) hoặc `nextFreeStart` (src/lib/calendar.ts).
- Hạn mức hợp lý cho số người dùng nhập (thời lượng, số lượng), bỏ qua giá trị vô lý.
- Việc không được "biến mất": mọi trạng thái dữ liệu phải hiện ở ít nhất một nơi người dùng thấy và xử lý được.
- Tôn trọng giảm chuyển động (đã có luật chung trong `khung.css`).
- Phím tắt: nếu thêm, cập nhật `src/components/ShortcutsModal.tsx` là việc của người điều phối; ghi trong báo cáo.

## 6. Những việc KHÔNG được làm

Không sửa các file dùng chung sau (để các nhánh gộp được mà không đụng nhau). Cần thay đổi thì ghi trong báo cáo, người điều phối sẽ làm:

- `src/App.tsx`, `src/components/*` (Layout, Rail, CommandPalette...), `src/styles/khung.css`
- `src/store/store.ts`, `src/store/types.ts`, `src/store/seed.ts` (xem ngoại lệ về dữ liệu mẫu ở mục 3), `src/components/icons.ts`
- `docs/ux-checklist.md` (ghi các cải tiến UX của bạn trong báo cáo)
- `mockups/` (chỉ đọc)

Thay đổi schema (thêm trường mới) chỉ được thêm trường **tùy chọn**, và phải được người điều phối đồng ý trước; ghi rõ yêu cầu trong báo cáo thay vì sửa.

## 7. Cách kiểm tra trước khi báo xong

1. `npx tsc -b` sạch, `npx vitest run` đạt.
2. Mở trang trong trình duyệt ở 1440x900, so với ảnh bản cuối. Thử bằng chuột thật và bằng bàn phím: các thao tác chính, trạng thái trống, hoàn tác (Ctrl+Z), Esc, Tab.
3. Đọc lại diff của chính bạn như người rà: bộ gõ, đồng hồ không tự cập nhật, dữ liệu cũ trong sự kiện (closure), việc biến mất, thao tác nguy hiểm không hoàn tác được.
4. Xóa dữ liệu thử trong `localStorage`, dừng máy chủ thử.
5. Commit trên nhánh của bạn (thông điệp tiếng Việt, ngắn). Không push.

## 8. Mẫu báo cáo cuối

- Đã làm: danh sách ngắn.
- Chưa làm hoặc khác mockup: nêu rõ và lý do.
- Quyết định đã tự đưa ra.
- Thay đổi cần ở file dùng chung (nếu có).
- Cải tiến UX đã thêm (một dòng mỗi cái).
- Phím tắt đã thêm.
- Lỗi còn biết nhưng chưa sửa.
- Cách đã kiểm tra (test, trình duyệt).
