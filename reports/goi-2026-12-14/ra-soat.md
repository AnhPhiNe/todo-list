# Gói và lượt · Rà soát và đề xuất

Ngày 14/12/2026.

**Code đã đọc:**
- `components/PlansView.tsx`, `AccountMenu.tsx`, `AccountCode.tsx`.
- `lib/plans.ts`, `lib/credits.ts`, `store/auth.ts`.
- `mobile/MobileShell.tsx` (thẻ lượt trong Menu).
- Màn hết lượt trong `agent/AgentChat.tsx` và `mobile/MobileAssistant.tsx`.

**Kế hoạch:** mục 12 trong `docs/ke-hoach-hoan-thien-nhip.md`. Chỉ đọc code.

**Giữ nguyên, không đổi:**
- Giá, gói, số lượt: Nhẹ 29.000đ/30 lượt, Pro 59.000đ/75 lượt.
- Quy tắc trừ lượt: ảnh tính 2 lượt, duyệt đề xuất không tốn lượt.
- 3 lượt thử, chính sách hoàn tiền, cách mua qua Threads và nhập mã, luồng Trợ lý.

Trang này chỉ làm lại **cách giải thích**.

## Hiện có

| Phần | Hiện trạng |
|---|---|
| Trang `/goi` | Đầu trang ghi số lượt còn lại → hai thẻ gói (Nhẹ, Pro "Lợi hơn · −19%") → nút "Liên hệ mua gói" (chép sẵn lời nhắn) → mã tài khoản → "Đã có mã? Nhập mã" (thu gọn) → Lịch sử nạp (thu gọn) → Hỏi nhanh (thu gọn, 5 câu). |
| Số lượt ở chỗ khác | Thanh bên: "Còn N lượt AI". Menu mobile: thẻ lượt, chuyển vàng khi còn ≤ 2. Cài đặt mobile: "Gói và lượt · còn N". Trợ lý: một ô nhỏ ghi số lượt. |
| Hết lượt | Desktop và mobile hiện chữ khác nhau. Mobile không nói "các phần khác vẫn dùng được". Không có cảnh báo sắp hết trong Trợ lý. |

## Vấn đề chính

1. **"Một lượt là gì" bị giấu** trong Hỏi nhanh. Quy tắc ảnh tính 2 lượt và duyệt đề xuất miễn phí cũng vậy.
2. **Thẻ gói thiếu ý nghĩa.**
   - Dòng "khoảng 1 lần/ngày trong 1 tháng" đã có trong code nhưng không hiện ra.
   - "−19%" không nói so với cái gì.
   - Không có giá mỗi lượt.
3. **"Pro" bị nhầm.** Tài khoản miễn lượt hiện "Không giới hạn · Gói Pro", trong khi gói Pro mua được chỉ có 75 lượt.
4. **Cách mua dài và rải rác.** Đủ các bước là: chép lời nhắn → mở Threads → nhắn → chuyển khoản → nhận mã → quay lại nhập mã. Trang chỉ giải thích bước đầu; ô nhập mã thì bị thu gọn. Mã tài khoản hiện ở 2 chỗ.
5. **Chưa đăng nhập vẫn bấm mua được**, nhưng lời nhắn thiếu mã tài khoản nên không cộng lượt được.
6. **Cách gọi số lượt lệch nhau:** "lượt AI", "lượt Trợ lý", "N lượt còn lại", "Còn 2/3 lượt". Dòng đầu của Lịch sử nạp "+3 lượt" dễ hiểu nhầm là số còn lại.
7. **Quá nhiều phần thu gọn.** Hoàn tiền, hạn dùng và cách tính đều phải bấm mở mới thấy.

## Đề xuất

| # | Đề xuất | Ghi chú |
|---|---|---|
| 1 | **Đầu trang:** số lớn "26 lượt" kèm một thanh mảnh, dưới là "3 lượt thử · 23 lượt đã mua". Cả app chỉ dùng một cách gọi: "**lượt Trợ lý**", bỏ chữ "AI". | |
| 2 | **"Cách tính lượt"** luôn hiện, gồm 3 dòng biểu tượng: 💬 Nhờ Trợ lý một lần = 1 lượt · 🖼 Gửi kèm ảnh = 2 lượt · ✓ Duyệt đề xuất = miễn phí. | Đúng quy tắc hiện tại. |
| 3 | **Thẻ gói:** tên · giá · "30 lượt" · "≈ 1 lần/ngày trong 1 tháng" · "~970đ/lượt" · "Không hết hạn". Nhãn của Pro: "Rẻ hơn 19% mỗi lượt". | Chỉ hiện số liệu đã có trong `lib/plans.ts`. |
| 4 | **Cách mua thành 3 bước đánh số**, luôn hiện: ① Chép lời nhắn (có sẵn mã tài khoản) → ② Nhắn Nhịp qua Threads (nút "Mở Threads") → ③ Nhập mã nhận được (ô nhập ngay tại đây). Bước đang làm hiện màu nhấn. | Luồng vẫn như cũ, chỉ trình bày lại. Mã tài khoản chỉ hiện ở bước ①. |
| 5 | **Chưa đăng nhập:** nút mua đổi thành "Đăng nhập để mua", kèm một dòng giải thích cần mã tài khoản để cộng lượt. | Chặn trường hợp mua mà không cộng được. Cần bạn đồng ý vì có đổi hành vi nút. |
| 6 | **Hoàn tiền rút còn 3 dòng ngắn luôn hiện:** "Chưa dùng, 7 ngày: hoàn đủ" · "Dùng một phần, 30 ngày: hoàn phần còn lại" · "Lỗi do Nhịp: tự trả lượt". Hai dòng còn lại nằm trong "Chi tiết". | Nội dung giữ nguyên. |
| 7 | **Tài khoản miễn lượt** chỉ ghi "Không giới hạn", bỏ chữ "Gói Pro" để khỏi nhầm với gói mua được. | Chỉ đổi chữ hiển thị. |
| 8 | **Sắp hết (≤ 2 lượt):** ô số lượt trong Trợ lý chuyển màu ấm kèm "Còn 2 · Xem gói", giống trên desktop và mobile. **Hết lượt:** desktop và mobile cùng một mẫu, gồm "Đã hết lượt Trợ lý", "Các phần khác của Nhịp vẫn dùng bình thường" và nút "Xem gói". | Chỉ đổi giao diện, không đổi logic Trợ lý. |
| 9 | **Lịch sử nạp:** dòng đầu đổi thành "Lượt thử khi đăng ký · +3". Mỗi mã đã nạp là một hàng phẳng. | |
| 10 | Ghi chú cho phiên Agent: lời hỏi ý kiến về gói trong Trợ lý vẫn ghi gói "dự kiến sau beta", trong khi gói đã bán. | Không sửa ở đây, chỉ báo lại. |

## Trạng thái cần vẽ trong mockup

Trang mới: `goi-moi.html?th=…`. Vẽ ở desktop 1440 và mobile 390, kèm 5 cảnh cho trạng thái mặc định.

- Còn lượt (mặc định).
- Sắp hết (2 lượt).
- Hết lượt.
- Không giới hạn.
- Chưa đăng nhập.
- Đã chép lời nhắn (bước ② đang sáng).
- Nhập mã thành công và nhập mã lỗi.
- Ô số lượt sắp hết và màn hết lượt trong Trợ lý, ở desktop và mobile.
