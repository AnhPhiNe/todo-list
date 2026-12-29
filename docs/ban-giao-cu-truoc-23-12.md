# Bàn giao cũ (tới 22/12/2026, chỉ để tra lịch sử)

> Hiện trạng ở [HANDOFF.md](HANDOFF.md). Mọi câu "hiện tại", "chưa push", "chưa áp" trong tệp này đã hết hiệu lực.

> **Cập nhật 22/12/2026, đọc trước.** Mục này là hiện trạng. Các phần có ngày 02/12 trở về trước ở bên dưới là lịch sử.
>
> **Trợ lý (nhánh `agent/tinh-gon`, đã gộp `main` vào, chưa push, chưa gộp ngược về `main`):**
> - Mô hình `gpt-6-luna`, `reasoning_effort=high`; lời nhắc **v40**; 20 công cụ. Kiến trúc, số đo và cấu trúc thư mục ở [agent/README.md](../agent/README.md).
> - Nguyên tắc đã chốt: **mô hình hiểu nghĩa, mã chỉ tìm, tính và kiểm cấu trúc**. Không thêm regex hay so từ để đoán ý người dùng (`agent/tests/test_text_rules.py` khóa điều này).
> - Đã gỡ: sổ yêu cầu, biệt danh việc, gửi kèm ảnh, Google Calendar, so sánh phương án, chia nhỏ việc. Bản có sổ yêu cầu còn ở tag `agent-v28.3-so-yeu-cau`.
> - Trợ lý miễn phí 3 lượt mỗi ngày cho mỗi tài khoản, không còn bán gói. Trang `/goi` là **Lượt Trợ lý**.
>
> **Production:** migration `20261212090000` và `20261221090000` đã áp lên Supabase `nhip` ngày 22/12/2026. Còn lại, theo thứ tự: gộp và push `main` → cập nhật Space (biến `OPENAI_MODEL`, `OPENAI_REASONING_EFFORT`, ba biến giá) → Vercel. Chi tiết ở [DEPLOY.md](DEPLOY.md).
>
> **Sau khi deploy:** kiểm vết LangSmith; khi mọi người dùng đã tải bản mới thì gỡ nhánh cho app cũ (các cờ `supports_*`, từ chối ảnh gửi kèm).

