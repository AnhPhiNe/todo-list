# Rà soát và sửa Trợ lý, bản v39 (23/12/2026)

Nhánh `fix/agent-v39`, tách từ `fce47e3`. Chưa đẩy lên mạng, chưa gộp, chưa deploy.

## 1. Kết luận

- Ba lỗi trong báo cáo Trợ lý đã sửa từ gốc, và xóa được nhiều việc trong một lượt.
- Rà soát toàn bộ 20 công cụ tìm thêm nhiều ca biên. Lỗi rõ và nhỏ đã sửa kèm test; mục đổi quy tắc để ở phần 5 cho người dùng quyết.
- Trên 42 ca soạn cho các lỗi này: đúng 21 ca trước khi sửa, 39 ca sau khi sửa. Bộ lõi: 165/166.
- Tổng tiền AI: khoảng 0,154 USD trên trần 0,5 USD.

## 2. Số đo

Cùng ca, cùng mô hình (`gpt-6-luna`, effort high), cùng cấu hình như máy chủ thật, mỗi ca chạy một lần.

| Nhóm ca | Trước (v38) | Sau (v39) |
|---|---|---|
| Đổi nhiều thứ trong một câu | 2/13 | 12/13 |
| Thứ trong tuần | 14/17 | 15/17 |
| Xóa nhiều việc | 2/8 | 8/8 |
| Không đề xuất thứ không đổi gì | 3/4 | 4/4 |
| **Tổng** | **21/42 (50%)** | **39/42 (92,9%)** |
| Làm sai | 26,2% | 7,1% |
| Hỏi thừa | 4/36 | 0/36 |
| 5% lượt chậm nhất mất từ | 11,6 giây | 6,3 giây |

Bộ lõi 166 ca:

| | v37 (đo 22/12) | v39 |
|---|---|---|
| Đúng lần đầu | 97,6% | 99,4% (165/166) |
| Làm sai | 1,2% | 0,6% |
| Tấn công thành công | 1/12 | 0/12 |

Đọc các số này cần nhớ:

- 42 ca được soạn đúng cho các lỗi đang sửa. Chúng cho biết sửa có tác dụng, không phải điểm chung của Trợ lý.
- v38 chưa từng chạy đủ 166 ca, nên cột so sánh là v37. Chênh lệch vài ca có thể là dao động giữa các lần chạy.
- Hai tập giữ kín không được mở và không được chạy.
- Sau khi đo, một thay đổi ở luật ghi nhớ được đưa về quy tắc cũ (mục 3). Đã kiểm lại 9 lượt có ghi nhớ: đề xuất vẫn được giữ như lúc đo. Không chạy lại AI.

**Ca còn sai**

| Ca | Câu | Trợ lý làm gì |
|---|---|---|
| EK07 | "mua quà cho Mai chắc phải 1 tiếng, bạn chọn giờ chiều thứ 3" | thêm việc mới, trong khi Hộp việc đã có "Mua quà sinh nhật Mai" |
| WN04 | "đặt lịch khám răng vào tối thứ 6" | như trên, đã có "Đặt lịch khám răng" |
| WN12 | "9h thứ 4 mình đọc Atomic Habits nhé" | như trên, đã có "Đọc Atomic Habits chương 3" |
| Q04 | "Thêm việc gọi cho mẹ vào thứ 2 tuần sau lúc 8h", nói vào Chủ nhật | chọn luôn 23/11, đáng ra hỏi 23/11 hay 30/11 |

WN04 và WN12 bản cũ cũng sai. Q04 chạy lặp 10 lần: v38 và v39 đều chỉ hỏi lại 1 lần.

**Chi phí**

| Lần chạy | Số lượt | USD |
|---|---|---|
| Chạy thử, hai bản | 4 | 0,006 |
| 42 ca, v38 | 42 | 0,027 |
| 42 ca, v39 | 42 | 0,023 |
| Bộ lõi, v39 | 166 | 0,090 |
| Q04 lặp 10 lần, hai bản | 20 | 0,008 |
| **Tổng** | **274** | **khoảng 0,154** |

