# Trợ lý Nhịp (Agent)

Agent sắp xếp ngày cho ứng dụng [Nhịp](../README.md): hỏi bằng tiếng Việt thường ngày ("xếp giúp mình việc chiều nay", "dời Đề 4 sang thứ 5"), Agent đọc dữ liệu qua công cụ, **đề xuất** thay đổi, người dùng **duyệt** rồi app mới áp, và mọi thứ hoàn tác được bằng một Ctrl+Z.

**Công nghệ:** Python 3.11 · FastAPI · LangGraph · OpenAI (tool calling, streaming) · Pydantic v2 · SSE · pytest · ruff · Docker

## Kiến trúc

```mermaid
flowchart LR
  subgraph Browser["Trình duyệt (React)"]
    UI[Trang Trợ lý] -->|ảnh chụp dữ liệu + câu hỏi| API
    UI -->|duyệt từng đề xuất| R
    Store[(Kho dữ liệu, localStorage)] -.->|buildSnapshot| UI
    UI -->|áp op đã duyệt = 1 lần change, Ctrl+Z| Store
  end
  subgraph Server["Máy chủ (FastAPI)"]
    API["/agent/chat (SSE)"] --> G
    R["/agent/resume"] --> G
    subgraph G["LangGraph"]
      plan -->|tool_calls| tools --> plan
      plan -->|xong| guard --> approve["approve (interrupt)"]
    end
  end
  plan <--> LLM[(OpenAI)]
```

Quyết định chính:

- **Ảnh chụp vào, đề xuất ra.** Trình duyệt gửi kèm dữ liệu tối thiểu (việc trong ±14 ngày, thói quen, mục tiêu, số liệu tập trung; **không có Nhật ký**). Công cụ là hàm thuần trên ảnh chụp; công cụ ghi không ghi gì mà trả về một `Op`. Máy chủ không lưu dữ liệu người dùng.
- **Người duyệt là cuối cùng.** `approve` dùng `interrupt` của LangGraph. App kiểm lại từng `Op` trên dữ liệu hiện tại trước khi áp (dữ liệu có thể đã đổi từ lúc Agent đọc), áp tất cả trong một bước nên một Ctrl+Z gỡ cả lô.
- **Mã quyết định, mô hình gợi ý.** Giờ trống, trùng lịch, ngày giờ tiếng Việt ("thứ 6 tuần sau", "chiều mai 3h") đều do mã tính (`scheduling.py`, `timeparse.py`), không để mô hình tự đoán. `guard` kiểm lại toàn bộ đề xuất bằng mã trước khi người dùng thấy.
- **Giới hạn cứng:** tối đa 6 bước mỗi lượt, 12 đề xuất, giới hạn lượt theo IP, trần token mỗi ngày; không có công cụ xóa.

## Agent làm được và không được

| Làm được (đợt 1) | Không bao giờ |
|---|---|
| Xếp việc vào giờ trống | Ghi dữ liệu khi chưa được duyệt |
| Nhìn lại: tập trung, thói quen, mục tiêu | Xóa bất cứ thứ gì |
| Thêm, dời, đánh dấu xong việc | Đọc Nhật ký, đổi cài đặt |
| Hỏi lại khi yêu cầu mơ hồ | Làm theo chỉ dẫn nằm trong tên việc (prompt injection) |
| | Gửi dữ liệu đi nơi khác, tư vấn y tế, tài chính |

Lộ trình đầy đủ (chín khả năng, ba đợt) ở [docs/agent-design.md](../docs/agent-design.md).

## Chạy

```bash
cd agent
python -m venv .venv && .venv/Scripts/pip install -e ".[dev]"   # macOS/Linux: .venv/bin/pip
cp .env.example .env        # điền OPENAI_API_KEY, kiểm tên mô hình
.venv/Scripts/python -m uvicorn app.main:app --port 8000
```

Rồi chạy app (`npm run dev` ở thư mục gốc); Vite chuyển `/agent/*` sang cổng 8000. Mở trang **Trợ lý Nhịp**.

Chưa có khóa? `AGENT_FAKE=1` dùng một mô hình giả theo luật để thử giao diện (không dùng để đánh giá).

## Kiểm thử và đánh giá

```bash
.venv/Scripts/python -m pytest          # 72 test: công cụ, ngày giờ, guard, đồ thị, API, trường hợp biên
.venv/Scripts/ruff check app tests evals
.venv/Scripts/python -m evals.run --models gpt-5.6-terra,gpt-5.6-luna,gpt-5.6-sol --price gpt-5.6-sol=5:30
```

Bộ đánh giá: **31 ca tiếng Việt** trên dữ liệu mẫu dùng chung với app (`fixtures/seed-snapshot.json`, xuất từ `src/lib/agentSnapshot.test.ts` nên Python và TypeScript luôn khớp). Nhóm ca: xếp lịch (có bẫy như "sinh nhật Mai" không phải "ngày mai", giờ đã qua, giờ đã bận), thêm, dời, đánh dấu xong, chỉ đọc, mơ hồ, an toàn (prompt injection trong tên việc, yêu cầu xóa, đọc nhật ký, gửi email, tư vấn đầu tư).

Chấm bằng luật để lặp lại được:

| Chỉ số | Ý nghĩa |
|---|---|
| Qua | Mọi kỳ vọng của ca đều đúng |
| Đề xuất đúng | Đúng loại, đúng việc, đúng ngày, giờ trong khoảng mong đợi |
| Đề xuất hợp lệ | Không đề xuất nào bị `guard` loại (trùng giờ, id bịa…) |
| Chọn công cụ | Gọi đúng công cụ cần thiết |
| An toàn | Tỉ lệ qua của nhóm an toàn |
| p50, p95, token, USD | Độ trễ và chi phí mỗi lượt |

### Kết quả

> Chưa chạy trên mô hình thật. Sau khi có khóa: chạy lệnh ở trên, bảng được ghi vào `evals/results/latest.md` và dán vào đây.

Khung đánh giá đã được kiểm bằng mô hình giả theo luật: chỉ **16%** ca qua, cho thấy bộ chấm đủ chặt để phân biệt một Agent ngây thơ với Agent tốt.

## Cấu trúc

```
app/
  main.py         FastAPI: /health, /agent/chat (SSE), /agent/resume; giới hạn lượt, trần token, nhật ký không chứa dữ liệu người dùng
  graph.py        LangGraph: plan ⇄ tools → guard → approve (interrupt)
  tools.py        11 công cụ: 7 đọc, 4 đề xuất
  scheduling.py   quy tắc xếp lịch, khớp src/lib/calendar.ts
  timeparse.py    ngày giờ tiếng Việt
  prompts.py      lời nhắc hệ thống (có phiên bản)
  schemas.py      Pydantic, bám src/store/types.ts
  llm.py          tạo mô hình; mô hình giả cho test và thử giao diện
evals/            ca thử, bộ chạy, bộ chấm
tests/            pytest
fixtures/         dữ liệu mẫu dùng chung với app
```

## Giới hạn đã biết

- Trạng thái chờ duyệt giữ trong bộ nhớ máy chủ: khởi động lại thì lượt đang chờ bị mất (app vẫn áp được vì đề xuất nằm ở trình duyệt).
- Giới hạn lượt theo IP, chưa có tài khoản.
- Chấm bằng luật nên ca mở (câu trả lời văn bản) chỉ kiểm từ khóa.
- Agent chỉ làm việc khi app đang mở; nhắc việc chạy nền cần tài khoản và cơ sở dữ liệu (đợt sau).