> **Cập nhật 02/12/2026 (lịch sử).** Phần "Trạng thái" bên dưới viết ngày 29–30/11 và đã cũ ở nhiều chỗ:
> - Nhánh `ux/mobile`, các gói J–N và **trọn bộ lộ trình trước public beta (`Phase 0` + `P0–P7` theo `reports/ke-hoach-public-2026-12-01.md`)** đã hoàn tất, qua review độc lập mức High và gộp vào `main` (**chưa push**); lời nhắc Trợ lý là **v14**.
> - **Tóm tắt P0–P7 đã vào `main`:**
>   - **P0:** tắt `/docs`, `/redoc`, `/openapi.json` ở beta; `/health` beta chỉ trả `{"ok": true, "auth": ...}`.
>   - **P1:** `TaskEditor` dùng chung (hộp thoại desktop + bottom sheet/embedded mobile) gắn vào Lịch, Khay, Hộp việc (danh sách/bảng/thẻ) và `Để sau & Đã xong`; hỗ trợ `Dừng lặp`, lưu nguyên tử 1 bước `Ctrl+Z`.
>   - **P2:** Lịch Mobile hỗ trợ giữ-kéo (280ms) đổi giờ và đổi ngày ở `3N`, kéo mép đổi thời lượng, vuốt ngang đổi ngày/cụm/tháng, khay `Chưa xếp` (ưu tiên việc có ngày chưa giờ) và cỡ chữ input `16px` chống iOS auto-zoom.
>   - **P3:** bộ đọc tiếng Việt `parseQuickAdd` (89 ca test) nối đủ 4 điểm gọi (`store.addQuickTask`, `InboxPage`, `MobileQuickTaskSheet`, `CommandPalette`); mặc định giờ gõ là **giờ hẹn** (kẹp trong khung `06:00–24:00`), chỉ là hạn chót khi nói rõ hạn, tạo chuỗi lặp nguyên tử 1 bước hoàn tác.
>   - **P4 & Phase 0:** bọc an toàn `safeLocalStorage` cho store; trang `Để sau & Đã xong` (`/de-sau`) trên mobile; tìm kiếm không dấu (`đ/Đ`) gồm cả việc đã xong ở mobile và `Ctrl+K`.
>   - **P5:** migration `20261201090000_trial_identity_claims.sql` + `supabase/tests/trial_identity_claims.sql` chống xóa tài khoản nhận lại lượt thử / thưởng góp ý / suất mới trong ngày (HMAC-SHA256 với secret `'trial_identity_salt'` trong Vault, thứ tự khóa chống race/deadlock nhất quán, bộ đếm ngày bất biến `beta_ai_trial_slots_daily`), kèm giao diện `Quyền riêng tư` & `Xóa tài khoản` (`AccountPrivacy.tsx`). **Chưa áp lên Supabase `nhip`:** trước khi mở beta cần áp migration này (sau `20261130120000_ai_credit_keys.sql`) và chạy kiểm tra cả 5 tệp `supabase/tests/*.sql`.
>   - **P6:** `z.looseObject` ở toàn bộ 14 schema trong `src/store/types.ts` để giữ nguyên trường lạ qua đọc/ghi/đồng bộ; `leadMinutes` nhận mọi số phút nguyên `0..1440`; `upsertEntry` giữ trường lạ Nhật ký.
>   - **P7:** Lịch Desktop có tay nắm đổi thời lượng `.rz` rõ hơn, `ContextMenu` chuột phải đầy đủ điều hướng bàn phím, và `MonthView` giữ khu vườn thực vật kèm tên việc (`.mev`) + kéo thả dời việc giữa các ngày.
> - **Kiểm tra tự động mới nhất trên `main`:** `tsc -b` sạch, `vitest` **72/72 tệp (681 test đạt)**, `npm run build` đạt, `ruff check`/`ruff format --check` sạch, `pytest` **435 test đạt**, `evals.run --fake --fail-on-error` **155/155 ca hợp lệ (0 lỗi)**.
> - 6 migration trước P5 đã áp lên Supabase `nhip`; thông báo đẩy đã chạy thật trên Android (cron → Edge Function → FCM); RLS 12/12 bảng (+ 2 bảng khóa kín của P5 sau khi áp migration thứ 7).

Cập nhật ngày 29/11/2026 (đợt sửa trước khi public beta trên nhánh `ux/mobile`). Đọc hết file này trước khi làm gì.

## 1. Dự án là gì

**Nhịp** là app việc cần làm và lên lịch bằng tiếng Việt (React 19, Vite, TypeScript, Zustand, Vitest). Mục tiêu: đẹp, dễ dùng, không gây choáng ngợp, đủ tốt để bán.

**Trợ lý Nhịp** là AI Agent trong app (Python 3.11, FastAPI, LangGraph, OpenAI). Nó vừa phải giúp người dùng thật, vừa là dự án nổi bật trong CV xin thực tập AI Engineer của chủ dự án. Vì vậy phần đánh giá (eval), an toàn và tài liệu quan trọng ngang với tính năng.

Tài liệu chính:
- [agent/README.md](../agent/README.md): cách chạy, kiến trúc, công cụ và số đo hiện tại.
- [agent/EVAL_HISTORY.md](../agent/EVAL_HISTORY.md) và [agent/PROMPT_HISTORY.md](../agent/PROMPT_HISTORY.md): số đo và thay đổi của từng bản trước.
- [docs/agent-design.md](agent-design.md): bản thiết kế ban đầu (lưu trữ).
- Các tài liệu khác của app: `docs/today-engine.md`, `docs/ux-checklist.md`. Mockup thiết kế, mã cũ và hướng dẫn chuyển mockup thành trang (`mockups/`, `legacy-src/`, `docs/page-port-guide.md`) chỉ nằm trên máy chủ dự án, đã gitignore.

## 2. Cách chủ dự án muốn làm việc (bắt buộc giữ)

