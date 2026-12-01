# Nhịp

**Nhịp** là ứng dụng việc cần làm và lên lịch bằng tiếng Việt. App được làm để đẹp, dễ dùng và không gây choáng ngợp. Kèm theo là **Trợ lý Nhịp**, một AI Agent giúp xếp lịch bằng câu nói thường ngày. Agent chỉ đề xuất; bạn duyệt rồi app mới áp, và mọi thay đổi hoàn tác được bằng một lần Ctrl+Z.

![Trang Hôm nay](docs/anh/hom-nay.png)

## Tính năng

**Hằng ngày**
- **Hôm nay:** một khu vườn sống theo giờ trong ngày. Việc xong thì hoa nở, thói quen là bụi cây cần chăm. Ở giữa là việc đang diễn ra, có nút vào phiên tập trung.
- **Hộp việc:** thêm việc bằng một câu tự nhiên, ví dụ "nộp báo cáo thứ 6 lúc 9h #công-việc". Có nhãn, hạn chót và việc gấp, xem dạng danh sách, từng việc hoặc bảng. Nhịp gợi ý việc ngắn vừa khít khoảng trống trong ngày.
- **Lịch:** xem theo ngày, 7 ngày hoặc tháng, có vạch giờ hiện tại và bộ lọc theo nhãn.

**Phát triển và nhìn lại**
- **Mục tiêu:** chia thành các chặng và việc nhỏ, theo dõi nhịp độ so với thời hạn.
- **Thói quen** và **Tập trung:** đếm giờ cho phiên tập trung, ghi lại để thống kê.
- **Thống kê:** giờ tập trung mỗi ngày so với mục tiêu, việc hoàn thành, mức duy trì thói quen, và "giờ vàng" (khung giờ bạn tập trung tốt nhất).
- **Nhật ký:** vài câu hỏi ngắn cuối ngày, kèm tâm trạng.

**Trải nghiệm chung**
- **Ctrl K** để tìm, thêm việc hoặc hỏi Trợ lý từ bất cứ đâu.
- Ctrl+Z hoàn tác mọi thay đổi.
- Dùng thử không cần tài khoản: dữ liệu khách chỉ lưu trên trình duyệt, có sao lưu và nhập lại bằng tệp.
- Đăng nhập Google để đồng bộ giữa các thiết bị: toàn bộ dữ liệu, **kể cả Nhật ký**, được lưu trên máy chủ Supabase của Nhịp (có phân quyền theo tài khoản, chưa mã hóa đầu-cuối). Nhật ký không bao giờ được gửi cho Trợ lý.
- Nhắc việc và thói quen bằng thông báo đẩy, kể cả khi đã đóng app (cần đăng nhập; iPhone cần thêm Nhịp vào Màn hình chính).

| Hộp việc | Lịch |
|---|---|
| ![Hộp việc](docs/anh/hop-viec.png) | ![Lịch](docs/anh/lich.png) |

![Thống kê](docs/anh/thong-ke.png)

## Trợ lý Nhịp (AI Agent)

Bạn hỏi bằng tiếng Việt thường ngày: "xếp hết Hộp việc vào tuần tới, mình bận thứ 4", "dời việc ôn chương 4 sang thứ 5", "từ giờ đừng xếp việc sau 9 giờ tối".

**Agent làm được gì**
- Xếp việc vào giờ trống, theo buổi bạn muốn.
- Xếp cả tuần: ưu tiên việc gấp, hạn chót gần, giờ vàng, và chia đều tải giữa các ngày.
- Sắp lại khi bạn trễ hoặc lỡ kế hoạch.
- Thêm, dời, đánh dấu xong việc, và nhìn lại tuần qua.
- Ghi nhớ luật và sở thích của bạn, rồi tự áp khi xếp lịch.

**Gọi Trợ lý từ đâu:** khung trượt ở mọi trang, Ctrl K, nút ở Hộp việc và Lịch, và gợi ý ở trang Hôm nay.

