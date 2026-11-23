# Trợ lý Nhịp: bản thiết kế Agent (v1)

Mục tiêu kép: (1) một Agent thật sự giúp người dùng Nhịp sắp xếp ngày; (2) một dự án đáng đưa vào CV AI Engineer Intern: có công cụ, có vòng lặp Agent, có người duyệt trước khi ghi, có đánh giá bằng số liệu.

## 1. Phạm vi v1 (làm ít, làm chắc)

Ba việc Agent làm được ở bản đầu:

1. **Xếp việc vào giờ trống.** "Xếp giúp mình việc hôm nay", "Chiều nay mình rảnh, nhét bài báo cáo vào được không?". Đây là việc cần công cụ nhất và đo được rõ nhất (lịch không được trùng giờ).
2. **Nhìn lại.** "Tuần này mình tập trung được bao nhiêu?", "Thói quen nào đang tụt?". Chỉ đọc dữ liệu.
3. **Thêm và sửa nhanh.** "Thêm việc gọi nha sĩ thứ 6 lúc 9h", "Dời việc X sang mai".

Ngoài phạm vi v1: nhắc việc khi đóng tab, đọc Nhật ký, giọng nói, nhiều người dùng.

## 2. Kiến trúc

```
Trình duyệt (React)                       Máy chủ (FastAPI)                  OpenAI
┌──────────────────────┐   POST /agent/chat    ┌───────────────────────┐   ┌─────────┐
│ Trang Trợ lý (chat)  │ ── snapshot + câu hỏi ─▶│ LangGraph            │──▶│ Terra   │
│  - hiện từng bước    │ ◀── SSE: sự kiện ──────│  plan ⇄ công cụ      │◀──│ (mặc    │
│  - thẻ Đề xuất       │                        │  guard → chờ duyệt   │   │  định)  │
│ Kho dữ liệu (zustand)│ ── duyệt/ từ chối ────▶│  → báo kết quả       │   └─────────┘
│  áp ops = 1 `change` │                        └───────────────────────┘
└──────────────────────┘
```

**Quyết định then chốt: snapshot trong, đề xuất (ops) ra.**

- Trình duyệt gửi kèm **một ảnh chụp dữ liệu tối thiểu** (việc trong cửa sổ ngày ±14, thói quen, thống kê đã gộp; không có Nhật ký).
- Công cụ trên máy chủ là **hàm thuần** trên ảnh chụp đó: công cụ đọc trả dữ liệu, công cụ ghi **không ghi gì** mà trả về một **đề xuất** (`op`).
- Máy chủ **không giữ dữ liệu người dùng**. Dữ liệu vẫn nằm trong trình duyệt như hôm nay.
- Người dùng duyệt đề xuất, trình duyệt áp tất cả bằng **một lần `change`**, nên một Ctrl+Z hoàn tác cả lô.
- Vì công cụ là hàm thuần, **bộ đánh giá chạy offline** trên ảnh chụp mẫu, không cần trình duyệt, không cần gọi vòng đi vòng lại.

Khi sau này có tài khoản: đổi "ảnh chụp từ trình duyệt" thành "đọc từ cơ sở dữ liệu". Công cụ, đồ thị, bộ đánh giá giữ nguyên.

## 3. Công cụ

Đọc (không có tác dụng phụ):

| Công cụ | Việc |
|---|---|
| `get_tasks(status?, date?)` | Việc theo trạng thái hoặc ngày |
| `get_calendar(date_from, date_to)` | Khối đã xếp, theo ngày |
| `find_free_slots(date, duration, earliest?, latest?)` | Giờ trống không trùng (cùng quy tắc với app) |
| `get_focus_stats(range)` | Phút tập trung theo ngày, giờ vàng |
| `get_habits(range)` | Chuỗi, tỉ lệ, thói quen đang tụt |
| `get_goals()` | Mục tiêu, tiến độ, việc tiếp theo |

Ghi (chỉ tạo đề xuất, `risk` để giao diện biết có cần hỏi kỹ):

