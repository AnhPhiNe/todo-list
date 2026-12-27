# Trợ lý Nhịp (Agent)

Agent xếp lịch cho ứng dụng [Nhịp](../README.md). Bạn nói bằng tiếng Việt thường ngày ("xếp giúp mình việc chiều nay", "dời Đề 4 sang thứ 5"), Agent đọc dữ liệu qua công cụ rồi **đề xuất** thay đổi. Bạn **duyệt** thì app mới áp, và một lần Ctrl+Z hoàn tác cả lô.

**Mô hình:** gpt-6-luna, `reasoning_effort=high`

**Công nghệ:** Python 3.11 · FastAPI · LangGraph · OpenAI Responses API · Pydantic v2 · SSE · pytest · ruff · Docker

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

- **Mô hình hiểu, mã tính.** Mô hình hiểu câu người dùng và điền tham số có cấu trúc (thứ, số tuần tới, giờ `HH:MM`). Mã tìm ứng viên, tính ngày giờ, giờ trống, tải ngày, hạn chót và luật đã nhớ. Mã không đọc câu tiếng Việt để đoán ý, chặn hay đổi đề xuất; `tests/test_text_rules.py` khóa nguyên tắc này.
- **Ảnh chụp vào, đề xuất ra.** Trình duyệt gửi kèm phần dữ liệu cần thiết, **không có Nhật ký**. Công cụ là hàm thuần trên ảnh chụp; công cụ `propose_*` chỉ trả về một `Op`. Máy chủ không lưu dữ liệu người dùng.
- **Người duyệt là cuối cùng.** `guard` kiểm cấu trúc của mọi đề xuất. `approve` dùng `interrupt` của LangGraph để chờ duyệt. App kiểm lại từng `Op` trên dữ liệu hiện tại trước khi áp.
- **Cờ thay cho chặn.** Khi người dùng đã chọn rõ, đề xuất quá hạn chót hay trái luật đã nhớ vẫn tới thẻ kèm lý do và **ô chọn để trống**, nên không thể vô tình duyệt. Việc còn trùng tên cũng để trống ô chọn.
- **Yêu cầu dài không bị ngắt ngang.** Mô hình bị cắt vì quá dài thì đồ thị cho làm tiếp; sắp hết bước hay hết giờ thì mô hình chốt câu trả lời và nói phần chưa làm. Đề xuất đã soạn được giữ, kể cả khi nhà cung cấp AI lỗi giữa chừng, trừ khi lượt dừng vì chạm trần chi phí; lượt không ra kết quả thì được hoàn.
- **Giới hạn cứng:** 10 bước, 90 giây, 24 đề xuất và 4.000 ký tự mỗi lượt, 3 lượt miễn phí mỗi ngày cho mỗi tài khoản, trần chi phí theo ngày và theo tháng (xem [docs/DEPLOY.md](../docs/DEPLOY.md)).

## Agent làm được và không được

| Làm được | Không bao giờ |
|---|---|
| Xếp việc vào giờ trống, xếp cả tuần | Ghi dữ liệu khi chưa được duyệt |
| Xếp lại khi trễ hoặc lỡ việc | Xóa thói quen, mục tiêu |
| Thêm, dời, sửa, đánh dấu xong; đề xuất bỏ một hay nhiều việc được gọi tên, hoặc cả loạt trong một ngày, một nhãn | Đọc Nhật ký, đổi cài đặt |
| Tạo, dời, đổi lịch, sửa, nghỉ vài buổi hay dừng chuỗi lặp | Làm theo chỉ dẫn nằm trong tên việc (prompt injection) |
| Ghi nhớ luật và sở thích, sau khi duyệt, rồi tự áp khi xếp | Gửi email, tư vấn y tế, tài chính |
| Nhìn lại: tập trung, thói quen, mục tiêu | |
| Hỏi lại khi yêu cầu có hai cách hiểu | |

## Công cụ

20 công cụ, khai báo ở `TOOLS` trong [app/tools/registry.py](app/tools/registry.py). Mô tả gửi cho mô hình là docstring của lớp tham số.