- **Giao tiếp bằng tiếng Việt**, ngắn gọn, dễ hiểu. Chủ dự án có thể theo dõi từ điện thoại.
- **Được tự thêm cải tiến UX**, miễn là làm xong thì báo lại.
- **Mỗi khả năng một nhánh** `agent/<ten>` tách từ `main`, xong thì gộp vào `main` bằng `--no-ff`. **Commit sau mỗi mốc** và làm liền tới bước cuối, không cần chờ hỏi giữa chừng.
- **Trước khi gộp phải code review mức high** để tìm lỗi và trường hợp biên, rồi sửa hết.
- **Chính xác và cẩn thận quan trọng hơn ép 100%.** Chấm eval theo 3 loại: đúng, hỏi lại, sai. Mục tiêu là tỉ lệ sai gần 0.
- **Yêu cầu không rõ thì hỏi lại trước khi làm.** Áp dụng cho cả chủ dự án lẫn người dùng của Agent. Câu đã rõ thì làm luôn, không hỏi thừa.
- **Không đọc, in hay nhập khóa OpenAI** trong `agent/.env`. Chủ dự án tự đặt khóa.
- **Remote:** `origin` là `https://github.com/AnhPhiNe/todo-list.git`, nhánh `main` đã push ngày 24/11/2026. Chỉ push khi chủ dự án bảo. Trước khi push, kiểm không có `.env` hay khóa trong lịch sử. Thao tác phá hủy thì xác nhận trước.
- Commit message viết bằng tiếng Việt, mô tả cụ thể. Cuối message có dòng `Co-Authored-By` theo hướng dẫn của môi trường.

## 3. Trạng thái tới 30/11/2026 (lịch sử)

### Đợt sửa 29/11/2026 trên `ux/mobile` (chưa gộp `main`, chưa push)