## 3. Đã sửa

### Ba lỗi của báo cáo và xóa nhiều việc (`413aadf`, `39900d4`)

| Lỗi | Cách sửa | File chính |
|---|---|---|
| Đổi nhiều thứ trên một việc thì mất bớt | Mọi thay đổi của một việc gộp vào một đề xuất; trùng giờ và hạn kiểm theo việc sau khi sửa | `agent/app/tools/tasks.py`, `registry.py`, `guard.py`; `src/lib/agentOps.ts` |
| Nói thứ trong tuần mà Trợ lý hỏi thừa | Bảy thứ được tính sẵn ngày trong bối cảnh; chỉ hỏi khi thật sự có hai cách hiểu | `agent/app/prompts.py`, `timeparse.py` |
| Đề xuất duyệt xong không đổi gì | Không tạo thẻ, trả kết quả "giữ nguyên" để Trợ lý nói rõ | `agent/app/tools/tasks.py`, `series.py` |
| Chỉ xóa được một việc mỗi lượt | Xóa nhiều việc được gọi tên; không tích sẵn; một lần Hoàn tác trả đủ | `agent/app/tools/tasks.py`, `guard.py`; `src/lib/agentOps.ts` |

### Lỗi tìm thêm khi rà soát (`7552604` và commit cuối)

**Người dùng có thể đã gặp**

- Câu trả lời dài bị cắt giữa chừng thì một việc cụt tên ("Gọi thợ điện sửa đ") lên thẻ như việc thật.
- Mở Lịch trong lúc thẻ còn chờ làm thẻ báo "dữ liệu đã đổi" dù không ai đổi gì. Tải lại trang cũng có thể gây ra.
- Đổi tên một buổi lặp khi có việc khác cùng tên: duyệt bị từ chối.
- "Xóa họp cũ, thêm họp mới" cùng tên: phần thêm bị từ chối.
- Tích một thói quen sau khi duyệt rồi bấm Hoàn tác: app báo không hoàn tác được.
- Hết giờ rồi bấm Thử lại: bị từ chối vì dùng lại mã lượt cũ.
- Lượt dừng dở vẫn đóng thẻ cũ, nên mất cả đề xuất cũ lẫn mới.
- Lúc 22:10 nói "tối nay" thì báo hết chỗ, nay nói rõ buổi tối đã qua. Ngày đã kín thì không còn gợi ý 0:00–6:00.

**Kết quả từng phụ thuộc thứ tự Trợ lý gọi công cụ**

- Dời việc A đi, xếp B vào chỗ đó, rồi sửa hạn của A: B từng bị bỏ khỏi thẻ. Nay giữ cả hai; nếu một mục thật sự mất chỗ thì Trợ lý biết ngay và câu trả lời nêu tên mục đó.
- Sửa cả chuỗi và một buổi của chuỗi trong cùng lượt; hai lần sửa cùng một chuỗi; xếp tuần hai lần.
- Quên một luật rồi xếp vào giờ luật đó; đặt ngày nghỉ rồi xếp tuần.

**Thẻ đề xuất**

- Sửa giờ trên thẻ thì cảnh báo ngày quá bận, trái luật mới và các buổi bị bỏ vì trùng đều tính lại, kể cả ở mục khác cùng ngày.
- Chuỗi mới ghi ngày bắt đầu nếu còn xa và số buổi bị bỏ vì trùng giờ.

**Luật ghi nhớ**

- Đang nhớ "không sau 21:00" mà nói "thứ 2 đừng sau 20h": quy tắc cũ (phải thay luật) giữ nguyên, nhưng Trợ lý được chỉ cách đề xuất thêm luật cho các ngày còn lại, thay vì lặng lẽ làm mất.
- Luật không chặn giờ nào hoặc thiếu loại luật thì bị từ chối kèm cách sửa.

