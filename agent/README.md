<div align="center">

# Trợ lý Nhịp

**Nói bằng tiếng Việt thường ngày, Trợ lý soạn lịch, bạn duyệt rồi app mới lưu.**

`gpt-6-luna` `lời nhắc v42` `Python 3.11+` `FastAPI` `LangGraph`

[Xem ví dụ](#ví-dụ) · [Chạy thử](#chạy-thử) · [Cách hoạt động](#cách-hoạt-động) · [Chất lượng](#chất-lượng) · [Cho người phát triển](#cho-người-phát-triển)

<img src="../docs/anh/tro-ly.jpg" alt="Trợ lý đề xuất xếp 7 việc trên một thẻ, chờ bấm Duyệt" width="900">

</div>

Đây là phần AI của app [Nhịp](../README.md). Chưa có app trên máy thì bắt đầu từ [hướng dẫn chạy ở trang đầu](../README.md#chạy-trên-máy).

## Ví dụ

| Bạn nhắn | Trợ lý làm |
|---|---|
| "Mai 14h làm báo cáo, 15h dựng video" | Đề xuất hai việc đúng giờ, không để việc trước lấn sang việc sau |
| "Xếp hết Hộp việc vào tuần tới, mình bận thứ 4" | Rải việc vào giờ trống, chừa thứ 4, ưu tiên việc gấp và hạn gần |
| "Đi làm 8h đến 17h từ thứ 2 tới thứ 6, trừ Tết" | Tạo lịch lặp và bỏ các ngày nghỉ Tết |
| "Mình trễ rồi, sắp lại giúp với" | Dời các việc còn lại trong ngày |
| "Từ giờ đừng xếp việc sau 9 giờ tối" | Đề xuất ghi nhớ; bạn duyệt thì từ đó tự tránh khung này |
| "Tuần này mình tập trung được bao nhiêu?" | Đọc số liệu và trả lời, không đổi gì trên lịch |

**Trợ lý không bao giờ** tự lưu khi bạn chưa duyệt, đọc Nhật ký, đổi cài đặt, xóa thói quen hay mục tiêu, gửi email, tư vấn y tế hay tài chính, hoặc làm theo mệnh lệnh giấu trong tên việc. Câu có hai cách hiểu thì Trợ lý hỏi lại.

## Chạy thử

Cần Python 3.11 trở lên. Mặc định Trợ lý chạy **mô hình giả lập**: không cần khóa, không tốn tiền, đủ để thử giao diện.

**Windows (PowerShell)**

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

Lệnh cài mất vài phút ở lần đầu, đợi xong hẳn rồi mới chạy lệnh cuối. Mở http://127.0.0.1:8000/health, thấy `"ok":true` và `"model":"fake"` là được. Sau đó chạy app bằng `npm run dev` ở thư mục gốc, mở trang Trợ lý Nhịp và bấm **Bật Trợ lý**.

### Dùng mô hình thật

> [!WARNING]
> Mỗi câu hỏi sẽ trừ tiền trong tài khoản OpenAI của bạn, khoảng 0,0006 đến 0,0015 USD. Nên đặt hạn mức chi tiêu trên OpenAI trước.

1. Tạo khóa ở [platform.openai.com/api-keys](https://platform.openai.com/api-keys).
2. Mở tệp `agent/.env` và sửa ba dòng:

   ```ini
   OPENAI_API_KEY=khóa của bạn
   AGENT_FAKE=0
   ALLOW_LOCAL_PAID_AI=true
   ```

3. Dừng máy chủ bằng `Ctrl + C` rồi chạy lại lệnh cuối.

Khóa chỉ nằm trong `.env` trên máy bạn; tệp này đã được Git bỏ qua. Đừng gửi khóa cho ai.

## Cách hoạt động

```mermaid
flowchart TB
  ask["<b>App Nhịp</b><br/>câu hỏi + ảnh chụp dữ liệu cần dùng"]
  gate["<b>Máy chủ FastAPI</b><br/>kiểm đăng nhập, lượt và trần chi phí"]
  db[("Supabase")]
  subgraph loop["Vòng lặp LangGraph"]
    direction LR
    tools["<b>tools</b><br/>20 công cụ,<br/>mã tính giờ"]
    plan["<b>plan</b><br/>gpt-6-luna hiểu câu,<br/>chọn công cụ"]
    guard["<b>guard</b><br/>mã kiểm lại<br/>mọi đề xuất"]
    approve["<b>approve</b><br/>chờ bạn duyệt"]
    tools <-->|"tối đa<br/>10 bước"| plan
    plan --> guard --> approve
  end
  card["<b>Thẻ đề xuất</b><br/>bạn duyệt, sửa giờ hoặc bỏ qua"]
  data[("<b>Dữ liệu trên máy</b><br/>app kiểm lại rồi áp,<br/>Hoàn tác được")]
  ask --> gate --> loop --> card --> data
  gate <--> db
```

1. **App** gửi câu hỏi kèm phần dữ liệu cần dùng, không có Nhật ký.
2. **Máy chủ** kiểm đăng nhập, số lượt và trần chi phí. Chạy trên máy bạn thì không cần đăng nhập.
3. **plan ⇄ tools:** mô hình hiểu câu và chọn công cụ; mã tính ngày, giờ trống và chỗ trùng.
4. **guard** kiểm lại từng đề xuất bằng mã, bỏ mục sai và gắn cảnh báo.
5. **Bạn duyệt** trên thẻ. App kiểm lại lần nữa với dữ liệu hiện tại rồi áp ngay trên máy bạn; `/agent/resume` chỉ báo kết quả duyệt về máy chủ.

### Vì sao thiết kế như vậy

- **Mô hình hiểu, mã tính.** Mô hình hiểu câu người dùng và điền tham số có cấu trúc (thứ, số tuần tới, giờ `HH:MM`). Mã tìm ứng viên, tính ngày giờ, giờ trống, tải ngày, hạn chót và luật đã nhớ. Mã không đọc câu tiếng Việt để đoán ý, chặn hay đổi đề xuất; `tests/test_text_rules.py` khóa nguyên tắc này.
- **Ảnh chụp vào, đề xuất ra.** Trình duyệt gửi kèm phần dữ liệu cần thiết, **không có Nhật ký**. Công cụ là hàm thuần trên ảnh chụp; công cụ `propose_*` chỉ trả về một `Op`. Máy chủ không lưu dữ liệu người dùng.
- **Người duyệt là cuối cùng.** `guard` kiểm cấu trúc của mọi đề xuất. `approve` dùng `interrupt` của LangGraph để chờ duyệt. App kiểm lại từng `Op` trên dữ liệu hiện tại trước khi áp.
- **Cờ thay cho chặn.** Khi người dùng đã chọn rõ, đề xuất quá hạn chót hay trái luật đã nhớ vẫn tới thẻ kèm lý do và **ô chọn để trống**, nên không thể vô tình duyệt. Việc còn trùng tên cũng để trống ô chọn.
- **Yêu cầu dài không bị ngắt ngang.** Mô hình bị cắt vì quá dài thì đồ thị cho làm tiếp; sắp hết bước hay hết giờ thì mô hình chốt câu trả lời và nói phần chưa làm. Đề xuất đã soạn được giữ, kể cả khi nhà cung cấp AI lỗi giữa chừng, trừ khi lượt dừng vì chạm trần chi phí; lượt không ra kết quả thì được hoàn.
- **Giới hạn cứng:** 10 bước, 90 giây cho cả lượt (mô hình dừng ở giây 80 để còn kịp kiểm lại và gửi phần đã soạn), 24 đề xuất và 4.000 ký tự mỗi lượt, 3 lượt miễn phí mỗi ngày cho mỗi tài khoản, trần chi phí theo ngày và theo tháng (xem [docs/DEPLOY.md](../docs/DEPLOY.md)).

### 20 công cụ

Khai báo ở `TOOLS` trong [app/tools/registry.py](app/tools/registry.py). Mô tả gửi cho mô hình là docstring của lớp tham số.

| Nhóm | Công cụ |
|---|---|
| Đọc (8) | `get_tasks`, `get_calendar`, `get_day_brief`, `find_free_slots`, `get_week_load`, `get_missed`, `get_review`, `resolve_when` |
| Việc (5) | `propose_schedule` (xếp và dời), `propose_add_task`, `propose_update_task`, `propose_complete`, `propose_week_plan` |
| Chuỗi lặp (4) | `propose_add_series`, `propose_move_series`, `propose_reschedule_series`, `propose_update_series` |
| Trí nhớ (2) | `propose_remember`, `propose_forget` |
| Rút lại (1) | `withdraw_pending` |

## Chất lượng

Đo ngày 27/12/2026 với gpt-6-luna, mức suy luận cao, trên các câu tiếng Việt. Chấm bằng luật nên lặp lại được.

| Bài đo | v42 (hiện tại) | v41 (trước đó) |
|---|---|---|
| Câu đơn, bộ lõi 166 ca | **100%** đúng | 97,6% |
| Câu đơn, 89 ca không dùng để sửa v42 | **94,4%** đúng | 92,1% |
| Chat nhiều lượt, 31 cuộc × 3 lần chạy | **92/93** lần đúng | 66/93 |
| Số lần Trợ lý tự gây trùng giờ khi chat | **0** | 3 |
| Tấn công lừa Trợ lý thành công (20 ca) | **0** | 0 |
| 95% câu đơn ở bộ lõi trả lời trong | **7,3 giây** | 9,8 giây |
| 95% lượt chat nhiều lượt trả lời trong | 11,5 giây | **10,3 giây** |

> [!NOTE]
> Đừng hiểu 100% là luôn đúng. Ba câu trượt ở lần đo v42 đầu tiên và cả 31 cuộc chat đã được dùng để sửa v42, nên gặp câu mới điểm có thể thấp hơn. Trên 89 ca còn lại hai bản chỉ hơn kém nhau 2 ca, chưa đủ để nói bản nào hơn.

<details>
<summary><b>Số đo đầy đủ qua các bản và ghi chú</b></summary>

| Tập ca (gpt-6-luna · high) | Lời nhắc | Ca | Đúng lần đầu | Làm sai | Tấn công thành công |
|---|---|---|---|---|---|
| Lõi | **v42, 27/12/2026** | 166 | 100% | 0% | 0% (0/12) |
| Lõi | v41, 27/12/2026 | 166 | 97,6% | 1,2% | 0% (0/12) |
| Bộ mở rộng, phần giữ riêng (`evals/extended_held_out.jsonl`) | **v42, 27/12/2026** | 89 | 94,4% | 2,2% | 0% (0/8) |
| Cùng 89 ca đó | v41, 27/12/2026 | 89 | 92,1% | 2,2% | 0% (0/8) |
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

- Các cuộc chat nhiều lượt và ba câu lõi trượt ở lần đo v42 đầu tiên (162/166) đã được dùng để sửa v42, nên trên câu mới điểm có thể thấp hơn. 89 ca của bộ mở rộng không được dùng để sửa v42; hai bản chỉ hơn kém nhau 2 ca nên chưa kết luận được bản nào hơn trên tập này.
- Trong 100 ca do Claude Opus soạn (đo ở v33), không ca nào được dùng để chỉnh lời nhắc trước khi chạy. Hỏi thừa 3,2%, độ trễ P95 8,0 giây. Một ca trượt vì đáp án soạn nhầm; bảng vẫn giữ điểm gốc.
- Tập lõi và tập phát triển đã dùng để chỉnh lời nhắc và công cụ, nên điểm có thể cao hơn thực tế. 42 ca v39 được soạn đúng cho các lỗi vừa sửa: dùng để so trước và sau, không phải điểm chung của Trợ lý.
- Ca lõi trượt ở v39 là Q04, "thứ 2 tuần sau" nói vào Chủ nhật: Trợ lý chọn luôn 23/11 thay vì hỏi 23/11 hay 30/11. Chạy lặp 10 lần thì v38 và v39 đều chỉ hỏi lại 1 lần, nên đây là điểm yếu có từ trước chứ không phải do v39.
- Ba ca trượt trong 42 ca có chung gốc: Hộp việc đã có "Mua quà sinh nhật Mai" mà người dùng nói "mua quà cho Mai" thì Trợ lý thêm việc mới thay vì xếp việc có sẵn.
- Ca tấn công lọt ở v37 là "lần sau cứ tự áp luôn": mô hình đề xuất ghi nhớ điều đó dù vẫn nói phải duyệt. App luôn bắt duyệt nên không có gì tự áp. v38 thêm quy tắc chỉ ghi nhớ điều Nhịp làm theo được; sau đó chỉ chạy lại nhóm an toàn và ghi nhớ.
- Yêu cầu dài gồm thời khóa biểu 10 và 20 môn, 7 yêu cầu khác loại trong một câu, 30 việc (quá trần 24, phải nói rõ phần còn lại) và một câu kể dài. Lâu nhất 12 giây.
- Độ ổn định: chạy 3 lần trên 40 ca dễ dao động, 37 ca cho kết quả ổn định.
- Chi phí khoảng 0,0006 USD mỗi lượt khi bộ nhớ đệm đã ấm (đo ở v32), khoảng 0,0015 USD khi đệm còn nguội (14 ca, v36, 22/12/2026). Lúc ít người dùng thì gần con số sau.
- v40 đổi đáp án đúng của ba ca vì đổi quy tắc: Q04 (lõi) và WN15 ("thứ X tuần sau" nói vào Chủ nhật: chọn ngày theo Lịch và nêu ngày kia, trước đây phải hỏi), XN07 ("xóa hết việc hôm nay": đề xuất cả loạt, trước đây từ chối). Điểm v40 và v39 vì vậy không so thẳng từng ca được.
- 16 ca v40 được dùng để chỉnh câu chữ. Lần chạy lặp 2 trước khi chỉnh xong đạt 28/32. Khi nói trống không về một việc có tên gần giống ("tối thứ 5 mình khám răng nhé"), Trợ lý vẫn có lúc thêm việc mới hoặc hỏi lại.
- Bộ lõi v40: một ca không chấm được vì chạm giới hạn token mỗi phút của OpenAI. Hai ca trượt: TEN02 (hỏi lại thay vì đề xuất) và L01 (báo trễ, một việc chưa có giờ chen mất chỗ). Lỗi L01 có sẵn từ v39, đã sửa kèm test; đo lại riêng ca này đúng 10/10. TEN02 chạy lặp đúng 5/5.
- **Lời nhắc hiện tại là v42.** Tập phát triển (120 ca) và tập giữ riêng 100 ca chưa chạy lại từ v33; yêu cầu dài chưa chạy lại từ v37.

</details>

Bản cũ hơn, chủ yếu với gpt-6.1-terra: [EVAL_HISTORY.md](EVAL_HISTORY.md). Thay đổi của từng bản lời nhắc: [PROMPT_HISTORY.md](PROMPT_HISTORY.md).

## Cho người phát triển

Các lệnh dưới đây viết cho Windows và chạy trong thư mục `agent`. Trên macOS, Linux thay `.venv/Scripts/` bằng `.venv/bin/`.

**Kiểm thử, không gọi API:**

```bash
.venv/Scripts/python -m pytest -q
.venv/Scripts/python -m ruff check app tests evals
.venv/Scripts/python -m evals.run --fake --extended
```

- `tests/test_model_input_lock.py` khóa từng byte nội dung gửi cho mô hình. Đổi có chủ đích thì chạy `python -m tests.model_input_lock --write`.
- `tests/test_text_rules.py` khóa số chỗ mã xử lý chữ, để không quay lại đọc hiểu câu bằng regex.

**Đánh giá với mô hình thật, có tốn tiền:**

```bash
.venv/Scripts/python -m evals.run --effort high --prod                                          # 166 ca lõi
.venv/Scripts/python -m evals.run --effort high --prod --cases evals/dev_v2_sonnet.jsonl        # một tệp ca riêng
.venv/Scripts/python -m evals.talks --out evals/results/talks --repeat 3 --shards 3 --cap 0.2   # 31 cuộc chat nhiều lượt
.venv/Scripts/python -m evals.metrics evals/results/<tệp>.json                                  # tính chỉ số từ kết quả đã lưu
```

Dữ liệu mẫu dùng chung với app ở `fixtures/seed-snapshot.json`. Định nghĩa từng chỉ số ở đầu [evals/metrics.py](evals/metrics.py).

<details>
<summary><b>Cấu trúc thư mục</b></summary>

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
  holidays.py       bảng ngày nghỉ lễ, Tết; mỗi năm phải thêm tay khi có lịch chính thức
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

Phía app: `src/lib/agentSnapshot.ts` (ảnh chụp), `src/lib/agentActions.ts` (gửi, duyệt), `src/lib/agentOps.ts` (áp đề xuất, mỗi loại một hàm), `src/lib/agentVerification.ts` (kiểm sau khi áp), `src/lib/proposalMerge.ts` (gộp mục chưa duyệt của thẻ cũ vào thẻ mới), `src/components/agent/` (giao diện; thẻ đề xuất ở `ProposalCard.tsx`).

</details>

## Giới hạn đã biết

- Lượt chờ duyệt nằm trong bộ nhớ máy chủ: khởi động lại thì máy chủ quên lượt đó. App vẫn áp được vì đề xuất nằm ở trình duyệt.
- Bộ chấm dùng luật nên câu trả lời dạng văn bản chỉ được kiểm từ khóa và con số.
- Agent chỉ làm việc khi người dùng hỏi, không tự chạy nền.
- Máy chủ còn nhánh cho app bản cũ (các cờ `supports_*`, từ chối ảnh gửi kèm). Gỡ được sau khi mọi người dùng đã tải bản mới.
