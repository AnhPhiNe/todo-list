# Nhịp Agent vNext

> **Tài liệu lưu trữ:** ghi chú lúc làm v25 (13/12/2026). Sổ yêu cầu và tìm kiếm lai nhắc ở đây đã bị gỡ. Hiện trạng ở [README.md](README.md).

Cập nhật ngày 13/12/2026. Bắt đầu từ cây làm việc trên main tại daa8059, gồm các thay đổi v24 chưa commit. Giữ nguyên các thay đổi riêng của người dùng.

## Baseline v24

- Mã cục bộ sau sửa TM07 đã lưu ở `evals/results/baseline-v24-local.zip`. SHA-256 của tập app/*.py khi chụp là `8d9759ba8b90b895b3a4d7e9294faf74a5efb6101f954ef0b36b0f494b00c857`.
- `evals/results/full166-20261212-163943.json` chạy trước sửa TM07 đạt 165/166. P50 4,25 s, P95 8,53 s. Bản sau sửa có 10/10 lượt kiểm lại ở `evals/results/scope-check-20261212-213717.json`.
- Migration `20261212090000_agent_extension_receipts.sql` đã kiểm tra cục bộ, cần áp trước backend sử dụng RPC mới.


## Trạng thái 13/12 07:13

Mã v25 đã tích hợp trong workspace, chưa commit, chưa redeploy. Không ghi đè các thay đổi Focus riêng của người dùng. Automation trong chat ebbd828a-39ac-42ce-a77a-8e075785f638 đã tạo cho 12:08, tắt khi hoàn tất.

- P1: app/intent.py và graph.py quản lý declare_requests, ID, ràng buộc, hoãn có lý do, lỗi có mã và ngừng retry, xác minh sau ghi + hoàn tác tại src/lib/agentVerification.ts, agentActions.ts. Trường hợp khai báo thiếu dòng rõ ràng bị chặn, việc trích đầy đủ câu tự do vẫn phụ thuộc model. API thật yêu cầu intent. Có kiểm thử tích hợp ledger bật intent.
- P2: app/prompt_parts/, compact_history, trí nhớ có valid_from, valid_until, label_id, cùng UI và feedback giờ ưu tiên. app/retrieval.py, evals/retrieval.py. Kết quả ở evals/results/v25-retrieval-report.json (15 truy vấn giả lập, 12 có đích): Recall@3 50% từ khóa, 66,7% fuzzy, 91,7% hybrid chữ và cùng 91,7% với embedding; chưa bật embedding production. Cần chỉnh fallback fuzzy tránh che chuỗi khớp chính xác ở get_tasks khi hết vòng benchmark.
- P3: 344 ca development + 86 held-out, CLI --extended, --development, --held-out, --ablate. Module dashboard, benchmark đã có; cần tạo lại báo cáo bằng số liệu v25 và kiểm tra trình duyệt. Hai pilot (8 ca rồi 12 ca, 12 ca sau đều đạt). 630 pytest đạt trước lần rà cuối. Build đã qua. Vitest 1069/1069 đạt gồm cả ledger (29 ca tích hợp).
- Đang chạy 430 ca thật trong phiên 27744, lưu mỗi ca tại agent/evals/results/v25-430.json với model, prompt, sha256 và runs. Tệp chỉ chứa kết quả của các ca đã xử lý. Phiên dùng model=make_model(s,bounded=True,retries=0), run_case(model,c,s.max_steps), dump([r]), 2 luồng. Kiểm tra số ID hiện có và tiến trình trước khi chạy lại. SHA-256 là băm nối bytes tất cả app/**/*.py theo thứ tự path. Chưa thay đổi mã nguồn khi đang chạy. Nếu ngắt chỉ chạy ID chưa có. Nếu lỗi hạn mức: giữ số liệu lần đầu, chạy lại riêng lỗi hạ tầng. Không tối ưu theo từng câu held-out.
- Để so sánh: từ thư mục agent, python -m evals.dashboard evals/results/full166-20261212-163943.json evals/results/v25-430.json --output evals/results/dashboard.html; python -m evals.benchmark với hai đường dẫn tương tự và --output evals/results/paired-comparison.json. Chạy thí nghiệm ablation trên các ca development đại diện nếu được phép. Kiểm tra Ruff format --check, pytest, npm test, npm run build. Cần cập nhật hướng dẫn và kết quả còn thiếu. So sánh độ chính xác, P50/P95, chi phí, tìm lỗi nghiêm trọng. Kiểm tra trạng thái quota trước các bước lớn. Chưa áp dụng migration Supabase hay deploy.