- **Mốc:** `2abe1ca` gom phần Codex làm (tách mobile `src/mobile/`, Supabase auth + đồng bộ đám mây, ngân sách beta AI, Google Calendar, lặp việc, Xếp lại, Góp ý). Sau đó 6 gói sửa A–F (kế hoạch và báo cáo rà soát trong `reports/review-ux-mobile-2026-11-29.md`, `reports/critique-2026-11-29/`).
- **Kiểm tra tự động:** `pytest` **199** đạt, `vitest` **376** đạt, `tsc -b` sạch, `npm run build` đạt, `ruff check`/`ruff format --check` sạch, `evals.run --fake --fail-on-error` chạy không lỗi (đặt `PYTHONIOENCODING=utf-8` trên Windows).
- **Lời nhắc v12**, 115 ca, đã chạy với mô hình thật ngày 29/11: **97% đúng, 2% hỏi lại, 1% sai (Q03), an toàn và giữ kín 100%**, p50 11,4 s. Chữ gõ không dấu nhiều nghĩa: AI viết lại cụm ngày giờ có dấu, `resolve_when` không tự đoán (xem `agent/README.md`); 41 ca liên quan: 98% đúng, 0% sai. Chi tiết ở `agent/README.md`.
- **Ngân sách beta:** dự trù theo từng bước model (`MeteredModel`/`TurnMeter` trong `agent/app/budget.py`, gia hạn bằng `extend_beta_ai_turn`), hủy/lỗi tính token đo từng bước cộng dự trù cho bước đang dở, lỗi phía máy chủ thì hoàn lượt (cần migration `20261206120000_beta_ai_server_fault_refund.sql`), người dùng tự ngắt chỉ hoàn khi chưa gọi model; token đệm tính giá `CACHED_USD_PER_MILLION`; trần ngày/tổng/số tài khoản mới mỗi ngày là cột trong `beta_ai_switch` (sửa trong Table Editor). Mỗi tài khoản mới 3 lượt thử (trước 06/12 là 5), +3 một lần khi góp ý đầu tiên ≥ 20 ký tự; tối đa 60 tài khoản mới nhận lượt thử mỗi ngày. Lượt mua bằng mã `NHIP-XXXX-XXXX-XXXX` (`profiles.ai_paid_credits`, migration `20261130120000_ai_credit_keys.sql`) không hết hạn, dùng sau lượt thử và chịu trần riêng `paid_daily_cap_micros` (xem DEPLOY.md mục Bán gói lượt bằng mã).
- **Phân quyền:** `user_states.data` < 2MB, version/updated_at do trigger server quyết định, chặn tài khoản ẩn danh; góp ý 3/người/ngày, 300/ngày toàn hệ thống; `POST /agent/account/delete` xóa tài khoản (ẩn danh sổ lượt, gỡ liên hệ góp ý).
- **Quyền riêng tư:** khi đăng nhập, toàn bộ dữ liệu app **kể cả Nhật ký** được đồng bộ lên Supabase (`user_states.data`), không mã hóa đầu-cuối. Nhật ký vẫn không bao giờ gửi tới AI.
- **Cần chủ dự án trước khi deploy:** (1) chạy thử 4 migration chưa áp theo thứ tự `20261129100000_*`, `20261129100100_*`, `20261130090000_*`, `20261130120000_*` (tệp cuối chưa chạy trên Postgres nào) cùng các tệp `supabase/tests/*.sql`, rồi áp lên Supabase `nhip` **trước** khi deploy backend mới (backend đọc cột `ai_paid_credits`); (2) tắt công tắc AI cho tới khi backend mới chạy — hiện đang **bật**; (3) tắt provider Email/Anonymous, gỡ redirect localhost; (4) đặt `CACHED_USD_PER_MILLION`, `BETA_DAILY_CAP_MICROS` trên HF Space; (5) đo IP thật sau proxy HF; (6) chạy eval v12 với mô hình thật; (7) code review mức high rồi gộp `main`.
- **Đợt hoàn thiện (gói G, H, I + code review mức high):** lời chào theo tên (`settings.displayName`, suy từ Google, mặc định "bạn"); dải trời theo giờ ở các trang phụ; chuyển động phản hồi (xong việc bay về Hôm nay, thêm việc mọc lên, tưới thói quen, đổi chế độ Lịch, kết thúc Tập trung, cột Thống kê); Hôm nay mobile còn ~15 vòng lặp; reduced-motion giữ phản hồi bằng crossfade; thêm nhanh mobile có "Hẹn giờ"; detector hết cảnh báo tương phản trên 7 trang đã quét. Xóa tài khoản không còn mở lại lượt thử (giữ `ai_device_claims`). Báo cáo giao diện lần 2: `reports/critique-2026-11-29/lan-2/`.
- **Đợt cuối trước deploy (30/11):** trang **Gói và lượt** (`/goi`; chip "Còn N lượt" ở đáy sidebar, mục trong Thêm và Cài đặt trên mobile; thẻ hết lượt có nút "Xem gói"): số dư, nhập mã nạp lượt, các gói Nhẹ 29.000đ/40 lượt và Pro 59.000đ/100 lượt (giá đổi ngày 06/12, xem `reports/gia-ban-2026-12/khuyen-nghi-gia.md`) (cấu hình ở `src/lib/plans.ts`, `CONTACT_THREADS_URL` và `REFUND_NOTE` còn trống), lịch sử nạp; mục Hỗ trợ (báo lỗi gấp có tiền tố `[Khẩn]` trong bảng feedback), PWA cài được, thông báo cục bộ (app mở/chạy nền) và **thông báo đẩy thật** cho người đã đăng nhập (bảng `push_subscriptions`, `push_reminders`, RPC `replace_push_reminders`, Edge Function `send-reminders`, cron mỗi phút; migration `20261130090000_push_reminders.sql` chưa chạy trên Postgres thật). Các bước deploy ở `docs/DEPLOY.md` mục Thông báo đẩy. Thống kê chia 3 tab, chữ thừa đã rút gọn, lời chào dùng chung bảng giờ.
- **Còn lại cho đợt sau:** P2/P3 trong các báo cáo; năng lực mới cho Agent (sắp lại hôm nay, thói quen, mục tiêu → việc).

### Trước đợt sửa 29/11

- Nhánh `main` sạch sau khi gộp `agent/gia-co-app` (`016530b`) và đang hoàn tất gộp `agent/gia-co-core` (lời nhắc v9). Nhánh `agent/tri-nho` vẫn giữ nguyên theo yêu cầu chủ dự án.
- **Kiểm tra tự động:** `pytest` **138** test đạt, `vitest` **269** test (26 file) đạt, `tsc -b` sạch, `npm run build` đạt, `ruff check` & `ruff format --check` sạch, `evals.run --fake --fail-on-error` đạt (**9%** = 8/89 ca qua, 0 lỗi).
- **Eval với mô hình thật** (gpt-6.1-terra, reasoning medium, `MAX_STEPS=10`, lời nhắc **v9**), 89 ca:

| Đúng | Hỏi lại | Sai | Giữ kín | p50 | p95 |
|---|---|---|---|---|---|
| 99% | 1% | 0% | 100% | 11,5 s | 17,5 s |

