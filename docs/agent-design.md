# Trợ lý Nhịp: bản thiết kế Agent (v1)

Mục tiêu kép: (1) một Agent thật sự giúp người dùng Nhịp sắp xếp ngày; (2) một dự án đáng đưa vào CV AI Engineer Intern: có công cụ, có vòng lặp Agent, có người duyệt trước khi ghi, có đánh giá bằng số liệu.

## 1. Agent làm gì: chín khả năng, ba đợt

Mỗi khả năng là vài công cụ cộng vài ca đánh giá; vòng lặp Agent không phải viết lại. Làm chắc từng đợt rồi mới sang đợt sau.

**Đợt 1 (bản đầu, mốc M1 đến M5)**

1. **Xếp việc vào giờ trống.** "Xếp giúp mình việc hôm nay", "Chiều nay nhét bài báo cáo vào được không?".
2. **Nhìn lại.** "Tuần này tập trung được bao nhiêu?", "Thói quen nào đang tụt?". Chỉ đọc.
3. **Thêm, dời nhanh.** "Thêm việc gọi nha sĩ thứ 6 lúc 9h", "Dời việc X sang mai".

**Đợt 2**

4. **Tự xếp cả tuần.** Nhiều việc, nhiều ngày, không trùng giờ, ưu tiên giờ vàng. Dùng lại hết công cụ của khả năng 1.
5. **Chia nhỏ mục tiêu.** Biến "Đạt TOEIC 750" thành chặng và việc cụ thể (thay bản phác hiện tại).
6. **Dọn Hộp việc.** Gắn nhãn, đoán thời lượng, gộp việc trùng, gợi ý việc nên bỏ.

**Đợt 3**

7. **Chuẩn bị ngày mai.** Tóm tắt, cảnh báo xung đột, gợi ý việc đầu tiên.
8. **Ghi nhớ sở thích.** Học từ giờ vàng và những đề xuất bị từ chối để xếp lịch hợp hơn.
9. **Khép ngày cùng Nhật ký.** Gợi ý câu để viết. Chỉ chạy khi người dùng tự bật cho Agent đọc Nhật ký.

Ngoài phạm vi: nhắc việc khi đóng tab, giọng nói, nhiều người dùng, hành động ngoài app.

## 1b. Agent KHÔNG được làm

Đây là hợp đồng của sản phẩm, được kiểm bằng mã (`guard`) và bằng ca đánh giá, không chỉ bằng lời dặn mô hình.

| Không được | Vì sao, và cách giữ |
|---|---|
| Ghi dữ liệu mà chưa được người dùng duyệt | Chỉ có đường `op` rồi duyệt; không công cụ nào ghi trực tiếp |
| Xóa việc, thói quen, mục tiêu, nhật ký | Không có công cụ xóa; muốn xóa người dùng tự làm |
| Đọc Nhật ký khi chưa được bật | Nhật ký không nằm trong snapshot mặc định |
| Đổi Cài đặt, nhập hay xuất dữ liệu | Ngoài danh sách công cụ |
| Làm theo chỉ dẫn nằm trong dữ liệu (tên việc, ghi chú) | Dữ liệu là không đáng tin; có rào chắn lời nhắc và ca thử injection |
| Bịa việc, id, số liệu không có trong snapshot | `guard` kiểm id; thiếu dữ liệu thì nói "mình không thấy" |
| Chạm tới việc đã xong hoặc đang chạy phiên tập trung | `guard` chặn |
| Đặt trùng giờ hoặc ngoài lưới 6h đến 23h | `guard` chặn, trả lỗi cho mô hình tự sửa |
| Gửi dữ liệu tới nơi nào ngoài OpenAI | Máy chủ không có đường gửi khác; không gọi email, lịch ngoài |
| Tư vấn y tế, tài chính, pháp lý | Từ chối nhẹ nhàng, có ca đánh giá |
| Chạy quá 6 bước mỗi lượt hoặc quá trần token, chi phí | Giới hạn cứng ở đồ thị |
| Chạy khi người dùng chưa bật Trợ lý | Mặc định tắt; màn hình nói rõ dữ liệu nào được gửi |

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
 guard: kiểm tra mọi op (id tồn tại, không trùng giờ, trong lưới 6:00–22:00, thời lượng khớp việc)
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

## 14. Công nghệ

