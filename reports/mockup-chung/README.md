# Mockup chung · dữ liệu mẫu

Mọi mockup của đợt làm lại giao diện (Bên hồ chiều) dùng chung [du-lieu-mau.js](du-lieu-mau.js), để một việc sửa ở Hộp việc trông giống hệt khi hiện ở Lịch, Hôm nay hay Mục tiêu.

- Định dạng giống `AppData` trong `src/store/types.ts`. Đã kiểm tra cả 8 tình huống với `appDataSchema` ngày 13/12/2026.
- Nhân vật: An, sinh viên năm cuối, ôn TOEIC và làm đồ án. Mốc giờ: Chủ nhật 13/12/2026, 17:45.
- Nhãn có thêm **Đồ án** ngoài 4 nhãn gốc. Mục tiêu "Hoàn thành đồ án tốt nghiệp" là ví dụ mục tiêu không cần con số đo, thay cho mục Dự án đã bỏ.

| Mã | Tình huống |
|---|---|
| `binh-thuong` | 6 việc có giờ, 2 đã xong, 1 đang làm lúc 17:45, 8 việc chưa xếp giờ |
| `trong` | Người dùng mới, chưa có gì |
| `it` | 2 việc trong Hộp việc, 1 việc tối nay |
| `day` | 50 việc chưa xếp giờ |
| `ten-dai` | Tên việc dài hai, ba dòng |
| `qua-han` | Việc lỡ giờ và quá hạn chót |
| `trung-gio` | Hai việc cùng 17:30–18:15 |
| `xong-het` | Mọi việc đã xong, 21:45 |

```html
<script src="../mockup-chung/du-lieu-mau.js"></script>
<script>
  const d = NHIP_MAU.tinhHuong('binh-thuong'); // bản sao mới mỗi lần gọi, kèm d.today và d.now
</script>
```
