# Cảnh Hôm nay (src/pages/today)

`engine.ts`, `markup.ts` và `today.css` được chuyển cơ học từ bản mockup HTML “Quang cảnh” (tư liệu thiết kế, chỉ giữ trên máy, không có trong repo)
để giữ nguyên hình và chuyển động (bầu trời canvas, mặt trời kéo được, mây, hoa, bụi cây).

- Dữ liệu vào ra qua đối tượng `host` do `TodayPage.tsx` dựng (đọc việc đã xếp giờ hôm nay và thói quen từ kho chung,
  ghi lại trạng thái xong và tưới cây).
- Mọi bộ hẹn giờ, vòng vẽ và sự kiện cửa sổ đều dừng khi rời trang (`dispose`).
- `engine.ts` giữ phong cách mã gốc (có `// @ts-nocheck`). Khi cần sửa sâu, nên tách thành các hàm có kiểu
  (bầu trời, hoa, bụi cây, mây) thay vì vá tiếp.
- Bản chuyển được sinh bằng một script một lần; sau lần commit này, các file trong thư mục là nguồn chính.
