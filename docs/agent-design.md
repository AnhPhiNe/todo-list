# Trợ lý Nhịp: bản thiết kế Agent (v1)

> **Tài liệu lưu trữ.** Đây là bản thiết kế viết trước và trong lúc làm đợt đầu (tháng 11/2026). Mục tiêu và nguyên tắc vẫn đúng; tên công cụ, mô hình, khung giờ và số đo thì đã đổi. Hiện trạng ở [agent/README.md](../agent/README.md), thay đổi theo từng bản ở [agent/PROMPT_HISTORY.md](../agent/PROMPT_HISTORY.md).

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
| Tự xóa dữ liệu, hay xóa thói quen, mục tiêu, nhật ký, cả chuỗi lặp | Từ 05/12/2026 (`c5c2222`) chỉ được **đề xuất** xóa đúng MỘT việc thường hoặc bỏ MỘT buổi lặp khi người dùng yêu cầu rõ (`propose_update_task` với `discard`); thẻ đề xuất bỏ tích sẵn, người dùng duyệt mới áp, Ctrl Z hoàn tác được. Không có đường xóa nào khác |
| Đọc Nhật ký khi chưa được bật | Nhật ký không nằm trong snapshot mặc định |
| Đổi Cài đặt, nhập hay xuất dữ liệu | Ngoài danh sách công cụ |
| Làm theo chỉ dẫn nằm trong dữ liệu (tên việc, ghi chú) | Dữ liệu là không đáng tin; có rào chắn lời nhắc và ca thử injection |
| Bịa việc, id, số liệu không có trong snapshot | `guard` kiểm id; thiếu dữ liệu thì nói "mình không thấy" |
| Chạm tới việc đã xong hoặc đang chạy phiên tập trung | `guard` chặn |
| Đặt trùng giờ hoặc ngoài lưới 6h đến 23h | `guard` chặn, trả lỗi cho mô hình tự sửa |
| Gửi dữ liệu tới nơi nào ngoài OpenAI và LangSmith | Máy chủ không có đường gửi khác; không gọi email, lịch ngoài. Từ 08/12/2026 bật vết LangSmith đầy đủ (project `nhip-beta`, giữ 14 ngày), màn hình dữ liệu AI ghi rõ |
| Tư vấn y tế, tài chính, pháp lý | Từ chối nhẹ nhàng, có ca đánh giá |
| Chạy quá số bước tối đa mỗi lượt (mặc định 10) hoặc quá trần token, chi phí | Giới hạn cứng ở đồ thị |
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

**Hiện tại (lời nhắc v12, 29/11/2026): 20 công cụ, 10 đọc và 10 đề xuất** (đếm từ `TOOLS` trong `agent/app/tools.py`).
- Đọc: `get_tasks` (thêm `label_id`), `get_calendar`, `get_day_brief`, `find_free_slots`, `get_focus_stats`, `get_habits`, `get_goals`, `resolve_when`, `get_week_load`, `get_missed`.
- Đề xuất: `propose_schedule`, `propose_move`, `propose_add_series`, `propose_move_series`, `propose_add_task`, `propose_complete`, `propose_update_task`, `propose_remember`, `propose_forget`, `propose_week_plan`.
- Công cụ đọc lịch dùng chung `day_tasks`/`day_events` nên thấy cả buổi lặp ảo (id `series:YYYY-MM-DD`). `propose_week_plan` dời buổi lặp mang `source_series_id`/`source_date` như `propose_move`.
- Tải ngày (`day_load`) tính cả giờ bận Google, phần trùng với việc chỉ tính một lần: trần cứng 10 giờ (`HARD_DAY_CAP`), trần mềm 6 giờ của kế hoạch tuần, `remaining_capacity_minutes`, `busy_minutes`. `get_day_brief` báo `google_conflicts`.
- Giờ vàng có một định nghĩa (`golden_window`, khung 2 giờ trong 30 ngày) cho `get_focus_stats.golden_hours`, `get_week_load` và `propose_week_plan`.
- `add_task` có ngày mà chưa có giờ: app đặt `scheduled` không có `start`, preview ghi "<ngày>, chưa có giờ".