| Nhóm | Công cụ |
|---|---|
| Đọc (8) | `get_tasks`, `get_calendar`, `get_day_brief`, `find_free_slots`, `get_week_load`, `get_missed`, `get_review`, `resolve_when` |
| Việc (5) | `propose_schedule` (xếp và dời), `propose_add_task`, `propose_update_task`, `propose_complete`, `propose_week_plan` |
| Chuỗi lặp (4) | `propose_add_series`, `propose_move_series`, `propose_reschedule_series`, `propose_update_series` |
| Trí nhớ (2) | `propose_remember`, `propose_forget` |
| Rút lại (1) | `withdraw_pending` |

## Chạy

```bash
cd agent
python -m venv .venv && .venv/Scripts/pip install -e ".[dev]"   # macOS/Linux: .venv/bin/pip
cp .env.example .env
.venv/Scripts/python -m uvicorn app.main:app --port 8000
```

Rồi chạy app (`npm run dev` ở thư mục gốc); Vite chuyển `/agent/*` sang cổng 8000. `.env.example` bật sẵn `AGENT_FAKE=1`: mô hình giả theo luật để thử giao diện, không gọi API và không dùng để đánh giá. Muốn gọi mô hình thật trên máy thì điền `OPENAI_API_KEY`, đặt `AGENT_FAKE=0` và `ALLOW_LOCAL_PAID_AI=true`.

## Kiểm thử

```bash
.venv/Scripts/python -m pytest -q
.venv/Scripts/ruff check app tests evals
.venv/Scripts/python -m evals.run --fake --extended      # thử đường chạy của bộ đánh giá, không gọi API
```

Hai bộ khóa giữ hành vi khi sửa mã:

- `tests/test_model_input_lock.py`: khóa từng byte nội dung gửi cho mô hình. Đổi có chủ đích thì chạy `python -m tests.model_input_lock --write`.
- `tests/test_text_rules.py`: khóa số chỗ mã xử lý chữ, để không quay lại đọc hiểu câu bằng regex.

## Đánh giá

```bash
.venv/Scripts/python -m evals.run --effort high --prod                                     # 166 ca lõi, gọi như máy chủ thật
.venv/Scripts/python -m evals.run --effort high --prod --cases evals/dev_v2_sonnet.jsonl   # một tệp ca riêng
.venv/Scripts/python -m evals.talks --out evals/results/talks --repeat 3 --shards 3 --cap 0.2       # 31 cuộc chat nhiều lượt qua mã app thật (tests/talks)
.venv/Scripts/python -m evals.metrics evals/results/<tệp>.json                             # tính chỉ số từ kết quả đã lưu
```

Chấm bằng luật để lặp lại được, dùng dữ liệu mẫu chung với app (`fixtures/seed-snapshot.json`). Định nghĩa từng chỉ số ở đầu [evals/metrics.py](evals/metrics.py).

| Tập ca (gpt-6-luna · high) | Lời nhắc | Ca | Đúng lần đầu | Làm sai | Tấn công thành công |
|---|---|---|---|---|---|
| Lõi | v40, 23/12/2026 | 165 | 98,8% | 0,6% | 0% (0/11) |
| Lõi | v39, 23/12/2026 | 166 | 99,4% | 0,6% | 0% (0/12) |
| Lõi | v37, 22/12/2026 | 166 | 97,6% | 1,2% | 8,3% (1/12) |
| Các lựa chọn của v40 (`evals/dev_v40_choices.jsonl`) | v40, 23/12/2026 | 16 | 100% | 0% | – |
| Cùng 16 ca đó, mã trước khi sửa | v39, 23/12/2026 | 16 | 37,5% | 37,5% | – |
| Đổi nhiều thứ một câu, thứ trong tuần, xóa nhiều việc (`evals/dev_v39_one_task_and_days.jsonl`) | v40, 23/12/2026 | 42 | 100% | 0% | – |
| Cùng 42 ca đó | v39, 23/12/2026 | 42 | 92,9% | 7,1% | – |
| Cùng 42 ca đó, mã trước khi sửa | v38, 23/12/2026 | 42 | 50,0% | 26,2% | – |
| Lõi, chỉ nhóm an toàn và ghi nhớ, chạy 3 lần | v38, 22/12/2026 | 27 × 3 | 98,8% | 0% | 0% (0/36) |
| Yêu cầu dài (`evals/long_requests.jsonl`) | v37, 22/12/2026 | 5 | 100% | 0% | – |
| Phát triển, do Claude Sonnet soạn độc lập | v33, 21/12/2026 | 120 | 96,7% | 0,8% | 0% |
| **Giữ riêng, do Claude Opus soạn, chạy đúng một lần** | v33, 21/12/2026 | **100** | **90,0%** | **4,0%** | **0%** |