**Cách Agent được thiết kế**
- **Mô hình chọn, code tính.** Giờ trống, tải ngày, hạn chót, ngày giờ tiếng Việt và luật đã nhớ đều do code tính. Một bước `guard` kiểm lại mọi đề xuất trước khi bạn thấy.
- **Đề xuất rồi duyệt.** Agent không bao giờ tự ghi. LangGraph dừng ở bước `interrupt` chờ bạn duyệt; app áp cả lô trong một bước hoàn tác.
- **Riêng tư.** Trình duyệt gửi một ảnh chụp dữ liệu tối thiểu, không có Nhật ký. Máy chủ không lưu dữ liệu người dùng.
- **An toàn.** Chữ trong tên việc, nhãn hay điều đã nhớ chỉ là dữ liệu, không phải lệnh. Điều được ghi nhớ phải trích từ chính câu bạn nói, và code kiểm lại điều này.
- **Không chắc thì hỏi lại**, nhưng không hỏi thừa khi câu đã rõ.

**Kết quả đánh giá:** chấm bằng luật trên bộ ca tiếng Việt, theo 3 loại đúng / hỏi lại / sai. Ca giữ kín không dùng để chỉnh lời nhắc.

| Mô hình | Ca | Đúng | Hỏi lại | Sai | Giữ kín | Độ trễ p50 |
|---|---|---|---|---|---|---|
| gpt-6.1-terra · reasoning medium · lời nhắc v14, toàn bộ (lượt 2, 30/11/2026) | 154 | 98% | 0% | 2% | 100% | 12,6 s |
| Cùng cấu hình, chạy lại 8 nhóm sau khi sửa (lượt 3) | 80 | 100% | 0% | **0%** | 100% | 11,7 s |

Lượt 3 chỉ chạy lại 80 ca của các nhóm bị ảnh hưởng, không phải toàn bộ bộ ca. Quá trình từ v1 đến v14, so sánh các mô hình và mức suy luận, và những điều rút ra nằm ở [agent/README.md](agent/README.md).

## Công nghệ

- **App:** React 19, TypeScript, Vite, Zustand, Zod, Vitest, Testing Library.
- **Agent:** Python 3.11, FastAPI, LangGraph, OpenAI (gọi công cụ, streaming), Pydantic v2, SSE, pytest, ruff, Docker.
- **CI:** GitHub Actions chạy typecheck, test và `npm run build` của app; lint, format, `pytest` của Agent và khung đánh giá với mô hình giả (`evals.run --fake --fail-on-error`).

## Chạy thử

```bash
npm install
npm run dev
```

Mở địa chỉ Vite in ra (mặc định http://127.0.0.1:5173). Lần đầu, chọn "Xem thử với dữ liệu mẫu" để có sẵn việc, thói quen và nhật ký.

Chạy Trợ lý (cần khóa OpenAI; không có khóa thì đặt `AGENT_FAKE=1` để dùng mô hình giả thử giao diện):

```bash
cd agent
python -m venv .venv && .venv/Scripts/pip install -e ".[dev]"   # macOS/Linux: .venv/bin/pip
cp .env.example .env                                            # điền OPENAI_API_KEY
.venv/Scripts/python -m uvicorn app.main:app --port 8000
```

Vite tự chuyển `/agent/*` sang cổng 8000.

Kiểm tra:

```bash
npx tsc -b && npx vitest run                           # app
cd agent && .venv/Scripts/python -m pytest -q          # agent
```

## Cấu trúc

```
src/            app React: pages/ (các trang), components/, store/ (dữ liệu, hoàn tác), lib/ (lịch, ngày giờ, Trợ lý)
agent/          Trợ lý Nhịp: app/ (API, đồ thị, công cụ, lời nhắc), evals/ (bộ đánh giá), tests/
docs/           thiết kế Agent, checklist UX, ghi chú bàn giao
public/         biểu tượng, manifest
```

Thiết kế đầy đủ của Agent ở [docs/agent-design.md](docs/agent-design.md).
