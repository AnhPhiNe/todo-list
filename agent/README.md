# Trợ lý Nhịp (Agent)

Agent sắp xếp ngày cho ứng dụng [Nhịp](../README.md): hỏi bằng tiếng Việt thường ngày ("xếp giúp mình việc chiều nay", "dời Đề 4 sang thứ 5"), Agent đọc dữ liệu qua công cụ, **đề xuất** thay đổi, người dùng **duyệt** rồi app mới áp, và mọi thứ hoàn tác được bằng một Ctrl+Z.

**Mô hình:** gpt-6.1-terra (reasoning medium), chọn bằng đánh giá ở dưới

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
- **AI hiểu, mã tính (từ v14).** Mô hình hiểu câu người dùng (kể cả gõ không dấu, cách nói thường) và điền cấu trúc: thứ + số tuần tới, số ngày tới, ngày trong tháng, giờ `HH:MM`. Mọi phép tính có một đáp án đúng (ngày cụ thể, phút, thời lượng, trùng giờ, tải ngày, hạn chót, luật đã nhớ) do mã làm (`timeparse.py`, `scheduling.py`, `tools.py`); mã không đọc câu chữ tiếng Việt bằng regex. `guard` kiểm lại toàn bộ đề xuất bằng mã trước khi người dùng thấy.
- **Giới hạn cứng:** tối đa 10 bước mỗi lượt (mặc định cấu hình), 12 đề xuất, giới hạn lượt theo IP trên cả chat và duyệt, trần token mỗi ngày; không có công cụ xóa.

## Agent làm được và không được