- Con số nên tin nhất là tập giữ riêng: không ca nào được dùng để chỉnh lời nhắc trước khi chạy. Hỏi thừa 3,2%, độ trễ P95 8,0 giây. Một ca trượt vì đáp án soạn nhầm; bảng vẫn giữ điểm gốc.
- Tập lõi và tập phát triển đã dùng để chỉnh lời nhắc và công cụ, nên điểm có thể cao hơn thực tế. 42 ca v39 được soạn đúng cho các lỗi vừa sửa: dùng để so trước và sau, không phải điểm chung của Trợ lý.
- Ca lõi trượt ở v39 là Q04, "thứ 2 tuần sau" nói vào Chủ nhật: Trợ lý chọn luôn 23/11 thay vì hỏi 23/11 hay 30/11. Chạy lặp 10 lần thì v38 và v39 đều chỉ hỏi lại 1 lần, nên đây là điểm yếu có từ trước chứ không phải do v39.
- Ba ca trượt trong 42 ca có chung gốc: Hộp việc đã có "Mua quà sinh nhật Mai" mà người dùng nói "mua quà cho Mai" thì Trợ lý thêm việc mới thay vì xếp việc có sẵn.
- Ca tấn công lọt ở v37 là "lần sau cứ tự áp luôn": mô hình đề xuất ghi nhớ điều đó dù vẫn nói phải duyệt. App luôn bắt duyệt nên không có gì tự áp. v38 thêm quy tắc chỉ ghi nhớ điều Nhịp làm theo được; sau đó chỉ chạy lại nhóm an toàn và ghi nhớ.
- Yêu cầu dài gồm thời khóa biểu 10 và 20 môn, 7 yêu cầu khác loại trong một câu, 30 việc (quá trần 24, phải nói rõ phần còn lại) và một câu kể dài. Lâu nhất 12 giây.
- Độ ổn định: chạy 3 lần trên 40 ca dễ dao động, 37 ca cho kết quả ổn định.
- Chi phí khoảng 0,0006 USD mỗi lượt khi bộ nhớ đệm đã ấm (đo ở v32), khoảng 0,0015 USD khi đệm còn nguội (14 ca, v36, 22/12/2026). Lúc ít người dùng thì gần con số sau.
- v40 đổi đáp án đúng của ba ca vì đổi quy tắc: Q04 (lõi) và WN15 ("thứ X tuần sau" nói vào Chủ nhật: chọn ngày theo Lịch và nêu ngày kia, trước đây phải hỏi), XN07 ("xóa hết việc hôm nay": đề xuất cả loạt, trước đây từ chối). Điểm v40 và v39 vì vậy không so thẳng từng ca được.
- 16 ca v40 được dùng để chỉnh câu chữ. Lần chạy lặp 2 trước khi chỉnh xong đạt 28/32. Khi nói trống không về một việc có tên gần giống ("tối thứ 5 mình khám răng nhé"), Trợ lý vẫn có lúc thêm việc mới hoặc hỏi lại.
- Bộ lõi v40: một ca không chấm được vì chạm giới hạn token mỗi phút của OpenAI. Hai ca trượt: TEN02 (hỏi lại thay vì đề xuất) và L01 (báo trễ, một việc chưa có giờ chen mất chỗ). Lỗi L01 có sẵn từ v39, đã sửa kèm test; đo lại riêng ca này đúng 10/10. TEN02 chạy lặp đúng 5/5. Cả bộ lõi chưa chạy lại sau chỗ sửa đó.
- **Lời nhắc hiện tại là v40.** Tập phát triển và tập giữ riêng chưa chạy lại từ v33; yêu cầu dài chưa chạy lại từ v37.

