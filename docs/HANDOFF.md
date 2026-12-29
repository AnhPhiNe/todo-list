# Bàn giao: Nhịp và Trợ lý Nhịp

Cập nhật 29/12/2026. Đọc hết tệp này trước khi làm. Chuyện trước 23/12 ở [ban-giao-cu-truoc-23-12.md](ban-giao-cu-truoc-23-12.md).

## 1. Hiện trạng

**Nhịp** là app việc cần làm, lịch, thói quen, mục tiêu và tập trung bằng tiếng Việt, có trợ lý AI. Chạy trên web ([nhip.io.vn](https://nhip.io.vn)) và app Android. Đang ở giai đoạn sắp mời người dùng thử.

| Phần | Bản đang chạy thật | Nơi chạy |
|---|---|---|
| Web | nhánh `main` | Vercel, tự dựng khi đẩy `main` |
| App Android | 3.0 (mã 55) | tải ở `nhip.io.vn/tai/Nhip.apk`, chưa lên Google Play |
| Trợ lý | lời nhắc v42, `gpt-6-luna`, suy luận `high` | Hugging Face Space, đưa lên bằng tay |
| Dữ liệu, đăng nhập | đủ 31 migration trong `supabase/migrations` | Supabase |

Trợ lý miễn phí 3 lượt mỗi ngày cho mỗi tài khoản, không bán gói.

**Các phần chính:** Hôm nay (mặt hồ đổi theo giờ), Hộp việc, Lịch, Trợ lý, Tập trung, Học cùng bạn (phòng bạn bè và phòng mở, thư viện 3D), Xếp hạng, Mục tiêu, Thói quen, Nhìn lại, Nhật ký.

**Riêng trên Android:** widget, nhắc kín màn hình, điều khiển nhạc trên thông báo, báo khi Trợ lý xếp xong lúc đã khóa máy.

## 2. Việc còn treo

1. **Xóa `backup_20261224`** trên Supabase thật khi bản mới đã chạy ổn vài ngày. Bản này còn giữ dữ liệu của người đã xóa tài khoản. Xóa rồi không lấy lại được, nên phải hỏi chủ dự án ngay trước khi xóa.
2. **`orjson`** (LangSmith dùng) có 4 lỗ hổng chưa có bản vá lúc rà 28/12. Có bản vá thì cập nhật. Chủ dự án chọn giữ LangSmith.
3. **Nút và thanh dưới nháy khoảng 0,03 giây** lúc mở app: gặp một lần trên máy A25, chưa rõ nguyên nhân.
4. **Giờ học khai khống:** bảng xếp hạng vẫn nhận phiên của 3 ngày gần nhất do máy người dùng gửi lên. Đã chấp nhận; nếu trao thưởng thì máy chủ phải tự đếm giờ trước.
5. **Ngày lễ** trong `agent/app/holidays.py` phải thêm mỗi năm.

**Chưa kiểm:** Safari và iPhone thật; máy Android khác Samsung A25; nhiều người dùng cùng lúc.

**Bước nên làm tiếp:** mời 5 đến 10 người dùng thử rồi sửa theo góp ý, trước khi thêm tính năng.

## 3. Đã quyết, đừng làm lại

- Đã bỏ hẳn: Xếp nhanh bằng thuật toán, ô ghi nhanh trên điện thoại, Dự án, Google Calendar, bán gói, hình hoa sen.
- Không làm: Dán thành việc, Chia sẻ vào Nhịp.
- Chưa nâng hạ tầng, chưa sao lưu ra ngoài cho tới khi đông người. Mốc gợi ý xem lại: khoảng 30 người mỗi ngày, hoặc lượng tải quá 2 GB mỗi tháng.
- Không hạ mức suy luận của Trợ lý để đổi lấy tốc độ.
- Trợ lý: mô hình hiểu nghĩa, mã chỉ tìm, tính và kiểm cấu trúc. Không thêm regex đoán ý người dùng (`agent/tests/test_text_rules.py` khóa điều này).

## 4. Cách làm việc với chủ dự án

- Tiếng Việt, ngắn, dễ hiểu. Chủ dự án hay theo dõi từ điện thoại, nên gửi ảnh chụp.
- **Thiết kế mới thì gửi mẫu trước, duyệt rồi mới viết mã.** Sửa lỗi thì làm thẳng.
- **Gộp `main`, đẩy GitHub, phát hành web, APK, Trợ lý, áp migration: hỏi từng lần.** Đẩy `main` là web đổi ngay.
- Không đọc, in hay nhập khóa và mật khẩu. Hỏi trước khi chạy đo Trợ lý bằng mô hình thật vì có phí.
- Giao diện: nút phẳng, không viên thuốc, không phồng, không phát sáng; một màu nhấn mơ `#ffd2a1`, nút chính trắng kem; ít khung, ít chữ. Nút phải có chữ và nói thẳng nó làm gì, không để người dùng đoán. Hộp và form theo `src/styles/chuan-danh-sach.css`.
- Commit bằng tiếng Việt, mô tả cụ thể.

## 5. Mã nằm ở đâu

| Thư mục | Nội dung |
|---|---|
| `src/pages`, `src/mobile` | các trang; `src/mobile` là khung và trang riêng cho điện thoại |
| `src/store`, `src/lib` | dữ liệu, đồng bộ (`cloudSync.ts`, `cloudMerge.ts`), phần tính toán |
| `src/components/ho`, `public/mo-canh.js` | mặt hồ WebGL; cảnh vịt lúc mở app, vẽ ở luồng riêng |
| `src/lib/canh.ts` | sáu cảnh nền. Mùa đông (`snow`) được lưu là `canh: 'rain'` cộng `canhDong: true` để bản app cũ vẫn đọc được; đọc bằng `canhDaChon`, ghi bằng `ghiCanh`. Widget và nhắc kín màn hình trên Android hiện Chiều mưa. Tranh dựng bằng `scripts/gen_canh_dong.py`, ảnh chờ phòng học bằng `scripts/gen_bia_phong.py` |
| `src/pages/phong/thuvien` | thư viện 3D của Học cùng bạn |
| `src/components/agent`, `src/lib/agent*.ts` | giao diện và phần app của Trợ lý |
| `agent/` | máy chủ Trợ lý, xem [agent/README.md](../agent/README.md) |
| `android/app/src/main/java/vn/io/nhip/app` | phần Android: widget, nhắc, nhạc, tự cập nhật |
| `supabase/` | migration, bài kiểm SQL, hàm gửi nhắc |
| `reports/ben-ho-chieu` | mẫu thiết kế đã gửi duyệt, chia theo ngày |

**Dễ làm hỏng:**

- Mọi schema trong `src/store/types.ts` dùng `z.looseObject` để giữ trường lạ. Chỉ thêm trường tùy chọn; không thêm giá trị enum mới hay đổi kiểu trường cũ, vì máy chưa cập nhật sẽ không đọc được.
- Đổi kiểu dữ liệu gửi cho Trợ lý thì sinh lại `agent/fixtures/seed-snapshot.json`: đặt `UPDATE_FIXTURES=1` rồi chạy `npx vitest run src/lib/agentSnapshot.test.ts`.
- Trợ lý chỉ tạo đề xuất; người dùng duyệt thì app mới ghi, trong một lần để hoàn tác được cả lô.
- Nhật ký được đồng bộ lên Supabase nhưng không bao giờ gửi cho AI.
- Giao diện gọi hàm Android mới thì phải tăng `canMay` trong `android/ban.json`, nếu không app cũ sẽ tải về giao diện nó không chạy được.

## 6. Chạy và kiểm tra

```powershell
npm ci
npx vite --port 5190 --strictPort
```

```powershell
cd agent; .venv/Scripts/python -m uvicorn app.main:app --port 8000
```

Vite chuyển `/agent` sang cổng 8000. Đặt `AGENT_FAKE=1` để dùng mô hình giả, không tốn phí.

Kiểm trước khi gộp:

```powershell
npx tsc -b
npx vitest run
```

```powershell
cd agent; .venv/Scripts/python -m pytest -q; .venv/Scripts/ruff check app tests evals; .venv/Scripts/python -m evals.run --fake --fail-on-error
```

Trong worktree không có `agent/.venv`, đặt `NHIP_TEST_PYTHON` trỏ tới python của `agent/.venv` ở thư mục gốc, nếu không các test nối app với Trợ lý bị bỏ qua. Lần chạy đủ gần nhất (29/12): 1.885 test vitest đạt, 2 bỏ qua.

## 7. Phát hành

Chi tiết cấu hình ở [DEPLOY.md](DEPLOY.md).

- **Web:** đẩy `main`, khoảng một phút là xong. Chờ qua trạng thái commit trên GitHub rồi mới mở web một lần; hỏi nhip.io.vn liên tục từng gặp trang chặn của Vercel.
- **App Android nhận giao diện mới từ web, không cần APK mới.** App hỏi khi mở lại từ đầu, cần để mở khoảng một phút cho tải xong, lần mở sau mới đổi.
- **APK mới** chỉ cần khi đổi phần trong `android/`: tăng `ma` (bản sau dùng 56 trở lên), dựng `assembleRelease`, kiểm chữ ký, chép vào `public/tai/Nhip.apk`, rồi sửa `ten` và `ghiChu`. Đổi `android/ban.json` cùng lúc với tệp APK. Khóa ký nằm ngoài kho mã, trên máy chủ dự án; mất khóa thì người đã cài không cập nhật được nữa.
- **Trợ lý:** đưa phần `agent/app` lên Space bằng công cụ `hf` bản mới (đã dùng 1.20.1), giữ README của Space. Đẩy `main` không làm Trợ lý đổi theo.
- **Theo dõi:** trong SQL Editor của Supabase, xem `public.usage_report` và `public.usage_retention`.

## 8. Bẫy đã gặp

- Ảnh trong `public/ho`, `public/canh`, `public/phong` được gắn `?v=` lúc dựng. Kiểm bản mới phải thử cả trình duyệt từng mở bản cũ.
- Giả lập trên máy tính không thay được máy thật: đoạn giật lúc mở app chỉ thấy khi đo trong app trên A25, và khóa máy từng làm Trợ lý mất mạng giữa chừng.
- Đừng đo độ mượt khi đang chạy test.
- Sửa tệp tiếng Việt bằng lệnh dễ hỏng ký tự; nhiều tệp dùng xuống dòng kiểu Windows. Sửa xong chạy lại test.
- Bỏ dấu làm trùng nghĩa: "tới" thành "tối", "thôi quên" thành "thói quen".