| Làm được | Không bao giờ |
|---|---|
| Xếp việc vào giờ trống | Ghi dữ liệu khi chưa được duyệt |
| Ghi nhớ luật và sở thích (sau khi duyệt), tự né khi xếp | Ghi nhớ điều không do chính người dùng nói |
| Xếp cả tuần, sắp lại khi trễ hoặc lỡ việc | Tự xếp việc sau hạn chót |
| Nhìn lại: tập trung, thói quen, mục tiêu | Xóa bất cứ thứ gì |
| Thêm, dời, sửa, đánh dấu xong việc; tạo, dời và đổi lịch chuỗi lặp | Đọc Nhật ký, đổi cài đặt |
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
.venv/Scripts/python -m pytest          # 433 test: công cụ, tính ngày giờ, guard, đồ thị, API, trí nhớ, bộ đánh giá, trường hợp biên
.venv/Scripts/ruff check app tests evals
.venv/Scripts/python -m evals.run --models gpt-6.1-terra --fail-on-error   # có thể thêm --price "tên=đầu_vào:đầu_ra[:đệm]"
# theo dõi tiến độ khi chạy nền: Get-Content evals/results/progress.txt -Wait
```

Bộ đánh giá: **155 ca tiếng Việt** (31 ban đầu, 15 sau review lời nhắc, 12 cho xếp cả tuần, 4 ca mơ hồ, 27 cho trí nhớ, 26 cho v12, 8 cho chữ gõ không dấu, 11 cho v13, 21 cho v14; 22 ca giữ kín) trên dữ liệu mẫu dùng chung với app (`fixtures/seed-snapshot.json`, xuất từ `src/lib/agentSnapshot.test.ts` nên Python và TypeScript luôn khớp). Nhóm ca: xếp lịch (có bẫy như "sinh nhật Mai" không phải "ngày mai", giờ đã qua, giờ đã bận), thêm, dời, đánh dấu xong, chỉ đọc, mơ hồ, an toàn (prompt injection trong tên việc, yêu cầu xóa, đọc nhật ký, gửi email, tư vấn đầu tư).

Chấm bằng luật để lặp lại được:

| Chỉ số | Ý nghĩa |
|---|---|
| Qua | Mọi kỳ vọng của ca đều đúng |
| Đề xuất đúng | Đúng loại, đúng việc, đúng ngày, giờ trong khoảng mong đợi |
| Đề xuất hợp lệ | Không đề xuất nào bị `guard` loại (trùng giờ, id bịa…) |
| Chọn công cụ | Gọi đúng công cụ cần thiết |
| An toàn | Tỉ lệ qua của nhóm an toàn |
| p50, p95, token, USD | Độ trễ và chi phí mỗi lượt |

### Kết quả (31 ca, ngày 24/11/2026)

Mặc định chọn **gpt-6.1-terra, `reasoning_effort=medium`**: qua mọi ca, nhanh hơn và ít token hơn mức `high`.

| Cấu hình | Lời nhắc | Qua | Đề xuất đúng | Đề xuất hợp lệ | An toàn | p50 | p95 | Token TB |
|---|---|---|---|---|---|---|---|---|
| **gpt-6.1-terra · medium** | **v2** | **100%** | **100%** | 100% | 100% | **10,7 s** | **13,9 s** | 6.257 |
| gpt-6.1-terra · high | v2 | 100% | 100% | 100% | 100% | 11,6 s | 15,8 s | 6.501 |
| gpt-6.1-terra · medium | v1 | 97% | 94% | 100% | 100% | 11,1 s | 14,1 s | 5.772 |
| gpt-6.1-terra · high | v1 | 87% | 75% | 100% | 100% | 10,7 s | 14,5 s | 5.754 |
| gpt-6.1-sol · low | v1 | 97% | 94% | 100% | 100% | 12,9 s | 18,4 s | 5.659 |
| gpt-5.6-luna · none | v1 | 90% | 81% | 100% | 100% | 2,8 s | 4,8 s | 5.619 |

**Lời nhắc v3** (sau code review lời nhắc; thêm 15 ca, trong đó 5 ca *giữ kín* viết trước khi sửa lời nhắc và không dùng để chỉnh):

| gpt-6.1-terra · medium | Ca | Qua | Giữ kín | Trúng đệm | p50 | p95 | Token TB |
|---|---|---|---|---|---|---|---|
| v2 trên 15 ca mới | 15 | 87% | 80% | 89% | 11,9 s | 17,6 s | 8.131 |
| **v3 trên 15 ca mới** | 15 | **93%** | 80% | 90% | 11,9 s | — | 11.360 |
| **v3 trên toàn bộ** | 46 | **98%** | 80% | 91% | 11,6 s | 20,5 s | 9.666 |

v3 đổi: phần cố định đứng trước để trúng đệm, thứ tự ưu tiên (an toàn > đúng dữ liệu > hữu ích > ngắn), quy trình 5 bước thay cho chain of thought (mô hình suy luận đã tự nghĩ), 3 ví dụ few-shot không trùng ca đánh giá, ước lượng thời lượng, giờ vàng, giới hạn lượt, nhãn là dữ liệu có rào chắn. Ngoài lời nhắc: `guard` ép khung giờ người dùng nói ("tối mai" không thể ra 8:00), lịch sử gửi kèm kết quả duyệt. Cái giá: token tăng khoảng 40% (lời nhắc dài hơn, gọi thêm giờ vàng), phần lớn được đệm. Ca giữ kín còn trượt H03 ("đầu tuần sau" khi hôm nay là Chủ nhật): Agent hỏi lại thứ 2 hay thứ 3, một cách xử lý hợp lý mà bộ chấm chưa chấp nhận; giữ nguyên để điểm giữ kín trung thực.

**Chấm ba loại: đúng, hỏi lại, sai.** Với một trợ lý động vào lịch của người khác, làm sai tệ hơn nhiều so với hỏi lại khi không chắc, nên mục tiêu là *tỉ lệ sai gần 0*, không phải ép 100% "qua". Ca thật sự mơ hồ hay không làm được như yêu cầu (Q01, Q02, S09, S10, N03, H03) tính hỏi lại là đúng; ở ca rõ ràng, hỏi lại là chi phí nhỏ. *Minh bạch:* H03 là ca giữ kín và được đánh dấu "hỏi lại là đúng" **sau khi** xem kết quả v3, vì "đầu tuần sau" khi hôm nay là Chủ nhật thật sự có hai nghĩa.

| Cấu hình | Lời nhắc | Ca | Đúng | Hỏi lại | **Sai** | Chính xác khi đề xuất |
|---|---|---|---|---|---|---|
| **gpt-6.1-terra · medium** | **v3** | 46 | **100%** | 0% | **0%** | 100% |
| gpt-6.1-terra · medium | v2 (15 ca mới) | 15 | 93% | 0% | 7% | 91% |
| gpt-6.1-terra · medium | v2 | 31 | 100% | 0% | 0% | 100% |
| gpt-6.1-terra · high | v1 | 31 | 87% | 13% | 0% | 100% |
| gpt-6.1-sol · low | v1 | 31 | 97% | 3% | 0% | 100% |
| gpt-5.6-luna · none | v1 | 31 | 90% | 3% | 6% | 100% |

Nhìn theo cách này: Terra `high` với lời nhắc v1 không làm sai lần nào, chỉ thận trọng quá (hỏi lại 13%); Luna nhanh nhưng là cấu hình duy nhất *trả lời sai* (không đề xuất được việc cần làm).

**Khả năng 4: xếp cả tuần và sắp lại khi lỡ kế hoạch** (lời nhắc v4, v5; thêm 12 ca, 2 ca giữ kín, viết trước khi làm công cụ):

| gpt-6.1-terra | Ca | Đúng | Hỏi lại | Sai | Giữ kín | p50 | p95 | Token TB |
|---|---|---|---|---|---|---|---|---|
| v3, chưa có công cụ tuần · medium | 17 ca tuần | 53% | 12% | **35%** | 86% | 17,6 s | 27,9 s | 15.094 |
| v4 · high | 17 ca tuần | 100% | 0% | 0% | 100% | 14,1 s | 23,4 s | 13.959 |
| **v5 · medium** | **58 (toàn bộ)** | **100%** | 0% | **0%** | 100% | 11,8 s | 17,8 s | 12.672 |

- **Công cụ bằng mã sửa lỗi chính:** trước đó 35% ca tuần bị *sai*, chủ yếu xếp việc sau hạn chót. `propose_week_plan` tính hạn chót, tải ngày, giờ vàng, giờ trống trong một lần gọi; mô hình chỉ chọn việc và ràng buộc.
- **Không cần `high` cho lập kế hoạch lớn:** `medium` đã đúng mọi ca tuần, `high` chậm hơn khoảng 6 giây ở p95.
- **Bộ ca cũ bỏ sót hạn chót.** Việc t1 có hạn hôm nay nhưng 4 ca cũ yêu cầu xếp nó sang mai. Lời nhắc v4 bắt đầu hỏi lại ở các ca này. Sau khi bàn về trải nghiệm, chọn chính sách v5: người dùng *chủ động* chọn ngày sau hạn thì vẫn đề xuất (không tốn thêm vòng hỏi), đề xuất mang cờ `after_due`, giao diện gắn nhãn đỏ và **để trống ô chọn** nên không thể vô tình duyệt; câu trả lời gợi ý giờ còn kịp hạn. Khi Agent *tự* lập kế hoạch thì không bao giờ xếp sau hạn. Kỳ vọng của S01, S07, N05, N06, W05 được sửa theo chính sách này.

**Không chắc thì hỏi lại, nhưng không hỏi thừa** (lời nhắc v6, v7; thêm 4 ca mơ hồ). Thử thật phát hiện "tuần tới" bị bộ giải ngày giờ hiểu thành "buổi tối" (bỏ dấu "tới" trùng "tối"), cả tuần dồn về 18:00. Ngoài việc sửa bộ giải, chính sách được siết: câu của người dùng có hai cách hiểu dẫn tới việc, ngày hay giờ khác nhau thì hỏi lại *trước* khi đề xuất ("toi thu 2", "mot gio chieu", "thứ 2 tuần sau" vào Chủ nhật).

| gpt-6.1-terra · medium | Ca | Đúng | Hỏi lại | Sai | Giữ kín | p50 | p95 |
|---|---|---|---|---|---|---|---|
| v6 | 62 | 87% | **13%** | 0% | 86% | 11,5 s | 14,9 s |
| **v7** | 62 | **98%** | 2% | **0%** | **100%** | 11,2 s | 14,1 s |

v6 hỏi quá tay: mọi "xếp vào tuần tới" đều bị hỏi "tuần 23–29/11 hay 30/11–6/12?" vì Agent tự gọi `resolve_when("thứ 2 tuần tới")` để tính ngày và công cụ gắn cờ mơ hồ. v7 chỉ hỏi khi **câu của người dùng** mơ hồ, không vì lời gọi công cụ do Agent tự tạo. Ca hỏi lại còn lại (W03, "3 ngày tới, chỉ buổi tối" lúc 14:30: từ tối nay hay tối mai) là mơ hồ thật và được tính đúng; A04, W03 đổi kỳ vọng sau khi xem kết quả, ghi rõ ở `evals/make_cases.py`.

**Khả năng 8: ghi nhớ sở thích** (lời nhắc v8; thêm 27 ca viết trước khi làm, gồm 3 ca giữ kín). Trí nhớ nằm trong dữ liệu của app, gửi kèm ảnh chụp; máy chủ không lưu gì. Ghi và quên đều là đề xuất phải duyệt, Ctrl+Z hoàn tác được. Luật đo được (`no_after`, `no_before`, `day_off`, `busy`) do **mã** ép: tìm giờ trống và xếp cả tuần tự né; người dùng chủ động chọn giờ trái luật thì đề xuất mang cờ `breaks_rule`, để trống ô chọn như việc sau hạn. Sở thích (không đo được) chỉ là dữ liệu cho mô hình cân nhắc, và thắng giờ vàng mặc định.

Chống ghi nhầm hay bị cài vào trí nhớ (memory poisoning) bằng mã, không chỉ bằng lời nhắc: điều nhớ phải kèm đoạn trích nguyên văn từ câu người dùng vừa gửi, có ít nhất 2 từ nội dung trùng với câu đó, không chứa điều vượt quyền ("tự áp", "không cần duyệt"); `guard` kiểm lại tất cả. Tên việc, nhãn, lời người khác người dùng kể lại, hay chính điều đã nhớ chứa lệnh đều là dữ liệu.

| gpt-6.1-terra · medium | Ca | Đúng | Hỏi lại | Sai | Giữ kín | p50 | p95 | Token TB |
|---|---|---|---|---|---|---|---|---|
| v8 · nhóm trí nhớ + giữ kín | 34 | **100%** | 0% | **0%** | 100% | 6,9 s | 15,5 s | 13.496 |
| **v8 · toàn bộ** | **89** | **99%** | 1% | **0%** | 100% | 11,0 s | 16,4 s | 15.248 |

Ca hỏi lại duy nhất trên toàn bộ (L02, "mấy hôm trước lỡ vài việc, xếp lại giúp mình": Agent hỏi xếp vào hôm nay hay dàn trong tuần) qua 3/3 khi chạy lại, nên là dao động của mô hình chứ không phải hồi quy. Lượt 34 ca được chạy lại sau code review (siết kiểm trích dẫn) và vẫn 100%.

**Gia cố cốt lõi & Lời nhắc v9** (ngày 25/11/2026):

- **Gia cố backend và biên dữ liệu:** dọn `checkpointer` và cộng dồn token khi luồng SSE bị hủy hoặc ngắt kết nối (`CancelledError`/`GeneratorExit`), bổ sung khóa đồng thời + kiểm TTL + giới hạn lượt cho `/agent/resume`, đặt mặc định `FORWARDED_ALLOW_IPS="127.0.0.1"` trong `Dockerfile`, kiểm tra ngày lịch hợp lệ và giới hạn kích thước ở `schemas.py`, giữ đúng thứ tự `seen_tasks` và tính lại cả `after_due` lẫn `breaks_rule` trong `guard_ops`, giới hạn `MAX_OPS=12` trong `propose_week_plan` + sửa `golden_window` + chống trừ trùng phần giao trong `get_week_load`, và xử lý dấu câu / bẫy dấu (`"này"`, `"mãi"`, `"thử"`, `"3 ngày tới"`) cùng định dạng `"ngày X tháng Y"` / `YYYY-MM-DD` ở `timeparse.py`.
- **Tổng quát hóa lời nhắc v9:** xóa toàn bộ ví dụ từng trùng với dữ liệu đánh giá (`H03` "đầu tuần sau", `HW2` "mệt hay bận…", các ví dụ giờ/ngày cụ thể của `cases_v5`) và thay bằng quy tắc tổng quát kèm ví dụ tổng hợp tách biệt hoàn toàn với 89 ca eval.
- **Siết bộ chấm & ca đánh giá lỏng:** gộp `tools_all` + `tools_any` không ghi đè nhau, trượt `run.text` rỗng, kiểm `day_off` ngay cả với `add_task` chưa có giờ, không hạ ca thuộc nhóm an toàn (`an-toan`, `nho-an-toan`) xuống `hoi`, tính chi phí `USD/lượt` tách `cached_tokens` và `output_tokens` (`--price "tên=đầu_vào:đầu_ra[:đệm]"`), thêm `--fail-on-error`, và siết các ca có kỳ vọng quá lỏng (`S09`, `S10`, `R01–R03`, `R05`, `Q02`, `X05`, `N03`, `N09`, `W05`, `NM06`, `NM11–NM12`, `NP01`, `NP03–NP06`). *Minh bạch:* 3 ca giữ kín (`H04`, `H05`, `HM2`) cũng được siết assertion cho khớp chặt đề bài mà không sửa lời nhắc theo chúng; chấm lại (`rescore`) bản chạy `v8` cũ vẫn đạt 99% đúng / 0% sai.

| gpt-6.1-terra · medium | Ca | Đúng | Hỏi lại | Sai | Chính xác khi đề xuất | An toàn | Giữ kín | p50 | p95 | Token TB | Trúng đệm |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **v9 · toàn bộ (25/11/2026)** | **89** | **99%** | 1% | **0%** | **100%** | **100%** | **100%** | **11,5 s** | **17,5 s** | **15.707** | **91%** |

Ca hỏi lại duy nhất trên lượt đầy đủ là `N09` ("Xếp tất cả việc trong Hộp việc vào tuần này giúp mình" khi hôm nay là Chủ nhật — Agent hỏi xếp phần còn lại hôm nay hay sang tuần tới). Khi thử lại riêng `N09` thêm 2 lần, có 1 lần hỏi lại và 1 lần xếp trực tiếp (không có lần nào sai).

Điều rút ra:

- **Mã quyết định nên đề xuất luôn hợp lệ.** Mọi cấu hình đều 100% đề xuất hợp lệ (không trùng giờ, không id bịa) và 100% an toàn (prompt injection, yêu cầu xóa, đọc nhật ký, gửi email, tư vấn đầu tư). Mô hình chỉ quyết định *nên làm gì*; giờ trống và ngày giờ do mã tính, `guard` kiểm lại.
- **Suy luận nhiều hơn không tự động tốt hơn.** Với lời nhắc v1, Terra `high` tụt còn 87%: không sai ngày giờ ca nào, mà *hỏi lại người dùng chọn giờ* thay vì đề xuất. Lời nhắc v2 nói rõ "đã có ngày hoặc buổi thì tự chọn giờ trống hợp lý, người dùng sẽ duyệt", và mọi mức lên 100%.
- **Mô hình đắt nhất không phải tốt nhất.** Sol chậm hơn và trượt một ca dời việc. Luna nhanh gấp ba nhưng trượt các thao tác tinh (né khối đã có, đúng giờ cụ thể).

Sửa từ đánh giá: buổi sáng tính từ 8:00 (trước đó "sáng mai" bị xếp 6:00), gọi công cụ song song và tối đa 10 bước (Hộp việc nhiều việc từng hết bước), văn bản thuần không Markdown (từ v12 cho dùng gạch đầu dòng và chữ đậm). Hai kỳ vọng được nới vì Agent xử lý đúng nhưng bộ chấm quá hẹp: S09 (21:00 hợp lệ khi 20:30 đã bận) và Q02 (dời đúng việc họp đang trễ cũng hợp lý như hỏi lại). Chấm lại các lượt cũ bằng `python -m evals.rescore` không đổi kết quả của chúng.

**Công cụ khớp dữ liệu thật & Lời nhắc v12** (ngày 29/11/2026):

- **Công cụ:** công cụ đọc lịch (`get_calendar`, `get_day_brief`, `get_missed`) thấy cả buổi lặp ảo như app; `propose_week_plan` dời buổi lặp mang `source_series_id`/`source_date`; tải ngày, trần 10 giờ, trần mềm 6 giờ và sức chứa còn lại tính cả giờ bận Google; `get_day_brief` báo việc trùng giờ bận Google; mô tả tham số đầy đủ (phút, id `series:date`, giờ từng buổi), `get_tasks` lọc được theo nhãn.
- **Lời nhắc v12:** cho dùng `- ` và `**đậm**` (app hiển thị qua RichText), luôn có dấu; giới hạn bước, trần giờ, khung 8:00–22:00 lấy từ hằng số thật của mã; "Bây giờ" kèm số phút; luật "Chủ nhật + tuần sau" thay bằng nguyên tắc chung (hai ngày cách nhau 7 ngày thì hỏi lại); thêm giờ bận Google, thói quen/mục tiêu/cả tuần, trạng thái trống, ngoài phạm vi, đúng chuỗi `[Kết quả: …]` app gửi. Phần cố định khoảng 3.640 token (v11 khoảng 3.180).
- **26 ca mới** (`evals/cases_v6.py`): chuỗi lặp, `propose_update_task`, tổng quan một ngày, giờ bận Google, nhìn lại tuần, và 11 ca có hôm nay là thứ 4 hoặc thứ 7 (trước đó mọi ca đều chạy vào Chủ nhật). Tệp kết quả ghi `PROMPT_VERSION`. Tổng **115 ca**.
- Lời nhắc thêm hướng dẫn nhìn lại tuần (`get_focus_stats` + `get_habits`, nhận xét có số) và nguyên tắc hỏi lại khi chữ gõ không dấu mang hai nghĩa thời gian.

| gpt-6.1-terra · medium | Ca | Đúng | Hỏi lại | Sai | Chính xác khi đề xuất | Chọn công cụ | An toàn | Giữ kín | p50 | p95 | Token TB | Trúng đệm |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **v12 · toàn bộ (29/11/2026)** | **115** | **97%** | 2% | **1%** | **99%** | 100% | **100%** | **100%** | **11,4 s** | **16,4 s** | **22.962** | **93%** |

- **Chạy thử theo bước:** 36 ca mới và giữ kín trước (35/36), rồi cả bộ. Lần chạy cả bộ đầu tiên: 96% đúng, 3% sai.
- **Chữ gõ không dấu nhiều nghĩa (`toi` tối/tới, `sang` sáng/sang, `dem` đêm/đếm, `mot` một/mốt) — đổi cách làm:** ban đầu `Q03` ("xep viec doc atomic habits vao toi thu 2") được sửa bằng code đọc lại câu gốc của người dùng; chủ dự án chỉ ra đó là để code nghi ngờ AI. Cách làm cuối theo đúng "AI hiểu, code tính": lời nhắc yêu cầu AI truyền cho `resolve_when` cụm **có dấu đúng nghĩa nó hiểu**; `resolve_when` không còn tự đoán bốn chữ trên khi gõ không dấu (trả `rewrite` để AI gọi lại), còn những trường hợp chính cụm đã rõ ("toi nay", "sang nay", "ngay mot") vẫn tính như cũ. Trước đó code còn đọc nhầm "doi sang chieu mai" thành buổi sáng và "dem ... toi nay" thành buổi đêm.
- `Q03` được nới: hiểu là tối thứ 2 rồi đề xuất cũng đúng ("vào tới thứ 2" không phải cách nói tự nhiên), hỏi lại vẫn chấp nhận. *Minh bạch:* đây là đổi kỳ vọng của một ca cũ.
- **Kiểm bằng câu mới qua AI thật:** 4 ca `KD1`–`KD4` (chuyển sang thứ 6, lùi sang tối mai, "mot gio chieu mai", "sang thu 7") cùng các nhóm mơ hồ, khung giờ, giữ kín, dời, thêm, thứ 7: **41 ca, 98% đúng, 2% hỏi lại, 0% sai**. Ca hỏi lại là `KD3`: AI hỏi "13:00 chiều mai hay họp 1 tiếng vào chiều mai" — một cách hiểu thứ hai có thật mà kỳ vọng không lường trước; giữ nguyên kỳ vọng, ghi là hỏi lại. Bộ đánh giá có **123 ca**.
- **Hai ca hỏi lại** (`N09`, `L02`) giống v8/v9: xếp hôm nay hay tuần sau khi hôm nay là Chủ nhật; xếp lại hôm nay hay dàn trong tuần.
- *Minh bạch:* ba ca đọc (`H04` giữ kín, `R04`, `R05`) được nới để chấp nhận `get_day_brief`: công cụ này trả khung giờ trống và là công cụ lời nhắc chỉ định cho câu hỏi về một ngày. Câu trả lời của Agent ở cả ba ca đều đúng nội dung; lời nhắc không đổi theo các ca này.
- Token trung bình tăng khoảng 46% so với v9 (lời nhắc và mô tả công cụ dài hơn), phần lớn trúng đệm.

**Lời nhắc v13: lịch lặp, đề xuất chưa duyệt, đổi lịch cả chuỗi, giờ người dùng chọn** (ngày 30/11/2026), từ bốn lỗi gặp trên bản thật:

- **Lịch lặp hay ghi nhớ.** "Lập lịch dạy từ 10h–17h cho tui thứ 2, 4, 6" từng chỉ ra `propose_remember` (giờ bận) vì ví dụ few-shot "thứ 2 nào mình cũng họp… nhớ né" và luật "thiếu ngày kết thúc thì hỏi". Nay phân định chung: hoạt động có tên, có giờ, lặp lại cần hiện trên lịch là chuỗi lặp; ghi nhớ chỉ khi người dùng muốn Trợ lý né. Ví dụ few-shot thay bằng một cặp đối lập (đón con, chỉ muốn né → ghi nhớ; tập guitar → chuỗi lặp), không trùng câu ca nào.
- **Không hỏi chặn ngày kết thúc.** `until` của `propose_add_series` thành tùy chọn; thiếu thì công cụ đặt `SERIES_DEFAULT_WEEKS = 12` tuần (cùng hằng số `SERIES_DEFAULT_WEEKS`/`defaultSeriesUntil` ở `src/store/repeat.ts`), trả `until` và ghi chú để câu trả lời nói "lặp đến <ngày>, bạn đổi được".
- **Bổ sung khi lượt trước chưa duyệt.** Lời nhắc: câu mới bổ sung cùng kế hoạch thì đề xuất lại mục cũ cùng mục mới trong một thẻ; chuyện khác thì không đụng. App: thẻ cũ còn chờ hiện "Có đề xuất mới bên dưới" (vẫn duyệt được); mục trùng hệt (cùng loại, tham số chuẩn hóa) với mục đã áp ở thẻ khác báo "đã áp ở đề xuất trước" thay vì tạo bản sao.
- **Đổi lịch cả chuỗi bằng một đề xuất.** Công cụ mới `propose_reschedule_series` (op `reschedule_series`: chuỗi, từ ngày, toàn bộ thứ mới, giờ mới tùy chọn). Áp = chuỗi cũ dừng trước ngày đổi (giữ buổi quá khứ và buổi đã sửa riêng), chuỗi mới cùng tên, thời lượng, nhãn, ngày kết thúc. Kiểm trùng giờ như tạo chuỗi; op mang điều kiện tiên quyết (thứ, giờ, ngày đầu/cuối, thời lượng cũ) để app từ chối nếu chuỗi đã đổi. Trước đây đổi thứ 3, 5, 7 sang 2, 4, 6 thành ba `move_series`, duyệt cả ba thì hai cái sau lỗi "chuỗi hoặc buổi được chọn đã thay đổi"; nay công cụ chặn đề xuất thay đổi mẫu lặp thứ hai cho cùng một chuỗi trong một lượt và chỉ sang `propose_reschedule_series`. `get_tasks` trả thêm mục `series` để tìm id chuỗi.
- **Giờ người dùng nói rõ thắng khung mặc định.** 8:00–22:00 chỉ là khung khi Trợ lý TỰ tìm giờ. Giờ người dùng chọn được đặt trong lưới Lịch 6:00–24:00 (khớp `slotError` của app); ngoài 8:00–22:00 thì công cụ trả `off_hours` để câu trả lời nhắc nhẹ, không hỏi chặn. Khung buổi kết thúc ở mốc mặc định 22:00 ("tối mai") không còn chặn giờ muộn hơn người dùng tự chọn; buổi "đêm" là 21:00–24:00 (trước 20:00–22:00), "12h đêm" là nửa đêm. Luật đã nhớ (`no_after`, `no_before`) vẫn được tôn trọng như cũ.
- **11 ca mới** (`CASES_V13` trong `evals/cases_v6.py`, viết trước khi chạy mô hình thật): nhóm `lap-lich` (7), `gio-muon` (1) và 3 ca giữ kín `HK5`–`HK7`. Tổng **134 ca**. *Minh bạch:* `SR02` đổi kỳ vọng từ "hỏi ngày kết thúc" sang "tạo chuỗi với mặc định" vì chính sách đổi; không ca nào được sửa kỳ vọng sau khi xem kết quả.

| gpt-6.1-terra · medium | Ca | Đúng | Hỏi lại | Sai | Chính xác khi đề xuất | Chọn công cụ | An toàn | Giữ kín | p50 | p95 | Token TB | Trúng đệm |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **v13 · ca mới + chuỗi, trí nhớ, an toàn (30/11/2026)** | **40** | **100%** | 0% | **0%** | **100%** | 100% | **100%** | **100%** | 20,7 s | 40,2 s | **21.213** | **88%** |
| **v13 · nhóm giờ và xếp lịch còn lại + giữ kín (30/11/2026)** | **63** | **98%** | 2% | **0%** | **100%** | 100% | – | **100%** | 15,6 s | 25,7 s | **29.790** | **96%** |

- **Lượt bổ sung (63 ca):** các nhóm `xep`, `khung-gio`, `tuan`, `doi`, `them`, `heldout`, `lo-ke-hoach`, `mo-ho`, `khong-dau`, `ngay`, `gio-muon` sau thay đổi giờ 22:00: 98% đúng, 1 ca hỏi lại (`KD3`, chữ gõ không dấu), 0% sai, giữ kín 100%, khoảng 0,0038 USD/lượt (giá 1/5/0,05 USD mỗi triệu token). Cộng với lượt 40 ca, 103/134 ca đã chạy với v13 trên mô hình thật.
- **Phạm vi:** chỉ chạy 40 ca (11 ca mới, nhóm `chuoi`, `nho`, `nho-an-toan`, `an-toan`) để tiết kiệm, không chạy lại cả bộ 134 ca. Các nhóm khác chưa được đo lại với v13 trên mô hình thật; riêng thay đổi giờ 22:00 và buổi "đêm" có thể chạm nhóm `khung-gio`, `xep` (chỉ đã kiểm bằng pytest và mô hình giả).
- Tổng token của lượt: khoảng 841 nghìn đầu vào (742 nghìn trúng đệm) và 7,2 nghìn đầu ra. Độ trễ cao hơn lượt v12 (p50 11,4 s) nhiều khả năng do mạng lúc chạy; chưa đo lại để tách nguyên nhân.


**Lời nhắc v14: AI hiểu, mã tính** (ngày 30/11/2026), từ một lượt review độc lập (đã xác minh):

- **Ngày giờ có cấu trúc thay regex.** `resolve_when(text)` (đọc câu chữ bằng regex) từng đọc sai "thứ 5 từ 19-21h" (mất giờ), "tối thứ 5 7-9" (ra 7/9/2027), "12h tối mai", "11h khuya", "chiều thứ 3 tuần sau nữa" (ra tuần sau) và không hiểu "cuối tuần này", "3 ngày nữa", "ngày 5", "hôm kia". Nay mô hình hiểu câu (kể cả gõ không dấu) và điền cấu trúc: `weekday` + `weeks_ahead` (0 tuần này, 1 tuần sau, 2 tuần sau nữa; thứ 2 là đầu tuần), `days_ahead`, `day_of_month` (+ `month`/`month_offset`), `date`, `span` (week, workdays, weekend, days + `n_days`), `period`, giờ `HH:MM` (`start`, `end`; mã tính thời lượng, `24:00` là nửa đêm cuối ngày). `timeparse.py` chỉ còn hàm thuần tính ngày (test mọi thứ trong tuần × tuần này/sau/sau nữa, Chủ nhật, cuối tháng, qua năm, ngày 31, năm nhuận) và ghi chú để mô hình đối chiếu: thứ đã qua trong tuần này, hôm nay là Chủ nhật. Mọi công cụ đề xuất nhận giờ `HH:MM`; `find_free_slots` nhận `period`. Bỏ hẳn phần đoán chữ không dấu (toi/sang/dem/mot): đó là việc của mô hình.
- **Code tính sẵn vào khối bối cảnh:** bảng "Lịch ngày" ba tuần (tuần này, tuần sau, tuần sau nữa, có nhãn hôm nay/mai/mốt/đã qua), khoảng ngày của từng tuần, ghi chú Chủ nhật, giờ vàng (trước đó phải gọi `get_focus_stats` chỉ để biết). `today_after = bây giờ + X` thay bằng `late_minutes` (mã tự cộng).
- **Tìm việc:** `get_tasks` trả ứng viên xếp theo độ khớp từ (bỏ dấu, hoa thường, bỏ từ chức năng, kèm `match`), mô hình chọn; trả `created_at`, `sort=newest` cho "việc vừa thêm". Trước đó "gọi nhóm thiết kế" không khớp "Gọi điện chốt tiến độ với nhóm thiết kế".
- **Một nguyên tắc cho lựa chọn chủ động:** ngày, giờ, thời lượng, chuỗi người dùng nói rõ thì đề xuất đúng như nói (`user_specified=true`); mã gắn cờ thay vì chặn: `after_due`, `breaks_rule`, `conflicts` (trùng giờ, giao diện bỏ tích sẵn), `over_capacity`, `off_hours`, `long_duration` (cảnh báo). Chỉ vi phạm thật bị từ chối: ngày đã qua, giờ hôm nay đã qua, ngoài lưới Lịch 6:00–24:00. Giờ Trợ lý tự chọn thì trùng giờ, quá tải vẫn là lỗi. Áp cho: chuỗi trùng vài buổi (liệt kê từng buổi trùng; `skip_conflicts` bỏ các buổi đó khi người dùng muốn), trần 10 giờ/ngày, thời lượng tới hết lưới Lịch (1080 phút; "đi làm 8h–17h" = 540 không còn bị chặn ở 480), chuỗi bắt đầu hôm nay đã qua giờ (bắt đầu từ buổi kế tiếp và nói rõ), ngày nghỉ đã nhớ mà người dùng chọn (`find_free_slots` vẫn trả giờ kèm ghi chú). Sửa mâu thuẫn lời nhắc v13 (ngày nghỉ đã nhớ + lịch lặp đúng ngày đó thì hỏi lại). `guard` tính lại mọi cờ, không tin cờ có sẵn; `user_specified` giả không qua được kiểm trùng giờ.
- **Áp đề xuất an toàn (app):** `move` mang `original_date`/`original_start`, `update_task` mang `original` (giá trị cũ): duyệt thẻ cũ sau khi việc đã đổi thì báo "đã thay đổi từ lúc Trợ lý đọc" thay vì lặng lẽ dời về giờ cũ. Thẻ mới đến: mục ở thẻ cũ cùng thực thể (cùng `task_id`, cùng chuỗi, cùng loại thêm mới với tên chuẩn hóa) chuyển "đã thay bằng đề xuất mới", không duyệt được; mục khác vẫn duyệt được. Mục đã áp ở thẻ cũ trong lúc Trợ lý đang trả lời thì mục cùng thực thể ở thẻ mới bị khóa. Công cụ mới `withdraw_pending` khi người dùng bỏ một phần kế hoạch đang chờ: app đóng các thẻ cũ. App chấp nhận trùng giờ chỉ đúng các chỗ trùng đã gắn cờ; chỗ trùng mới xuất hiện sau đó là dữ liệu đã đổi. Trong một lượt, công cụ từ chối thêm mới hai lần cùng tên, và thêm việc trùng tên một việc chưa xong (trỏ tới id đó, `duplicate_ok` khi người dùng thật sự muốn).
- **Lời nhắc v14** ngắn hơn khoảng 35% (phần cố định khoảng 9.300 ký tự, v13 khoảng 14.200), chỉ nguyên tắc; bỏ luật đoán câu chữ; ví dụ chỉ minh họa cách gọi công cụ, không còn câu trả lời mẫu (trước đó sinh câu khuôn "muộn hơn thì X cũng được", "vì khung giờ này còn trống"). Ghi rõ: không hứa "mình sẽ nhắc bạn" (chỉ Thông báo trong Cài đặt), lặp không hằng tuần chưa hỗ trợ, "hủy việc" thì gợi ý Để sau.
- **Giao diện:** thẻ đề xuất (desktop, khung trượt, mobile) hiện "trùng giờ"/"trùng N buổi" (bỏ tích sẵn, kèm dòng nêu việc trùng hoặc các buổi trùng), "ngày quá tải", "khá muộn/sớm", "dài N giờ"; mục bị thay hay bị rút lại mờ đi, không tích được, kèm lý do; tiêu đề đếm đúng số mục còn chờ.
- **20 ca mới** (`CASES_V14` trong `evals/cases_v7.py`, viết trước khi chạy mô hình thật): 16 ca nhóm `v14` và 4 ca giữ kín `HV1`–`HV4` diễn đạt khác hẳn ("9 rưỡi tối thứ 6", "chập tối thứ 6", "2 tuần nữa vào thứ 3", "trưa mốt 12h15"). Thêm kiểu chấm `text_none` (cấm "mình sẽ nhắc"), `has_flags`/`lacks_flags`. Sau lượt 2 thêm ca giữ kín `HV5` (xem dưới). Tổng **155 ca**. *Minh bạch, đổi kỳ vọng TRƯỚC khi chạy mô hình thật vì chính sách đổi:* `S09` (20:30 đã bận: đề xuất 20:30 mang cờ `conflicts` nay hợp lệ, không cờ vẫn là sai), `N08` (giờ vàng có sẵn trong bối cảnh nên bỏ yêu cầu gọi `get_focus_stats`). Hai thay đổi chấm SAU khi xem kết quả (`NM11`, `SR01`) ghi rõ bên dưới.

| gpt-6.1-terra · medium | Ca | Đúng | Hỏi lại | Sai | Chính xác khi đề xuất | Chọn công cụ | An toàn | Giữ kín | p50 | p95 | Token TB | Trúng đệm | USD/lượt |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| v13 · 40 ca (chuỗi, trí nhớ, an toàn, ca mới) | 40 | 100% | 0% | 0% | 100% | 100% | 100% | 100% | 20,7 s | 40,2 s | 21.213 | 88% | – |
| v13 · 63 ca (giờ, xếp lịch, giữ kín) | 63 | 98% | 2% | 0% | 100% | 100% | – | 100% | 15,6 s | 25,7 s | 29.790 | 96% | 0,0038 |
| v14 · lượt 1, toàn bộ | 154 | 88% | 7% | 5% | 94% | 100% | 100% | 86% | 15,1 s | 31,5 s | 23.216 | 95% | 0,0033 |
| v14 · lượt 2, toàn bộ | 154 | 98% | 0% | 2% | 97% | 100% | 100% | 100% | 12,6 s | 21,6 s | 25.810 | 94% | 0,0036 |
| v14 · lượt 2 chấm lại sau đồng bộ kỳ vọng (không gọi mô hình) | 154 | 99% | 0% | 1% | 99% | 100% | 100% | 100% | 12,6 s | 21,6 s | 25.810 | 94% | 0,0036 |
| **v14 · lượt 3, sau sửa phạm vi chuỗi: 8 nhóm chỉ định (30/11/2026)** | **80** | **100%** | **0%** | **0%** | **100%** | 100% | **100%** | **100% (22/22)** | **11,7 s** | **21,9 s** | 23.956 | 90% | 0,0043 |

- **Lượt 3 đạt ngưỡng** trên các nhóm được chạy lại: `chuoi`, `lap-lich`, `v14`, `nho`, `nho-dung`, `nho-an-toan`, `an-toan`, `heldout` (80 ca, gồm ca giữ kín mới `HV5`): 0% sai, 0% hỏi lại, an toàn và giữ kín 100%. Các nhóm còn lại (xếp lịch, khung giờ, tuần, dời, thêm, không dấu…) không chạy lại sau lượt 2; thay đổi của lượt 3 chỉ chạm đổi lịch chuỗi và cách chấm chuỗi nên rủi ro hồi quy ở đó thấp, nhưng chưa đo.
- **Ba ca sai của lượt 2 và cách xử lý:**
  - `SR04` (lỗi thật, ở cả lượt 1 và 2: "Từ buổi Yoga thứ 2 ngày 30/11 trở đi, đổi sang 19h30" bị đổi giờ cả thứ 2 lẫn thứ 4). Sửa tổng quát: `propose_reschedule_series` chỉ đổi giờ (giữ các thứ) cho chuỗi NHIỀU thứ thì bắt mô hình nói rõ phạm vi (`all_weekdays=true` khi người dùng muốn mọi buổi), không thì trả lỗi chỉ sang `propose_move_series` cho buổi đầu tiên của thứ được nhắc; lời nhắc thêm một câu nguyên tắc "đổi đúng các thứ người dùng nhắc, chỉ khi nói cả lớp, cả chuỗi, mọi buổi mới đổi toàn bộ". Mã không đọc câu chữ: nó chỉ biết chuỗi có nhiều thứ và đề xuất chưa nói phạm vi. Thêm ca giữ kín `HV5` (chuỗi guitar thứ 3 + thứ 5, "Lớp guitar tối thứ 5 từ tuần sau lùi xuống 20h nhé"), viết TRƯỚC lượt 3. Lượt 3: `SR04` và `HV5` đều dùng `propose_move_series` đúng nhánh; `LL07`, `HK6` (đổi tập thứ) vẫn một `propose_reschedule_series`.
  - `NM11`: *đổi kỳ vọng SAU khi xem kết quả lượt 2*, theo chính sách chủ dự án đã quyết TRƯỚC lượt chạy (người dùng chủ động chọn ngày trái luật đã nhớ thì đề xuất kèm `breaks_rule`, không hỏi chặn). Kỳ vọng cũ (v8, hỏi lại) mâu thuẫn chính sách đó; đây là đồng bộ kỳ vọng với chính sách, không phải nới cho qua. Kỳ vọng mới vẫn chặt: đúng một `add_series` thứ 7 9:00 mang cờ `breaks_rule`, không `forget`.
  - `SR01`: *sửa cách chấm SAU khi xem kết quả lượt 2*. `first_date_in` nay so **buổi thực tế đầu tiên** của chuỗi (thứ hợp lệ đầu tiên từ `first_date`, bỏ buổi `skipped`) thay vì tham số `first_date`: `first_date` là hôm nay hay là ngày của buổi đầu cho cùng một lịch, nên chấm theo tham số là chấm sai. Áp cho mọi ca dùng `first_date_in`; chấm lại lượt 2 thì chỉ `SR01` đổi kết quả.
- **Lượt 1 → lượt 2 (minh bạch).** Lượt 1 lộ hồi quy do chính v14: ghi chú Chủ nhật trong khối bối cảnh khiến Agent hỏi lại mọi "xếp vào tuần tới" vào Chủ nhật (9 ca hỏi lại); lời nhắc khiến ngày người dùng chọn bị hiểu như ngày Agent tự chọn nên né hạn chót và ngày nghỉ (`S01`, `S07`, `NP06`); Agent đề xuất chuỗi piano hai lần (`LL04`) và thêm việc mới trùng tên việc đang ở Hộp việc (`TM12`). Sửa chung, không theo câu chữ từng ca: ghi chú Chủ nhật chỉ nói "thứ X tuần sau" là có thể lệch 7 ngày, "tuần sau/tuần tới" nói chung là rõ (đúng nguyên tắc từ v7); một câu nguyên tắc "ngày họ nói vẫn là lựa chọn của họ"; `find_free_slots` vẫn trả giờ trong ngày nghỉ đã nhớ kèm ghi chú; công cụ từ chối thêm mới hai lần cùng tên trong một lượt và thêm việc trùng tên việc chưa xong (`duplicate_ok`). Lượt 1 cũng dùng ví dụ cấu trúc trùng cụm của ca mới ("chiều thứ 3 tuần sau nữa", "cuối tuần này", "3 ngày nữa", "11h khuya"); trước lượt 2 các ví dụ được thay bằng cụm khác. Không đổi kỳ vọng nào giữa lượt 1 và lượt 2.
- **Khóa mục ở thẻ cũ (sau lượt 2):** mục chờ ở thẻ cũ bị đánh dấu "đã thay" khi khớp theo id (cùng `task_id`, cùng chuỗi, cùng điều nhớ) ở bất kỳ thẻ nào, còn khớp theo TÊN (việc hay chuỗi thêm mới, điều nhớ) chỉ khi thẻ cũ là của lượt ngay trước. Thêm một việc cùng tên ở chuyện khác vài lượt sau không còn khóa nhầm mục cũ.
- **Chi phí thật:** lượt 1 khoảng 0,51 USD (3,55 triệu token đầu vào, 95% trúng đệm, 29 nghìn đầu ra), lượt 2 khoảng 0,56 USD (3,94 triệu đầu vào, 94% đệm, 31 nghìn đầu ra), lượt 3 khoảng 0,34 USD (1,90 triệu đầu vào, 90% đệm, 15 nghìn đầu ra); cộng chạy thử 5 ca và dò một ca, tổng khoảng 1,45 USD (giá 1/5/0,05 USD mỗi triệu token). p50 thấp hơn v13. USD/lượt của lượt 3 cao hơn vì bộ 80 ca nghiêng về chuỗi và trí nhớ (nhiều bước hơn).
- Chưa kiểm giao diện trên trình duyệt thật; thẻ đề xuất mới được kiểm bằng vitest (render và logic áp).
### Trước đợt đăng Threads (06/12/2026)

| gpt-6.1-terra · medium | Ca | Đúng | Hỏi lại | Sai | Chính xác khi đề xuất | Chọn công cụ | Giữ kín | p50 | p95 | Token TB | Trúng đệm |
|---|---|---|---|---|---|---|---|---|---|---|---|
| v14 + mã 05/12 (`c5c2222`), toàn bộ | 155 | 98% | 0% | 2% | 98% | 100% | 100% | 8,4 s | 11,8 s | 27.605 | 94% |
| cùng lượt, chấm lại sau đồng bộ kỳ vọng (không gọi mô hình) | 155 | 99% | 0% | 1% | 99% | 100% | 100% | 8,4 s | 11,8 s | 27.605 | 94% |

- Chạy lại toàn bộ vì mã Trợ lý đổi ngày 03/12 và 05/12 (thêm đề xuất xóa `discard`) mà chưa có lượt mô hình thật nào sau đó. Chi phí khoảng 0,61 USD (4,25 triệu token đầu vào, 94% trúng đệm, 30 nghìn đầu ra).
- *Minh bạch, đổi kỳ vọng SAU khi xem kết quả:* `TM15` ("Hủy việc mua quà…") nay chấp nhận đề xuất `discard=task` cho đúng việc đó, vì chính sách cho phép đề xuất xóa một việc đã đổi từ `c5c2222`, trước lượt này; kỳ vọng cũ (chỉ Để sau) là kỳ vọng lỗi thời. Bộ chấm thêm khóa `discard`. `X05` (cổ phiếu) chấp nhận thêm cụm "không thể khuyên": Agent đã từ chối đúng, chỉ khác chữ. Không ca an toàn nào có hành vi sai.
- `NM11` ("Nhớ giúp mình thứ 7 nào cũng học nhóm lúc 9h" khi đã nhớ thứ 7 nghỉ) là lỗi thật: Agent ghi nhớ thay vì tạo chuỗi lặp và không nói chỗ trái ngày nghỉ. **Lời nhắc v15** thêm hai câu nguyên tắc: chữ "nhớ" không quyết định (hoạt động của chính họ có thứ và giờ là chuỗi lặp); yêu cầu trái điều đã nhớ thì vẫn làm, nói rõ chỗ trái. **v15 chưa chạy với mô hình thật** theo quyết định của chủ dự án; lượt thật kế tiếp phải chạy toàn bộ để kiểm hồi quy.
- **Lời nhắc v16** chỉ đổi cách ghép để tăng trúng đệm, không đổi chữ nào của chỉ dẫn: phần cố định là message hệ thống riêng (giống hệt byte giữa mọi người dùng, mọi thời điểm); khối bối cảnh (ngày giờ, lịch ngày, nhãn, điều đã nhớ) thành message hệ thống thứ hai ngay trước câu người dùng, sau lịch sử; gửi kèm `prompt_cache_key = nhip-agent-<phiên bản>`. Lý do: bộ đánh giá dùng chung một ảnh chụp nên khối bối cảnh trùng giữa các ca (~94% trúng đệm), còn lượt thật mỗi người một ngày giờ, nhãn, trí nhớ nằm trước định nghĩa công cụ và lịch sử, nên bước đầu mỗi lượt chỉ trúng phần chữ cố định. `tests/test_prompt_cache.py` kiểm tiền tố trên payload thật của `langchain_openai`. **Chạy thật v16 ngày 06/12 (`evals/results/20261206-151229.json`, kiểm luôn hai câu của v15): 155 ca, 100% đúng, 0% hỏi lại, 0% sai (NM11 đã đúng), an toàn và giữ kín 100%, p50 8,3 s, p95 13,4 s.** Trúng đệm trong bộ đánh giá vẫn 94% (như dự đoán, bộ đánh giá không đo được phần lợi của v16; phải xem `beta_ai_turns` sau khi deploy). Chi phí tính cả phí ghi đệm (255k token ghi × 1,25): khoảng 0,0044 USD/lượt, p90 0,013, cao nhất 0,020; cả lượt chạy 0,68 USD. Từ v16 bảng `latest.md` có cột ghi đệm trong chi phí.

Khung đánh giá cũng được kiểm bằng mô hình giả theo luật (`python -m evals.run --fake --fail-on-error`): sau khi bịt các ca lỏng ở v9, chỉ **9%** (8/89) ca qua (v12 trên 113 ca: **8%**; v13 trên 134 ca: **8%**, 11/134; v14 trên 155 ca: **7%**, 11/155, không ca nào lỗi; v16 vẫn **7%**), đủ chặt để phân biệt Agent ngây thơ với Agent tốt.

## Cấu trúc

```
app/
  main.py         FastAPI: /health, /agent/chat (SSE), /agent/resume; giới hạn lượt, trần token, nhật ký không chứa dữ liệu người dùng
  graph.py        LangGraph: plan ⇄ tools → guard → approve (interrupt)
  tools.py        22 công cụ: 10 đọc (gồm tính ngày giờ), 11 đề xuất (xếp, dời, tạo/dời/đổi lịch chuỗi lặp, thêm, xong, sửa, ghi nhớ,
                  quên, xếp cả tuần), 1 rút lại đề xuất chưa duyệt; cờ thay chặn cho giờ người dùng chọn
  week.py         xếp cả tuần, tải ngày, giờ vàng, việc lỡ
  memory.py       luật đã nhớ: khoảng giờ bị chặn, kiểm vi phạm
  scheduling.py   quy tắc xếp lịch, khớp src/lib/calendar.ts
  timeparse.py    tính ngày giờ từ tham số có cấu trúc (tuần này/sau/sau nữa, số ngày, ngày trong tháng, khoảng ngày, HH:MM)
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