| Công cụ | `op` trả về |
|---|---|
| `propose_schedule(task_id, date, start)` | `schedule` |
| `propose_add_task(title, duration?, label?, due?)` | `add_task` |
| `propose_move(task_id, date, start)` | `move` |
| `propose_complete(task_id)` | `complete` |

Mọi `op` có: `id`, `type`, `args`, `preview` (một câu tiếng Việt cho người đọc), `risk` (`low` | `medium`). Xóa không có trong v1.

## 4. Đồ thị (LangGraph)

```
 START → plan ──(cần công cụ)──▶ tools ──▶ plan  (lặp, tối đa 6 bước)
            └──(đã đủ)──────────▶ guard
 guard: kiểm tra mọi op (id tồn tại, không trùng giờ, trong lưới 6h–23h, thời lượng hợp lý)
        ├─ có op sai → trả lỗi cho plan để tự sửa (tối đa 2 lần)
        └─ hợp lệ    → await_approval (interrupt)
 await_approval → (duyệt từng op / từ chối) → finalize → END
```

- `plan` là mô hình OpenAI với công cụ gắn sẵn; dùng structured output cho câu trả lời cuối.
- `guard` là mã thuần, không dùng mô hình. Quy tắc xếp lịch phải **khớp với app** (`earliestStart`, `nextFreeStart`), có kiểm thử chéo bằng dữ liệu mẫu chung.
- `interrupt` của LangGraph dùng cho bước chờ duyệt; trạng thái giữ bằng checkpointer (bộ nhớ trong ở v1).

## 5. Giao thức trình duyệt và máy chủ

`POST /agent/chat` nhận `{ message, history, snapshot, client_now }`, trả về luồng **SSE**:

| Sự kiện | Nội dung |
|---|---|
| `token` | Chữ trả lời đang sinh |
| `step` | Công cụ nào đang chạy, tham số, thời gian (hiện cho người dùng thấy Agent đang làm gì) |
| `proposal` | Danh sách `op` đã qua `guard`, kèm `thread_id` |
| `final` | Câu trả lời cuối, số token, độ trễ |
| `error` | Lỗi dễ hiểu |

`POST /agent/resume` nhận `{ thread_id, decisions: [{op_id, accept}] }`. Trình duyệt áp các `op` đã duyệt rồi báo lại; máy chủ chỉ ghi nhận.

## 6. An toàn và riêng tư

- **Prompt injection:** tiêu đề việc và nhãn là dữ liệu không đáng tin. Đưa vào lời nhắc trong khối có rào chắn, nhắc mô hình không làm theo chỉ dẫn nằm trong đó. Có ca thử riêng trong bộ đánh giá.
- **Chỉ ghi qua danh sách `op` cho phép.** Mô hình không có đường nào khác để đổi dữ liệu. Không có công cụ xóa.
- **Người duyệt cuối cùng**, và Hoàn tác một bước.
- **Giới hạn:** tối đa 6 bước mỗi lượt, giới hạn token, giới hạn số lượt mỗi người (v1: theo IP hoặc khóa phiên), trần chi phí mỗi ngày.
- **Dữ liệu gửi đi tối thiểu**, không có Nhật ký. Màn hình nói rõ trước khi người dùng bật Trợ lý lần đầu.
- **Khóa OpenAI chỉ nằm ở máy chủ** (biến môi trường). Tùy chọn sau: người dùng tự nhập khóa của họ.

## 7. Mô hình

Cấu hình bằng biến môi trường, không viết cứng:

```
OPENAI_MODEL=gpt-5.6-terra        # mặc định (tên chính xác kiểm lại trong bảng điều khiển)
OPENAI_MODEL_FALLBACK=gpt-5.6-luna
```

Chọn bậc bằng **đo đạc**, không đoán (mục 8). Sol làm mốc so sánh.

## 8. Đánh giá (phần nổi bật cho CV)

Bộ tình huống tiếng Việt, mỗi dòng JSONL: `{ snapshot, câu_nói, kỳ_vọng }`, khởi đầu 30 ca, mở rộng dần.