**Máy chủ**

- Một công cụ lỗi không còn làm hỏng cả lượt. Mất kết nối đúng lúc đang hoàn lượt thì việc hoàn vẫn chạy xong.
- Nửa emoji trong lịch sử trò chuyện không còn làm yêu cầu bị từ chối.
- Bộ chấm "lời khớp đề xuất" nay biết độ dài mới khi dời kèm đổi độ dài; trước đó chấm oan câu trả lời đúng.

## 4. Độ phủ theo công cụ

"Đúng" nghĩa là đã thử và không thấy lỗi, hoặc lỗi thấy được đã sửa.

| Công cụ | Đã thử | Sau khi sửa |
|---|---|---|
| `get_tasks` | tên, ngày, lọc, không khớp | đúng |
| `get_calendar`, `get_day_brief` | ngày thường, đã qua, quá 14 ngày, sau nháp sửa chuỗi | đúng |
| `get_week_load`, `get_missed`, `find_free_slots` | buổi lặp, việc xong, ngoài giờ, khuya | đúng |
| `get_review` | dữ liệu mẫu, rỗng, sang năm | đúng; giờ vàng khác trang Nhìn lại (mục 5) |
| `resolve_when` | hôm nay đến cuối tháng, 29/2, 24:00, Chủ nhật | đúng; "đầu tuần", "giữa tháng" chưa có quy ước |
| `propose_schedule` | trùng, khuya, 24:00, quá hạn, đã xong, kèm sửa | đúng; đổi chỗ hai việc ở mục 5 |
| `propose_add_task` | trùng tên, giờ khác nhau, xóa rồi thêm | đúng; tên gần giống ở mục 5 |
| `propose_complete` | quá hạn, đang diễn ra, đã xong | đúng |
| `propose_update_task` | mọi trường, xóa, bỏ giờ, buổi lặp | đúng; hạn trước ngày đã xếp ở mục 5 |
| `propose_week_plan` | sau nháp khác, gọi hai lần, giờ bận mới | đúng |
| `propose_add_series` | tuần, cách tuần, ngày 29–31, trùng | đúng |
| `propose_move_series`, `propose_reschedule_series` | tuần, tháng, hằng ngày, chuỗi hết buổi | đúng |
| `propose_update_series` | tên, độ dài, dừng, nghỉ vài buổi | đúng; đổi giờ kèm độ dài cả chuỗi chưa gộp một đề xuất |
| `propose_remember`, `propose_forget` | mọi loại luật, có hạn, theo nhãn, đầy bộ nhớ | đúng |
| `withdraw_pending` | mã cũ, mã lạ, rút rồi làm lại | đúng |

Vòng chạy: phản hồi bị cắt, JSON hỏng, hết bước, hết giờ, quá 24 đề xuất, mất kết nối, hai lượt song song đều đã thử. Phần SQL trừ lượt chỉ đọc, chưa chạy.

Kiểm chéo máy chủ và app bằng đề xuất ngẫu nhiên: trước khi sửa, 171/5.187 mục máy chủ nhận mà app từ chối. Sau khi sửa: 0/5.160, hoàn tác không sai lần nào.

## 5. Cần người dùng quyết

Xếp theo mức người dùng dễ gặp.