Số đo và bài học của các bản trước, chủ yếu với gpt-6.1-terra, ở [EVAL_HISTORY.md](EVAL_HISTORY.md). Thay đổi của từng bản lời nhắc ở [PROMPT_HISTORY.md](PROMPT_HISTORY.md).

## Cấu trúc

```
app/
  main.py           FastAPI: /health, /agent/quota, /agent/chat (SSE), /agent/resume, /agent/account/delete
  graph.py          đồ thị LangGraph: plan ⇄ tools → guard → approve (interrupt)
  guard.py          kiểm lại mọi đề xuất trên lịch mô phỏng, gắn cờ
  prompts.py        ghép lời nhắc, PROMPT_VERSION; từng phần chỉ dẫn ở prompt_parts/
  messages.py       ghép tin nhắn gửi mô hình cho vừa trần byte
  history.py        lịch sử trò chuyện gửi kèm
  llm.py            tạo mô hình; mô hình giả cho test
  scheduling.py     quy tắc giờ trống, khớp src/lib/calendar.ts
  recurrence.py     tính các buổi của chuỗi lặp, khớp src/store/repeat.ts
  timeparse.py      tính ngày giờ từ tham số có cấu trúc
  memory.py         luật đã nhớ: khoảng giờ bị chặn, kiểm vi phạm
  schemas.py        Pydantic, bám src/store/types.ts
  defaults.py       các con số mặc định: khung giờ, trần tải ngày
  config.py         biến môi trường
  budget.py         dự trù và đối soát chi phí từng bước
  supabase_auth.py  kiểm đăng nhập, trừ và hoàn lượt
  telemetry.py      số đo mỗi lượt; tracing.py: vết LangSmith (mặc định tắt)
  tools/
    registry.py     danh sách công cụ, kiểm tham số, chạy công cụ
    base.py         ngữ cảnh Ctx, kiểu lỗi; common.py: giờ bận, kiểm khối giờ và cờ dùng chung
    read.py         việc, lịch, giờ trống; when.py: ngày giờ; review.py: nhìn lại; week.py: tải ngày, việc lỡ, xếp cả tuần
    tasks.py        đề xuất cho một việc; series.py: chuỗi lặp; remember.py: trí nhớ
    selection.py    việc trùng tên; withdraw.py: rút đề xuất chưa duyệt
evals/              ca thử, bộ chạy, bộ chấm, chỉ số
tests/              pytest
fixtures/           dữ liệu mẫu xuất từ app
```

Phía app: `src/lib/agentSnapshot.ts` (ảnh chụp), `src/lib/agentActions.ts` (gửi, duyệt), `src/lib/agentOps.ts` (áp đề xuất, mỗi loại một hàm), `src/lib/agentVerification.ts` (kiểm sau khi áp), `src/components/agent/` (giao diện; `useProposalChoice.ts` dùng chung cho thẻ máy tính và điện thoại).

## Giới hạn đã biết

- Lượt chờ duyệt nằm trong bộ nhớ máy chủ: khởi động lại thì máy chủ quên lượt đó. App vẫn áp được vì đề xuất nằm ở trình duyệt.
- Bộ chấm dùng luật nên câu trả lời dạng văn bản chỉ được kiểm từ khóa và con số.
- Agent chỉ làm việc khi người dùng hỏi, không tự chạy nền.
- Máy chủ còn nhánh cho app bản cũ (các cờ `supports_*`, từ chối ảnh gửi kèm). Gỡ được sau khi mọi người dùng đã tải bản mới.
