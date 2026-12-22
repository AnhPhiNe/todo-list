# Đối chiếu ngoại tuyến trước khi đánh giá Agent

> **Tài liệu lưu trữ:** đối chiếu của v24 tới v28.3 với gpt-6.1-terra. Câu trích và cờ `recheck` nhắc ở đây đã bị gỡ từ v29. Số đo hiện tại ở [../README.md](../README.md).

## Cách đọc kết quả từ v28.3

Mỗi lượt lưu `review_quotes` theo mã thao tác để bộ chấm dùng lại đúng câu trích khi chạy guard. `Recheck rate` là tỷ lệ thao tác có cảnh báo trong các lượt có dữ liệu đo. Báo cáo JSON cũng có tỷ lệ theo lượt có đề xuất, mã các ca có cảnh báo và các ca vừa có cảnh báo vừa có hành động sai theo kỳ vọng. Hai sự kiện trong cùng một ca có thể thuộc hai thao tác khác nhau.

Một cảnh báo không tự động biến đề xuất sai thành đúng hoặc ngược lại. Tệp cũ không có câu trích và không ghi nhận cảnh báo được loại khỏi mẫu số này. Xem `recheck.missing_quote_runs` để biết số lượt thiếu căn cứ phát lại. Tỷ lệ chính xác của v28.3 cần được đo trên lần chạy mô hình mới.

Các thay đổi v28.3 thay thế chính sách giờ ở mục v28.2 bên dưới. Giờ trống và giờ bận đều tính trên 00:00–24:00. Giờ sinh hoạt là ưu tiên khi tìm lịch. Mục cần kiểm tra lại hoặc giờ bất thường do Agent chọn phải được tích riêng.

## Thay đổi v28.2 (14/12/2026)

- Đọc câu chữ tiếng Việt (buổi, "trước/sau", "mai", "đừng thêm", đơn vị thời lượng) không còn chặn lời khai hay gỡ `user_specified`. Kết quả thành cờ `recheck`: đề xuất vẫn tới thẻ, không tích sẵn, có lý do. Lớp chặn chỉ dùng cấu trúc và chữ số người dùng viết (ngày dd/mm, giờ của `user_specified`, giờ của luật, sổ yêu cầu).
- Trợ lý tự tìm giờ theo thứ tự 8:00–22:00, 22:00–24:00, 6:00–8:00, không tự chọn trước 6:00. Giờ người dùng nói vẫn được cả 0:00–24:00.
- Phát lại Python trên hai tệp cũ không đổi: 91,54% (v24) và 91,41% (v25) đề xuất được giữ nguyên. Phát lại không có câu trích theo mục nên không tính cờ `recheck`.

## Chấm lại bằng v28.1

Đã tính lại từng điều kiện và kết quả từ hai tệp gốc, giữ nguyên câu trả lời của mô hình. Cả 510 bản ghi giữ nguyên điểm. Hai lần chạy có chung 166 ca nên tổng này có tính cả ca lặp.

| Dữ liệu cũ | Đạt ngay | Hỏi lại ngoài kỳ vọng | Sai | Thao tác qua kiểm tra TypeScript |
| --- | ---: | ---: | ---: | ---: |
| v24, 166 ca | 165 | 0 | 1 | 201/201 |
| v25, 344 ca phát triển | 325 | 10 | 9 | 340/340 |

Chỉ 9 ca trong mỗi tệp bật kiểm tra trước hạn. Có 5 ca v24 và 7 ca v25 kiểm tra luật ghi nhớ. Test hồi quy riêng kiểm tra kết thúc đúng hạn, quá một phút và luật khác nhãn. Eval giả đã đi qua sổ yêu cầu và chỉ kiểm tra khả năng chạy luồng. Pytest có kiểm tra cấu trúc, số lượng và khả năng nạp cả hai tập dữ liệu. Không chạy suy luận hay chấm điểm trên 86 ca giữ riêng.

Trên 166 ca chung, Python giữ nguyên 178/201 thao tác v24 và 176/198 thao tác v25. So với bộ kiểm tra v28, có thêm 6 và 5 thao tác mất cờ `user_specified` vì thiếu bằng chứng giờ bắt đầu theo quy tắc mới. Trong số đó, HV1 chuyển từ rủi ro thấp sang vừa cho cách viết “9 rưỡi tối”. Giờ của các thao tác này không đổi. Dữ liệu cũ thiếu liên kết từng yêu cầu với câu trích nên việc phát lại có thể yêu cầu xác nhận dư. Tỷ lệ giữ nguyên khác với tỷ lệ thực thi thành công trong ứng dụng.

Để chấm lại, chạy lệnh sau trong thư mục `agent` với thư mục đầu ra mới. Công cụ từ chối ghi đè kết quả đã có. Khi chạy các lệnh phát lại bên dưới, dùng hai tệp đã chấm lại trong thư mục mới cho cả TypeScript và Python.

```powershell
.\.venv\Scripts\python.exe -X utf8 -m evals.rescore evals/results/full166-20261212-163943.json evals/results/v25-430.json --out-dir evals/results/v28-1-rescored
```

## Mốc so sánh v27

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