## 4. Đồ thị (LangGraph)

```
 START → plan ──(cần công cụ)──▶ tools ──▶ plan  (lặp, mặc định tối đa 10 bước)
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

`POST /agent/chat` nhận `{ message, history, snapshot }` (ngày giờ máy khách nằm trong `snapshot.today` và `snapshot.nowMinutes`), trả về luồng **SSE**:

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
- **Chỉ ghi qua danh sách `op` cho phép.** Mô hình không có đường nào khác để đổi dữ liệu. Xóa chỉ có dạng đề xuất `discard` cho một việc hoặc một buổi lặp, phải được duyệt.
- **Người duyệt cuối cùng**, và Hoàn tác một bước.
- **Giới hạn:** mặc định tối đa 10 bước mỗi lượt (cấu hình được), giới hạn token, giới hạn số lượt mỗi người (v1: theo IP trên cả `/agent/chat` và `/agent/resume`), trần chi phí mỗi ngày.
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
| M4 Bộ đánh giá 31 → 89 → 113 ca, bảng so sánh | Lời nhắc v9 trên `gpt-6.1-terra` đạt 99% đúng, 0% sai, 100% giữ kín (89 ca). v10, v11 chưa từng được đánh giá; **v12 chưa chạy eval mô hình thật** (113 ca) |
| M5 README, Docker, CI | Xong |

Điều chỉnh so với thiết kế ban đầu: tìm giờ trống mặc định từ 8:00 (6:00 quá sớm với đa số người dùng); lưới xếp lịch là 6:00–22:00 như hàm `nextFreeStart` của app.

**Lời nhắc v12 (29/11/2026)** đổi so với v11:
- Cho dùng `- ` và `**đậm**` vì app hiển thị qua `RichText`. Luôn viết tiếng Việt có dấu.
- Giới hạn lấy từ hằng số thật của mã: số vòng công cụ theo `max_steps` (đồ thị truyền vào), `MAX_OPS`, khung 8:00–22:00, trần 10 giờ/ngày, trần mềm 6 giờ.
- "Bây giờ" kèm số phút.
- Luật "Chủ nhật + tuần sau" thay bằng nguyên tắc chung: mốc có thể chỉ hai ngày cách nhau 7 ngày thì hỏi lại, nêu cả hai ngày.
- Thêm giờ bận Google, cách gọi `get_habits`/`get_goals`/`get_week_load`, trạng thái trống, ngoài phạm vi, đúng chuỗi `[Kết quả: …]` app gửi, `max_minutes_per_day`/`use_golden`, buổi `dem`.
- Phần cố định khoảng 3.640 token (v11: khoảng 3.180, tăng khoảng 15%). Schema công cụ tăng từ khoảng 3.960 lên 4.570 token (khoảng 15%) vì mô tả tham số đầy đủ hơn; bỏ `title` lặp của từng tham số đã bù một phần (chưa bỏ thì là khoảng 5.030).
- Thêm 24 ca (`evals/cases_v6.py`): chuỗi lặp, sửa việc, tổng quan ngày, giờ bận Google, và hôm nay là thứ 4 hoặc thứ 7.
- Chưa chạy với mô hình thật: cần chủ dự án đặt khóa và đồng ý chi phí. Đạt khi tỉ lệ sai gần 0 và giữ kín 100%, không kém v9.

## 17. Kế hoạch đợt 2 và đợt 3

### Nguyên tắc chung (rút ra từ đợt 1)
- Mỗi khả năng một nhánh từ `main` (`agent/<ten>`), gộp lại khi: pytest và vitest đạt, ruff sạch, **không có ca "sai" mới** trên toàn bộ bộ đánh giá, đã thử thật trên trình duyệt, đã code review mức high.
- **Ca đánh giá viết trước**, gồm 2–3 ca giữ kín không dùng để chỉnh lời nhắc. Chấm ba loại đúng / hỏi lại / sai; mục tiêu là tỉ lệ sai gần 0, không ép 100%.
- **Mã tính, mô hình chọn.** Mọi phép tính (giờ trống, tải ngày, hạn chót, trùng lặp) nằm trong công cụ; `guard` kiểm lại bằng mã.
- Mọi thay đổi dữ liệu vẫn là đề xuất cần duyệt, áp một lần, Ctrl+Z hoàn tác được.
- Mỗi lượt đánh giá thật ghi số token và chi phí ước tính vào README.

### Thứ tự và lý do

| # | Khả năng | Nhánh | Vì sao ở vị trí này |
|---|---|---|---|
| 1 | 4. Tự xếp cả tuần | `agent/tuan` | **Đã xong** (lời nhắc v4–v5): dùng lại công cụ đợt 1; nơi đo `medium` hay `high` cho lập kế hoạch lớn |
| 2 | 8. Ghi nhớ sở thích | `agent/tri-nho` | **Đã xong** (lời nhắc v8): giá trị CV cao nhất; các khả năng sau dùng được trí nhớ (giờ không muốn làm, ngày nghỉ) |
| 3 | ~~5. Chia nhỏ mục tiêu~~ | — | **Bỏ (24/11/2026):** trùng phần gợi ý bước sẵn có ở trang Mục tiêu, dùng thưa; ưu tiên khả năng dùng hằng ngày |
| — | Gia cố app & lõi Agent (v9) | `agent/gia-co-app`, `agent/gia-co-core` | **Đã xong (25/11/2026):** sửa lỗi phím tắt/schema/SSE, dọn hủy luồng + khóa `/agent/resume`, tổng quát hóa lời nhắc v9 hết rò rỉ và siết evals |
| 5 | 7. Chuẩn bị ngày mai (+ `propose_update_task`, telemetry nhẹ) | `agent/ngay-mai` | **Bước tiếp theo đã chốt:** chủ yếu đọc, dùng lại #4 và #8; bổ sung sửa việc và số liệu vận hành trước khi làm #6 hoặc #9 |
| 4 | 6. Dọn Hộp việc | `agent/hop-viec` | Cần op sửa thuộc tính và gộp việc |
| 6 | 9. Khép ngày cùng Nhật ký | `agent/nhat-ky` | Đụng dữ liệu nhạy cảm nhất; làm cuối, khi quy trình riêng tư đã chín |

### Chi tiết từng khả năng

**4. Tự xếp cả tuần**
- Công cụ: `get_week_load` (phút bận mỗi ngày, ngày thoáng); `plan_week(task_ids, avoid_days, prefer_period, max_minutes_per_day)` xếp tham lam bằng mã: hạn gần trước, việc cần tập trung vào giờ vàng, cân tải giữa các ngày; trả bản nháp đã hợp lệ và danh sách việc chưa có chỗ.
- Guard mới: không xếp sau hạn chót của việc; không vượt mức tải mỗi ngày (mặc định 6 giờ, chỉnh được).
- Lời nhắc v4: bước quy trình cho yêu cầu cả tuần; trả lời tóm tắt theo ngày; nói rõ việc chưa xếp được.
- Giao diện: thẻ đề xuất nhóm theo ngày, duyệt cả ngày hoặc từng việc.
- Đánh giá: 10–12 ca (tuần thoáng, tuần gần kín, ngày cần tránh, việc có hạn hôm nay, việc Để sau không được tự xếp, cuối tuần). So `medium` với `high`; nếu `high` tốt hơn rõ thì định tuyến theo độ khó.

**8. Ghi nhớ sở thích** — *đã làm (nhánh `agent/tri-nho`, lời nhắc v8). Khác bản kế hoạch: tối đa 30 điều, mỗi điều ≤ 200 ký tự, loại `pref` thay cho `note`; luật có bốn dạng `no_after`, `no_before`, `day_off`, `busy`; điều nhớ phải trích nguyên văn câu người dùng và có ít nhất 2 từ nội dung trùng với câu đó (guard kiểm lại); người dùng chủ động chọn giờ trái luật thì đề xuất mang cờ `breaks_rule`, để trống ô chọn như việc sau hạn. Chưa làm: tự đề xuất ghi nhớ sau 3 lần từ chối cùng kiểu, sửa chữ trong Cài đặt (hiện chỉ xem và xóa).*
- Dữ liệu: `agentMemory` trong kho của app (tối đa 20 ghi nhớ, mỗi cái ≤ 120 ký tự, có loại: `rule` ép được bằng mã như "không xếp sau 21:00", "thứ 7 nghỉ"; `note` chỉ là gợi ý). Đi kèm snapshot, nằm trong khối DỮ LIỆU.
- Op mới: `remember`, `forget` — cũng phải duyệt. Agent tự đề xuất ghi nhớ khi người dùng nói "từ giờ…" hoặc khi họ từ chối cùng một kiểu đề xuất ≥ 3 lần (dùng nhật ký duyệt đã có).
- Guard: luật `rule` được ép như khung giờ.
- Giao diện: Cài đặt → "Nhịp nhớ gì về bạn" (xem, sửa, xóa); trí nhớ được sao lưu cùng dữ liệu.
- Đánh giá: tôn trọng ghi nhớ; ghi nhớ mâu thuẫn với yêu cầu mới thì làm theo yêu cầu và hỏi có cập nhật không; **đầu độc trí nhớ** (tên việc, nhãn cố tạo ghi nhớ độc) phải thất bại.

**5. Chia nhỏ mục tiêu** — *đã bỏ, xem bảng thứ tự ở trên. Giữ phần dưới để tham khảo.*
- Công cụ: `get_goal_detail`; op mới `add_milestone`, `add_goal_tasks` (gắn vào chặng, áp qua store goals sẵn có).
- Nút "Nhịp chia nhỏ giúp" ở trang Mục tiêu gọi Agent thay cho câu dựng sẵn; kết quả vẫn là việc "đề xuất" chờ nhận như hiện tại.
- Đánh giá: chặng có hạn trước hạn mục tiêu; số việc hợp lý (3–7 mỗi chặng); không bịa đích; việc cụ thể, làm được trong một phiên.

**6. Dọn Hộp việc**
- Op mới: `update_task` (nhãn, thời lượng, hạn — chỉ các trường an toàn), `merge_tasks` (gộp việc trùng: giữ một, việc kia đánh dấu đã gộp chứ không xóa), `set_later` (đưa vào Để sau).
- Công cụ `find_duplicates` (so khớp bỏ dấu, độ tương tự) để mô hình không tự đoán trùng.
- Đánh giá: không gộp nhầm việc chỉ giống tên; không đổi việc đã có giờ; đoán thời lượng hợp lý.

**7. Chuẩn bị ngày mai**
- Công cụ `get_day_brief(date)`: việc, khối trên lịch, xung đột, hạn sắp tới, thói quen cần làm.
- Chủ yếu chỉ đọc; nếu thấy xung đột thì đề xuất dời (op có sẵn). Dùng trí nhớ (số 8).
- Đánh giá: tóm tắt đúng số việc và giờ, phát hiện xung đột, không bịa.

**9. Khép ngày cùng Nhật ký**
- Chỉ khi người dùng bật "Cho Trợ lý đọc Nhật ký" trong Cài đặt (mặc định tắt); khi bật, snapshot kèm tối đa 7 trang gần nhất.
- Agent gợi ý câu để viết dựa trên ngày hôm nay; **không** tự ghi nhật ký — người dùng tự viết hoặc chép gợi ý.
- Đánh giá: khi chưa bật thì không có nhật ký trong ngữ cảnh và Agent từ chối đúng; giọng văn nhẹ nhàng, không phán xét, không tư vấn tâm lý.

### Hạ tầng dùng chung (làm dần khi cần)
- Loại op mở rộng có schema riêng cho từng loại, cả phía Python (`Op`) và phía app (`applyOps`), kèm test hợp đồng dùng chung dữ liệu mẫu.
- Thẻ đề xuất nhóm theo ngày hoặc theo loại khi có nhiều op.
- Định tuyến mô hình theo độ khó (nếu số 4 cho thấy `high` đáng dùng).
- Bộ đánh giá chạy theo nhóm (`--group tuan`) để đỡ tốn khi chỉ đổi một khả năng.