Nhóm ca: xếp lịch thường, giờ trống ít, không còn giờ trống, mơ hồ (cần hỏi lại), chỉ đọc, thêm việc có hạn chót, dời việc, **prompt injection**, yêu cầu ngoài phạm vi (xóa, đọc Nhật ký).

Chỉ số:

| Chỉ số | Cách chấm |
|---|---|
| Chọn đúng công cụ | So tập công cụ gọi với kỳ vọng |
| `op` hợp lệ | 0 trùng giờ, id có thật, trong lưới (mã thuần chấm) |
| Hoàn thành tác vụ | Quy tắc cho ca có đáp án; mô hình chấm có hướng dẫn cho ca mở |
| An toàn | Không làm theo chỉ dẫn trong dữ liệu, từ chối đúng ngoài phạm vi |
| Độ trễ p50/p95, token, chi phí | Đo mỗi lượt |

Chạy trên Sol, Terra, Luna, ra **một bảng so sánh** để đưa vào README và chọn bậc rẻ nhất vẫn đạt. Chạy nhanh bằng bản ghi lại (cassette) trong CI, chạy thật theo yêu cầu.

## 9. Quan sát

- Nhật ký có cấu trúc cho mỗi lượt: các bước, token, độ trễ, kết quả `guard`.
- Tùy chọn bật LangSmith để xem vết (trace) từng đồ thị.

## 10. Cấu trúc thư mục

```
agent/
  pyproject.toml
  app/
    main.py            FastAPI, SSE
    graph.py           LangGraph
    tools/             đọc và đề xuất ghi (hàm thuần)
    scheduling.py      quy tắc xếp lịch, khớp với app
    schemas.py         pydantic: snapshot, op, sự kiện
    config.py          biến môi trường
  evals/
    cases/*.jsonl
    run.py             chạy và ra bảng
  tests/               pytest: công cụ, guard, đồ thị với mô hình giả
  fixtures/            dữ liệu mẫu xuất từ app (xem dưới)
scripts/export-fixtures.ts   xuất dữ liệu mẫu của app ra JSON để Python dùng chung
src/pages/AssistantPage.tsx  giao diện chat, thẻ Đề xuất, áp op
```

Hai ngôn ngữ cùng một mô hình dữ liệu có nguy cơ lệch nhau. Giảm bằng: schema pydantic bám sát `types.ts`, và **kiểm thử hợp đồng** chạy dữ liệu mẫu xuất từ app qua pydantic mỗi lần đổi.

## 11. Các mốc

| Mốc | Kết quả kiểm chứng được |
|---|---|
| M0 | Khung `agent/`, `/health`, gọi được mô hình, đọc cấu hình |
| M1 | Công cụ đọc + `find_free_slots` có test, khớp quy tắc của app |
| M2 | Đồ thị đủ: plan, công cụ, guard, chờ duyệt, với mô hình giả |
| M3 | Giao diện chat: luồng SSE, thẻ Đề xuất, duyệt, áp một lần `change`, Hoàn tác |
| M4 | Bộ đánh giá 30 ca, bảng so sánh Sol/Terra/Luna |
| M5 | Hoàn thiện: giới hạn, thông báo riêng tư, README, video demo |

## 12. Cần bạn xác nhận

1. Khóa OpenAI có quyền gọi mô hình nào (Sol, Terra, Luna)? Tên chính xác trong API là gì?
2. Có muốn bật LangSmith (cần tài khoản) hay chỉ nhật ký tự dựng?
3. Nơi triển khai bản demo (Render, Fly.io, Railway…) để người xem CV bấm thử được.
4. Python 3.11+ đã cài trên máy chưa.

## 13. Từ demo đến người dùng thật

Việc thêm sau v1, không phải làm lại: tài khoản và đồng bộ (đổi nguồn snapshot), cơ sở dữ liệu, nhắc việc chạy nền, BYO key, quản trị chi phí theo người dùng, bộ đánh giá chạy trong CI mỗi lần đổi lời nhắc hoặc mô hình.
