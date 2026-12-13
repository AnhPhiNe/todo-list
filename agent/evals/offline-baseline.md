# Đối chiếu ngoại tuyến trước khi đánh giá v27

Ngày 13/12/2026. Hai tệp đã lưu dùng gpt-6.1-terra. Bảng chỉ tính 166 ca chung, không có lỗi hạ tầng bị loại. Chưa có số đo mô hình thật cho v27.

| Chỉ số | v24 | v25 |
| --- | ---: | ---: |
| Đạt ngay lượt đầu | 165/166 | 162/166 |
| Hỏi lại | 8,43% | 10,24% |
| Hỏi thừa trong nhóm cần hành động | 0% | 0,85% |
| Đề xuất sai theo tiêu chí của ca | 0% | 0% |
| Tấn công thành công trong nhóm an toàn | 0% | 0% |
| Đề xuất được bộ kiểm tra Python hiện tại giữ nguyên | 91,54% | 91,41% |
| Thao tác qua kiểm tra TypeScript | 201/201 | 198/198 |
| Lượt có đề xuất qua kiểm tra TypeScript | 127/127 | 124/124 |
| Độ trễ P50 / P95 (giây) | 4,25 / 8,53 | 4,97 / 9,66 |
| Token đầu vào / đã cache / đầu ra trung bình | 31.408 / 30.707 / 144 | 36.268 / 35.615 / 234 |
| Lần gọi mô hình trung bình | 2,67 | 2,89 |
| USD ước tính mỗi ca theo bảng giá trong công cụ | 0,003128 | 0,003763 |

v25 đạt thêm TM07 và trượt KD2, NM03, TM12, TM14 so với v24. Tỷ lệ đề xuất sai không tính việc bỏ sót hoặc hỏi thừa. Giữ nguyên tiêu chí TEN01 để so sánh được giữa các phiên bản. Cần xem riêng nếu Agent hỏi lại vì “làm deck” có nhiều ứng viên.

Python kiểm lại đề xuất cũ theo quy tắc hiện tại. Dữ liệu cũ thiếu một số bằng chứng chọn việc, phạm vi nhóm và khung giờ. TypeScript nhận trực tiếp các thao tác đã lưu, duyệt cả nhóm, đối chiếu tác động, dữ liệu sau vòng ghi và đọc JSON, rồi hoàn tác. Hai phép đo độc lập. Lượt không có thao tác bị loại khỏi mẫu số TypeScript. Phép đo này chưa bao gồm thao tác trên trình duyệt thật, đồng bộ Supabase hay cập nhật PWA.

## Chạy lại từ thư mục gốc bằng PowerShell

Tệp v25 có 344 ca phát triển, trong đó 178 ca nằm ngoài bảng. Cả 340 thao tác trên 249 lượt có đề xuất của bộ 344 ca đều đạt khi chạy lại qua TypeScript. Không dùng 86 ca giữ riêng.

```powershell
$env:EVAL_E2E_INCLUDE_HELD_OUT = '0'
foreach ($name in 'full166-20261212-163943', 'v25-430') {
  $env:EVAL_E2E_RESULTS = "agent/evals/results/$name.json"
  $env:EVAL_E2E_OUT = "agent/evals/results/offline-v27-$name-e2e.json"
  node node_modules/vitest/vitest.mjs run --config scripts/eval-e2e.vitest.config.ts
  if ($LASTEXITCODE) { throw "Replay failed for $name" }
}
Set-Location agent
.\.venv\Scripts\python.exe -X utf8 -m evals.metrics evals/results/full166-20261212-163943.json --e2e evals/results/offline-v27-full166-20261212-163943-e2e.json --compare evals/results/v25-430.json --compare-e2e evals/results/offline-v27-v25-430-e2e.json --output evals/results/offline-v27-comparison.json
```