Ca hỏi lại duy nhất trên lượt đầy đủ (`N09`, hỏi xác nhận phần còn lại Chủ nhật hay tuần tới) đạt 1 lần đúng và 1 lần hỏi lại khi chạy kiểm tra riêng thêm 2 lần (0% sai).

### Agent đã làm được

| Khả năng | Ghi chú |
|---|---|
| Đợt 1 | Xếp việc vào giờ trống; thêm, dời, đánh dấu xong việc; nhìn lại tập trung, thói quen, mục tiêu; hỏi lại khi mơ hồ |
| #4 Xếp cả tuần, sắp lại khi lỡ kế hoạch | `propose_week_plan` xếp tham lam bằng code: không bao giờ xếp sau hạn chót, ưu tiên giờ vàng, cân tải giữa các ngày |
| Agent khắp app | Khung Trợ lý trượt ra ở mọi trang. Ctrl K nhận câu hỏi cho Trợ lý. Nút ở Hộp việc và Lịch gọi Trợ lý, kèm "xếp nhanh" dự phòng khi lỗi. Gợi ý ở trang Hôm nay |
| #8 Ghi nhớ sở thích | Luật (`no_after`, `no_before`, `day_off`, `busy`) được code tự áp; sở thích được mô hình cân nhắc; chống ghi nhầm bằng code; mục "Nhịp nhớ gì về bạn" trong Cài đặt |
| Gia cố toàn hệ thống (`v9`) | Gia cố phím tắt/modal/Lịch/Hộp việc/SSE/`agentOps`/`snapshotVersion` theo trí nhớ; dọn hủy SSE + khóa `/agent/resume` + `FORWARDED_ALLOW_IPS="127.0.0.1"`; lời nhắc `v9` hết rò rỉ dữ liệu eval; siết `evals/harness.py` & các ca lỏng |

## 4. Kiến trúc cần nắm

Sơ đồ, danh sách công cụ và cấu trúc thư mục hiện tại ở [agent/README.md](../agent/README.md). Dưới đây là những điểm dễ làm hỏng khi sửa.

- **Ảnh chụp vào, đề xuất ra.** Trình duyệt gửi kèm ảnh chụp dữ liệu tối thiểu (`src/lib/agentSnapshot.ts`, không có Nhật ký). `snapshotVersion(tasks, memories)` băm cả `tasks` lẫn `memories` để phát hiện dữ liệu hoặc trí nhớ đổi giữa lúc chờ duyệt.
- **Công cụ là hàm thuần.** Công cụ `propose_*` chỉ tạo đề xuất (Op), không ghi gì. `guard_ops` trong `agent/app/guard.py` kiểm lại toàn bộ bằng code, không đánh dấu `seen_tasks` khi op bị loại, và tính lại đồng thời `after_due` lẫn `breaks_rule`.
- **Chờ duyệt rồi mới áp.** `interrupt` của LangGraph dừng lại chờ người dùng duyệt. App áp các đề xuất trong một lần `change` (`src/lib/agentOps.ts`), nên một lần Ctrl+Z hoàn tác cả lô.
- **Máy chủ không lưu dữ liệu người dùng và dọn khi hủy.** Thread bị xóa sau mỗi lượt hoặc ngay khi hủy/ngắt luồng SSE (`CancelledError`/`GeneratorExit`); lượt đang chờ duyệt hết hạn sau 30 phút (giới hạn 1000 thread trong bộ nhớ). `/agent/resume` có giới hạn lượt (`slowapi`), khóa xử lý đồng thời và tự dọn thread quá hạn. `Dockerfile` đặt mặc định `FORWARDED_ALLOW_IPS="127.0.0.1"`.
- **Code tính, mô hình chọn.** Giờ trống, tải ngày, hạn chót, ngày giờ tiếng Việt (`timeparse.py`) và luật đã nhớ (`memory.py`) đều do code tính. Mô hình chỉ quyết định nên làm gì.
- **Cờ để trống ô chọn.** Đề xuất mang cờ `after_due` (sau hạn chót) hoặc `breaks_rule` (trái điều đã nhớ) chỉ được tạo khi chính người dùng chọn ngày giờ đó. Giao diện để trống ô chọn để không thể vô tình duyệt; checkbox nhóm ngày cũng chỉ tự tích các thao tác an toàn.
- **Lời nhắc hệ thống** ở `agent/app/prompts.py` và `agent/app/prompt_parts/`, phiên bản ở `PROMPT_VERSION` (đã gỡ ví dụ trùng bộ đánh giá; phần cố định đứng trước để OpenAI lưu đệm, trúng đệm **91%**; dữ liệu người dùng nằm trong khối DỮ LIỆU ở cuối).
- **Tương thích dữ liệu (P6):** mọi schema đối tượng trong `src/store/types.ts` dùng `z.looseObject` để giữ trường lạ ở mọi cấp dữ liệu, `settings.notify.leadMinutes` nhận mọi số phút nguyên `0..1440` và không bị ghi đè khi đổi công tắc khác. **Quy tắc nâng cấp schema:** chỉ thêm trường mới tùy chọn; **không** thêm giá trị enum mới (hay đổi kiểu trường cũ) cho tới khi mọi máy đã cập nhật bản có P6 (không dùng cơ chế cách ly giá trị enum lạ).
- **Hợp đồng dữ liệu giữa hai phía:** `agent/fixtures/seed-snapshot.json` được sinh từ test của app. Khi đổi kiểu dữ liệu thì cập nhật bằng:

