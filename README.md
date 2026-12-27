<div align="center">

# Nhịp

**Việc cần làm, lịch và một Trợ lý AI hiểu tiếng Việt, đặt bên một mặt hồ yên.**

[Dùng ngay ở nhip.io.vn](https://nhip.io.vn) · [Chạy trên máy](#chạy-trên-máy) · [Trợ lý AI](agent/README.md)

`React 19` `TypeScript` `Python 3.11+` `FastAPI` `LangGraph` `Supabase`

<img src="docs/anh/hom-nay.jpg" alt="Trang Hôm nay của Nhịp" width="900">

</div>

## Nhịp là gì

Nhịp giúp bạn ghi việc, xếp lịch và giữ thói quen mà không thấy ngợp. Bạn có thể nhắn cho **Trợ lý Nhịp** như nhắn cho một người bạn:

> "Mai 14h mình làm báo cáo, 15h dựng video, tối xếp giúp mình buổi tập."

Trợ lý soạn sẵn đề xuất. Bạn xem, sửa giờ nếu cần rồi bấm duyệt thì lịch mới đổi. Đổi ý thì bấm Hoàn tác.

<div align="center"><img src="docs/anh/tro-ly.jpg" alt="Trợ lý đề xuất xếp 7 việc trên một thẻ, chờ bấm Duyệt" width="760"></div>

| Hộp việc | Lịch |
|---|---|
| ![Hộp việc](docs/anh/hop-viec.jpg) | ![Lịch](docs/anh/lich.jpg) |

## Làm được gì

| Trang | Dùng để |
|---|---|
| **Hôm nay** | Mặt hồ đổi theo giờ trong ngày, việc đang diễn ra ở giữa |
| **Hộp việc** | Gõ một câu là thành việc: "nộp báo cáo thứ 6 lúc 9h #công-việc" |
| **Lịch** | Xem theo ngày, 7 ngày hoặc tháng; kéo thả để đổi giờ |
| **Trợ lý Nhịp** | Xếp lịch, dời việc, tạo lịch lặp, nhìn lại tuần qua bằng câu nói thường ngày |
| **Mục tiêu, Thói quen** | Chia mục tiêu thành chặng, theo dõi thói quen mỗi ngày |
| **Tập trung, Học cùng bạn** | Đồng hồ tập trung, phòng học chung, bảng xếp hạng tuần |
| **Nhìn lại, Nhật ký** | Giờ tập trung, "giờ vàng" của bạn, vài dòng cuối ngày |

Dùng thử không cần tài khoản: dữ liệu nằm trên trình duyệt của bạn. Đăng nhập Google thì dữ liệu, **kể cả Nhật ký**, được đồng bộ qua Supabase (phân quyền theo tài khoản, chưa mã hóa đầu cuối). Nhật ký không bao giờ được gửi cho Trợ lý.

## Chạy trên máy

Không cần biết lập trình, cũng **không cần khóa AI**: Trợ lý có chế độ giả lập để bạn thử giao diện.

### Bước 1. Cài ba thứ này trước

| Cần có | Tải ở đâu | Kiểm tra đã cài |
|---|---|---|
| Git | [git-scm.com](https://git-scm.com/downloads) | `git --version` |
| Node.js 22 trở lên | [nodejs.org](https://nodejs.org) | `node --version` |
| Python 3.11 trở lên (chỉ cần cho Trợ lý) | [python.org](https://www.python.org/downloads/), trên Windows nhớ tích **Add to PATH** | `python --version` (macOS, Linux: `python3 --version`) |

Các lệnh dưới đây gõ vào cửa sổ dòng lệnh: **PowerShell** trên Windows, **Terminal** trên macOS và Linux.

### Bước 2. Mở app

```bash
git clone https://github.com/AnhPhiNe/todo-list.git nhip
cd nhip
npm install
npm run dev
```

Mở **http://127.0.0.1:5173** trong trình duyệt. Ở màn chào, chọn **Xem thử dữ liệu mẫu** để có sẵn việc và lịch. Tới đây mọi thứ đã dùng được, trừ Trợ lý.

### Bước 3. Bật Trợ lý (nếu muốn)

Giữ nguyên cửa sổ ở bước 2, mở **thêm một cửa sổ** dòng lệnh trong thư mục `nhip` rồi chạy:

**Windows**

```powershell
cd agent
python -m venv .venv
.venv\Scripts\python -m pip install -e ".[dev]"
copy .env.example .env
.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

**macOS, Linux**

```bash
cd agent
python3 -m venv .venv
.venv/bin/python -m pip install -e ".[dev]"
cp .env.example .env
.venv/bin/python -m uvicorn app.main:app --port 8000
```

Lệnh cài (dòng thứ ba) mất vài phút ở lần đầu. Khi thấy dòng `Uvicorn running on http://127.0.0.1:8000` thì quay lại app, mở **Trợ lý Nhịp**, bấm **Bật Trợ lý** rồi gõ "Xếp giúp mình các việc chưa có giờ vào tuần này". Bản giả lập chỉ trả lời theo vài mẫu có sẵn; muốn Trợ lý hiểu thật thì xem [cách dùng mô hình thật](agent/README.md#dùng-mô-hình-thật).

**Dừng:** bấm `Ctrl + C` ở từng cửa sổ. **Lần sau** chỉ cần chạy lại lệnh cuối của mỗi bước.

<details>
<summary><b>Gặp trục trặc?</b></summary>

| Hiện tượng | Cách xử lý |
|---|---|
| `npm` hoặc `python` "is not recognized", "command not found" | Chưa cài, hoặc cài xong chưa mở lại cửa sổ dòng lệnh |
| PowerShell báo "running scripts is disabled" khi gõ `npm` | Dùng `npm.cmd install` và `npm.cmd run dev` |
| App báo chưa kết nối được Trợ lý | Cửa sổ ở bước 3 chưa chạy. Mở http://127.0.0.1:8000/health, thấy `"ok":true` là máy chủ đã sẵn sàng |
| Cổng 5173 đang bận | Vite tự đổi sang cổng khác và in địa chỉ mới; mở đúng địa chỉ đó |
| Cổng 8000 đang bận | Tắt chương trình đang dùng cổng 8000 rồi chạy lại; app chỉ tìm Trợ lý ở cổng này |

</details>

## Dành cho người phát triển

**Công nghệ:** React 19, TypeScript, Vite, Zustand, Zod, Three.js · Python, FastAPI, LangGraph, OpenAI, Pydantic · Supabase · Capacitor cho bản Android.

```
src/        app React: pages/ (các trang), components/, store/ (dữ liệu, hoàn tác), lib/ (lịch, ngày giờ, Trợ lý)
agent/      Trợ lý Nhịp: app/ (máy chủ, công cụ, lời nhắc), evals/ (bộ đánh giá), tests/
supabase/   cơ sở dữ liệu: migration và test
android/    vỏ app Android
docs/       cách deploy, ghi chú bàn giao, thiết kế
```

Kiểm tra trước khi gửi thay đổi:

```bash
npx tsc -b
npx vitest run
```

Test của Trợ lý và cách đo chất lượng ở [agent/README.md](agent/README.md). Cách đưa lên máy chủ thật ở [docs/DEPLOY.md](docs/DEPLOY.md).