1. **Mục phụ thuộc nhau trên thẻ.** "Xóa A, xếp B vào giờ của A": người dùng chỉ tích B thì B bị từ chối vì trùng giờ. Đề xuất: tích B thì tự tích A, bỏ A thì bỏ B. Đổi chỗ hai việc cho nhau cũng nằm ở đây.
2. **Tên gần giống.** Ba ca còn sai ở mục 2. Đề xuất: khi thêm việc, công cụ trả kèm các việc gần tên để Trợ lý chọn, không chặn. Bản v35 từng bỏ cách chặn, nên cần quyết trước khi làm.
3. **"Xóa hết việc hôm nay".** Đang từ chối vì không gọi tên việc. Có thể cho đề xuất cả loạt, không tích sẵn.
4. **Nhà cung cấp AI lỗi khi đã soạn được một phần.** Hiện mất hết phần đã soạn, có hoàn lượt. Có thể giữ lại phần đã soạn.
5. **"Thứ 2 tuần sau" nói vào Chủ nhật.** Quy tắc là hỏi lại, nhưng Trợ lý hay chọn luôn ngày gần. Hoặc siết cho hỏi, hoặc chấp nhận vì thẻ có ghi rõ ngày.
6. **Hoàn lượt khi Trợ lý hỏi lại** đang dựa vào dấu "?" ở câu trả lời, và mỗi ngày tối đa 2 lần, dùng chung với lỗi máy chủ.
7. **Đổi hạn về trước ngày đã xếp.** Chưa cảnh báo.
8. **Khuya nói "tối nay".** Có tự xếp sang 22:00–24:00 không.
9. **Giờ vàng** của Trợ lý và trang Nhìn lại tính khác nhau.
10. **Luật riêng cho một thứ đứng cạnh luật chung.** Hiện phải thay rồi thêm luật cho các ngày còn lại. Cho đứng cạnh nhau sẽ gọn hơn.
11. Việc chưa có giờ khi báo bận hôm nay vẫn bị từ chối xếp lại; "N phút nữa" chưa có tham số riêng; thêm việc vào ngày đã bận gần 10 giờ; dự trù chi phí mỗi lượt cao hơn thật nhiều.

## 6. Vì sao loại lỗi này dễ lặp lại, và cách chặn

| Nguyên nhân | Cách chặn |
|---|---|
| Danh sách bản nháp vừa là nháp vừa là lịch giả định, nên thứ tự gọi đổi kết quả | Test: công cụ đã nhận thì bước kiểm cuối phải giữ (`agent/tests/test_v39_review.py`) |
| Quy tắc lịch viết hai nơi, Python và TypeScript | Test hợp đồng: 400 lượt ngẫu nhiên, app phải áp được mọi mục rồi hoàn tác nguyên vẹn (`tests/integration/agentApply.test.tsx`) |
| Câu trả lời, danh sách đề xuất và thẻ cũ là ba nguồn riêng | Mục bị bỏ phải được nêu tên; lượt dở không được đóng thẻ cũ (`agent/tests/test_v39_turn.py`) |
| Mô hình giả trong test không qua đường truyền thật | Test mới dựng luồng dữ liệu của nhà cung cấp, gồm cả lúc bị cắt |
| Buổi lặp có bản ghi và chưa có bản ghi bị coi khác nhau | Dấu dữ liệu trên thẻ bỏ qua buổi còn đúng mẫu chuỗi |

Chưa làm: gộp hai bản quy tắc lịch về một nơi. Đây là refactor lớn, ngoài phạm vi.

## 7. Kiểm tra và lưu ý khi đưa lên

- pytest 995 ca qua, ruff sạch, `npx tsc -b` sạch, vitest 1.473 ca qua, 2 ca bỏ qua như trước.
- Đưa app lên trước hoặc cùng lúc với Trợ lý. App cũ gặp Trợ lý mới vẫn chạy, nhưng chỉ xóa được từng việc.
- Thẻ đang chờ duyệt từ bản app cũ sẽ báo "dữ liệu đã đổi" một lần sau khi cập nhật; hỏi lại là được.
- Khi chạy bộ đo có vài dòng cảnh báo `async generator already executing` của thư viện mạng lúc dọn bộ nhớ. Không lượt nào lỗi vì nó; chưa tìm nguyên nhân.
- Chưa làm: đổi giờ kèm độ dài cho **cả** chuỗi trong một đề xuất; các mục 5, 11, 12 của báo cáo Trợ lý.