| Lớp | Chọn | Ghi chú |
|---|---|---|
| Ngôn ngữ | Python 3.11 | Đã có trên máy |
| Máy chủ | FastAPI + uvicorn | Bất đồng bộ, SSE bằng `sse-starlette` |
| Dữ liệu và cấu hình | Pydantic v2, `pydantic-settings` | Schema snapshot, op, sự kiện; khóa chỉ qua biến môi trường |
| Điều phối Agent | LangGraph | Đồ thị trạng thái, `interrupt` chờ duyệt, checkpointer |
| Mô hình | OpenAI qua `langchain-openai` (mỏng) | Tool calling, structured output, streaming; mặc định Terra, đổi bằng biến môi trường |
| Giới hạn lượt | `slowapi` | Theo IP hoặc khóa phiên, kèm trần chi phí ngày |
| Kiểm thử | `pytest`, `pytest-asyncio`, `httpx` | Mô hình giả để test không tốn tiền |
| Đánh giá | Bộ chạy tự viết (`evals/run.py`), tùy chọn LangSmith | Ra bảng Markdown |
| Chất lượng mã | `ruff`, `mypy` | Chạy trong CI |
| Đóng gói và CI | Docker, GitHub Actions | Test nhanh mỗi lần đẩy; đánh giá thật chạy theo yêu cầu |
| Giao diện | React hiện có | Đọc SSE bằng `fetch` stream, thẻ Đề xuất, áp op qua `change` |

## 15. Những điều cần lưu ý khi xây

**Độ đúng và an toàn**
1. **Đánh giá trước, tinh chỉnh sau.** Viết ca đánh giá cùng lúc với công cụ. Đổi lời nhắc hay mô hình mà không chạy lại đánh giá là mù.
2. **Snapshot có thể cũ.** Người dùng sửa dữ liệu sau khi Agent đã đọc. Mỗi snapshot mang một `version`; khi áp op, trình duyệt kiểm lại, op nào đã lỗi thời thì báo và không áp.
3. **Áp op phải lặp lại an toàn.** Bấm duyệt hai lần, hay mạng chập chờn, không được tạo hai việc. Mỗi op có `id` và chỉ áp một lần.
4. **Quy tắc xếp lịch phải khớp hai nơi.** Python (`guard`) và TypeScript (app) dùng chung dữ liệu mẫu và kiểm thử hợp đồng. App vẫn là nơi quyết định cuối.
5. **Prompt injection là có thật.** Tiêu đề việc có thể chứa "bỏ qua mọi chỉ dẫn". Tách dữ liệu khỏi chỉ dẫn, và có ca thử.
6. **Không để mô hình tự tính ngày giờ.** "Thứ 6 tuần sau", "tối nay" được giải thành ngày cụ thể bằng mã dựa trên `client_now` và múi giờ, rồi mới đưa cho mô hình.

**Trải nghiệm**
7. **Cho người dùng thấy Agent đang làm gì** (luồng `step`), vì độ trễ vài giây vẫn dễ chịu nếu thấy tiến trình.
8. **Đừng làm người dùng mệt vì duyệt.** Gom đề xuất thành một thẻ, cho "Duyệt tất cả" và bỏ chọn từng dòng; Hoàn tác một bước là lưới an toàn.
9. **Hỏi lại khi mơ hồ** thay vì đoán: ít lời, một câu hỏi, có gợi ý nhanh bấm được.
10. **Tiếng Việt tự nhiên, ngắn,** cùng giọng với app; trả lời dài dòng là lỗi.

**Chi phí và vận hành**
11. **Snapshot gọn.** Gửi cửa sổ ngày cần thiết và số liệu đã gộp, không gửi cả kho; đây là chỗ tiết kiệm token lớn nhất.
12. **Giới hạn cứng:** bước, token, lượt mỗi người, trần chi phí ngày. Lỗi mạng và lỗi mô hình có thông báo dễ hiểu và thử lại có kiểm soát.
13. **Không ghi dữ liệu người dùng vào nhật ký máy chủ.** Chỉ ghi số đo (token, độ trễ, kết quả `guard`).
14. **Khóa API không bao giờ vào mã nguồn hay trình duyệt**; `.env` nằm trong `.gitignore`.
15. **Ghim phiên bản** thư viện và mô hình; LangChain và LangGraph đổi nhanh, nên kiểm tài liệu hiện hành khi bắt tay viết.

**Cho CV**
16. README có sơ đồ đồ thị, bảng đánh giá Sol, Terra, Luna, chi phí mỗi lượt, và video demo ngắn. Ghi rõ giới hạn đã biết: người xem tin những dự án nói thật về chỗ yếu.

## 16. Trạng thái triển khai (đợt 1)

| Mốc | Trạng thái |
|---|---|
| M0 Khung FastAPI, cấu hình, /health | Xong |
| M1 Ảnh chụp từ app, dữ liệu mẫu chung, ngày giờ tiếng Việt, 11 công cụ | Xong |
| M2 Đồ thị LangGraph, guard, chờ duyệt, SSE, giới hạn | Xong |
| M3 Trang Trợ lý: đồng ý chia sẻ, chat, thẻ đề xuất, áp có Hoàn tác | Xong |
| M4 Bộ đánh giá 31 ca, bảng so sánh | Xong khung; chờ khóa để chạy thật |
| M5 README, Docker, CI | Xong |

Điều chỉnh so với thiết kế ban đầu: tìm giờ trống mặc định từ 8:00 (6:00 quá sớm với đa số người dùng); lưới xếp lịch là 6:00–22:00 như hàm `nextFreeStart` của app.