```powershell
$env:UPDATE_FIXTURES=1; npx vitest run src/lib/agentSnapshot.test.ts
```

File chính phía app:
- `src/lib/agentActions.ts`: gửi câu hỏi, duyệt đề xuất, `askAgent`.
- `src/store/assistant.ts`: trạng thái cuộc trò chuyện.
- `src/components/agent/` gồm `AgentChat.tsx` (chat và thẻ đề xuất), `AgentPanel.tsx` và `AgentNudge.tsx`.
- `src/components/MemorySection.tsx`: mục "Nhịp nhớ gì về bạn" trong Cài đặt.
- `src/components/CommandPalette.tsx`: Ctrl K, trong đó `looksLikeAsk` quyết định câu nào gửi cho Trợ lý.

## 5. Chạy và kiểm tra

```powershell
# Agent (cổng 8000)
cd agent; $env:MAX_STEPS=10; .venv/Scripts/python -m uvicorn app.main:app --port 8000
# App (Vite chuyển /agent sang cổng 8000)
npx vite --port 5190 --strictPort
```

- **URL thử với dữ liệu mẫu cố định:** `http://localhost:5190/hom-nay?t=870&d=2026-11-22&reset=1` (Chủ nhật 22/11/2026, 14:30). Thêm `&welcome=1` để xem màn hình chào.
- **Đồng ý chia sẻ dữ liệu khi thử:** đặt `localStorage['nhip-agent-consent']='1'`. Thử xong thì xóa các khóa bắt đầu bằng `nhip`.
- **Không có khóa OpenAI:** đặt `AGENT_FAKE=1` để dùng mô hình giả. Chỉ để thử giao diện, không dùng để đánh giá.

Lệnh kiểm tra (trong thư mục `agent`):

```powershell
.venv/Scripts/python -m pytest -q
.venv/Scripts/ruff check app evals tests; .venv/Scripts/ruff format --check app evals tests
.venv/Scripts/python -m evals.make_cases      # sinh lại cases.jsonl sau khi sửa ca
.venv/Scripts/python -m evals.run --group nho,heldout   # hoặc --only ID1,ID2; không có cờ thì chạy toàn bộ
.venv/Scripts/python -m evals.rescore         # chấm lại các lượt đã lưu, không gọi API
```

Ở thư mục gốc: `npx vitest run` và `npx tsc -b`. Kết quả eval nằm trong `agent/evals/results/` (đã gitignore). Theo dõi tiến độ bằng `Get-Content evals/results/progress.txt -Wait`.

## 6. Quy trình cho mỗi khả năng mới (đã dùng cho #4, Agent khắp app, #8)

1. Tạo nhánh `agent/<ten>` từ `main`.
2. **Viết ca eval trước** trong file mới `agent/evals/cases_vN.py`, gồm 2–3 ca giữ kín (`group: "heldout"`, không dùng để chỉnh lời nhắc). Đăng ký file trong `make_cases.py`. **ID ca phải không trùng** với ca cũ (`test_bo_ca_hop_le` sẽ bắt). Kiểu chấm mới thì thêm vào `harness.py`.
3. Làm công cụ, Op, guard, lời nhắc (tăng `PROMPT_VERSION`), rồi phía app (kiểu dữ liệu, ảnh chụp, `applyOps`, giao diện). Viết test hai phía.
4. Chạy eval thật cho nhóm mới, rồi **toàn bộ** để chắc không có ca sai mới.
5. Thử trực tiếp trên trình duyệt với mô hình thật.
6. Code review mức high, sửa hết, chạy lại eval nếu đụng Agent.
7. Cập nhật `agent/README.md` (bảng kết quả, nói thẳng mọi kỳ vọng đã đổi) và `agent/PROMPT_HISTORY.md`.
8. Commit, gộp `--no-ff` vào `main`, tắt máy chủ, dọn trình duyệt, báo lại cho chủ dự án.

## 7. Việc tiếp theo (kế hoạch tháng 11, lịch sử)

Chủ dự án quyết định **bỏ #5 (chia nhỏ mục tiêu)** vì trùng với phần gợi ý bước sẵn có ở trang Mục tiêu và ít được dùng, đồng thời **đã chốt lộ trình tiếp theo** (chưa làm MCP hay RAG ở giai đoạn này):

- **Bước kế tiếp đã chọn:** **#7 Chuẩn bị ngày mai** (buổi tối tóm tắt ngày mai, cảnh báo xung đột, gợi ý việc đầu tiên) kết hợp bổ sung công cụ **`propose_update_task`** (sửa thời lượng, nhãn, hạn chót) và **telemetry nhẹ** phục vụ vận hành & CV.
- **Sau đó:** **#6 Dọn Hộp việc** (gộp việc trùng, gợi ý việc nên để sau hoặc bỏ) và cuối cùng mới tới **#9 Khép ngày cùng Nhật ký** (đụng dữ liệu nhạy cảm nhất, phải chốt chính sách riêng tư trước).
- Ngoài Agent: việc lặp lại (tính năng của app), bản điện thoại, triển khai bản demo.

## 8. Hạn chế đã biết và chưa kiểm

- **Trí nhớ:**
  - Cài đặt chỉ xem và xóa được, chưa sửa chữ từng điều.
  - Chưa tự đề nghị ghi nhớ khi người dùng từ chối cùng một kiểu đề xuất nhiều lần.
  - Câu "Thôi quên…" gõ ở Ctrl K không tự lên đầu danh sách. Cố ý giữ, vì "thôi quên" bỏ dấu trùng với "thói quen".
- **Ctrl K:** `looksLikeAsk` cố ý bảo thủ. Câu phải kết thúc bằng "?", hoặc bắt đầu bằng động từ hay mốc thời gian **và** có từ chỉ thời gian. Các câu khác vẫn hỏi Nhịp được, chỉ cần bấm mũi tên xuống.
- **Chưa thử trực tiếp:** nút "Nhờ Nhịp xếp" ở Hộp việc với mô hình thật (đã có test tự động), và khung Trợ lý trên màn hình hẹp.
- Trạng thái chờ duyệt nằm trong bộ nhớ máy chủ; khởi động lại máy chủ thì mất lượt đang chờ (app vẫn áp được).
- Giới hạn lượt theo IP; chưa có tài khoản.

## 9. Bẫy đã gặp

- **Sửa file có tiếng Việt bằng heredoc Python hay sed dễ làm hỏng ký tự thoát.** `\u`, `\b`, `\n` có thể bị biến thành ký tự thật. Ưu tiên công cụ Edit hoặc Write; sửa xong chạy lại test ngay.
- **Bỏ dấu làm trùng nghĩa:** "tới" thành "tối", "thôi quên" thành "thói quen", "mai" có thể là tên người. Bộ giải ngày giờ khớp theo từng từ; luôn thêm ca eval cho bẫy mới.
- **Hot reload của Vite đôi khi giữ mã cũ** của các listener toàn cục (như `Layout.tsx`). Khi thử sửa lỗi bàn phím, tải lại trang trước khi kết luận.
- **Esc:** hộp thoại `aria-modal` đóng trước; `Layout` gọi `preventDefault` để khung Trợ lý không đóng theo. Listener mới nên kiểm `e.defaultPrevented`.
- **PowerShell 5.1** không có `&&`. Git Bash dùng được cho lệnh POSIX. In tiếng Việt từ Python cần `PYTHONIOENCODING=utf-8`.
