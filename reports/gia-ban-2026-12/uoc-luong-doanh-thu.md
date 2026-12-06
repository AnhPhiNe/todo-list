# Ước lượng doanh thu theo số người dùng (giá A)

*Lập ngày 06/12/2026. Giá: Nhẹ 29.000đ/40 lượt, Pro 59.000đ/100 lượt. Ước lượng theo giả định, không phải dự báo.*

## Giả định chung

- **Người thử** = số người dùng Trợ lý trong tháng (đăng nhập và dùng lượt thử). Người chỉ dùng phần miễn phí (việc, lịch, vườn) không tốn chi phí AI.
- Người mua: 30% Nhẹ, 70% Pro → doanh thu trung bình 50.000đ/người mua. Tính như họ dùng hết lượt ngay trong tháng (thận trọng). Phí thu tiền 2%.
- Chi phí cố định/tháng: Vercel Pro 526.000đ (bắt buộc khi bán, theo điều khoản Hobby); từ 3.000 người thử cộng Supabase Pro ~675.000đ.
- Chỉ tính một tháng, **chưa tính người mua lại** (người mua lại không tốn lượt thử, gần như lãi thuần). Chưa trừ thuế.

## Kịch bản 1 — hiện tại (thận trọng)

Chi phí 300đ/lượt (trung vị 250đ + 20% dự phòng phí ghi đệm). 5 lượt thử/người. Lãi mỗi người mua ≈ **24.000đ**; mỗi người thử tốn ≈ **1.500đ**.

Mỗi ô: số người mua · doanh thu · **lãi/lỗ sau mọi chi phí**.

| Người thử/tháng | Chi phí lượt thử | Cố định | Mua 1% | Mua 3% | Mua 5% | Mua 8% | Hòa vốn khi mua |
|---:|---:|---:|---|---|---|---|---:|
| 100 | 150.000đ | 526.000đ | 1 · 50.000đ · **−652.000đ** | 3 · 150.000đ · **−603.000đ** | 5 · 250.000đ · **−554.000đ** | 8 · 400.000đ · **−481.000đ** | 27.7% |
| 300 | 450.000đ | 526.000đ | 3 · 150.000đ · **−903.000đ** | 9 · 450.000đ · **−756.000đ** | 15 · 750.000đ · **−610.000đ** | 24 · 1.200.000đ · **−390.000đ** | 13.3% |
| 500 | 750.000đ | 526.000đ | 5 · 250.000đ · **−1.154.000đ** | 15 · 750.000đ · **−910.000đ** | 25 · 1.250.000đ · **−666.000đ** | 40 · 2.000.000đ · **−300.000đ** | 10.5% |
| 1.000 | 1.500.000đ | 526.000đ | 10 · 500.000đ · **−1.782.000đ** | 30 · 1.500.000đ · **−1.294.000đ** | 50 · 2.500.000đ · **−806.000đ** | 80 · 4.000.000đ · **−74.000đ** | 8.3% |
| 3.000 | 4.500.000đ | 1.201.000đ | 30 · 1.500.000đ · **−4.969.000đ** | 90 · 4.500.000đ · **−3.505.000đ** | 150 · 7.500.000đ · **−2.041.000đ** | 240 · 12.000.000đ · **155.000đ** | 7.8% |
| 5.000 | 7.500.000đ | 1.201.000đ | 50 · 2.500.000đ · **−7.481.000đ** | 150 · 7.500.000đ · **−5.041.000đ** | 250 · 12.500.000đ · **−2.601.000đ** | 400 · 20.000.000đ · **1.059.000đ** | 7.1% |

## Kịch bản 2 — đã tối ưu

Tăng tỷ lệ trúng đệm để chi phí còn ~150đ/lượt (báo cáo giá mục 5, chưa làm), giảm lượt thử còn 3. Lãi mỗi người mua ≈ **37.000đ**; mỗi người thử tốn ≈ **450đ**.

Mỗi ô: số người mua · doanh thu · **lãi/lỗ sau mọi chi phí**.

| Người thử/tháng | Chi phí lượt thử | Cố định | Mua 1% | Mua 3% | Mua 5% | Mua 8% | Hòa vốn khi mua |
|---:|---:|---:|---|---|---|---|---:|
| 100 | 45.000đ | 526.000đ | 1 · 50.000đ · **−534.000đ** | 3 · 150.000đ · **−461.000đ** | 5 · 250.000đ · **−388.000đ** | 8 · 400.000đ · **−277.000đ** | 15.6% |
| 300 | 135.000đ | 526.000đ | 3 · 150.000đ · **−551.000đ** | 9 · 450.000đ · **−331.000đ** | 15 · 750.000đ · **−110.000đ** | 24 · 1.200.000đ · **220.000đ** | 6.0% |
| 500 | 225.000đ | 526.000đ | 5 · 250.000đ · **−568.000đ** | 15 · 750.000đ · **−200.000đ** | 25 · 1.250.000đ · **166.000đ** | 40 · 2.000.000đ · **717.000đ** | 4.1% |
| 1.000 | 450.000đ | 526.000đ | 10 · 500.000đ · **−609.000đ** | 30 · 1.500.000đ · **125.000đ** | 50 · 2.500.000đ · **859.000đ** | 80 · 4.000.000đ · **1.960.000đ** | 2.7% |
| 3.000 | 1.350.000đ | 1.201.000đ | 30 · 1.500.000đ · **−1.450.000đ** | 90 · 4.500.000đ · **752.000đ** | 150 · 7.500.000đ · **2.954.000đ** | 240 · 12.000.000đ · **6.257.000đ** | 2.3% |
| 5.000 | 2.250.000đ | 1.201.000đ | 50 · 2.500.000đ · **−1.616.000đ** | 150 · 7.500.000đ · **2.054.000đ** | 250 · 12.500.000đ · **5.724.000đ** | 400 · 20.000.000đ · **11.229.000đ** | 1.9% |

## Đọc bảng

- **Với chi phí hiện tại, phải có khoảng 1 người mua trên 16 người thử (6.1%) mới bù riêng lượt thử**, cộng thêm Vercel thì cần 7–10%. Chuẩn tham khảo cho app tiêu dùng ở Đông Nam Á thấp hơn nhiều (RevenueCat: 0,7% từ tải về đến trả tiền), nên **tháng đầu gần như chắc chắn lỗ**, mức lỗ vài trăm nghìn đến vài triệu tùy số người thử.
- **Sau khi tối ưu** (chi phí 150đ/lượt, 3 lượt thử): mỗi người thử chỉ tốn 450đ, lãi mỗi người mua lên 37.000đ. Hòa vốn lượt thử còn 1.2%; đông người thì tổng hòa vốn ở khoảng 2–3%.
- **Giá không phải đòn bẩy chính.** Cái quyết định lãi/lỗ là chi phí lượt thử (số lượt thử × chi phí mỗi lượt) và tỷ lệ người mua lại. Tăng giá thêm làm giảm người mua nhiều hơn phần lãi thêm.
- Đợt beta có trần tổng 20 USD (~540.000đ) cho lượt thử, nên khoản lỗ lượt thử bị chặn ở mức đó cho tới khi chủ dự án nâng trần.

## Khuyến nghị kèm theo

1. Trước khi đăng: giữ 5 lượt thử để có ấn tượng tốt, nhưng **giữ trần tổng 20–30 USD** để khoản lỗ có giới hạn.
2. Ưu tiên kỹ thuật sau khi đăng: **tăng tỷ lệ trúng đệm** (giảm chi phí mỗi lượt gần một nửa).
3. Sau 2 tuần: nếu tỷ lệ mua dưới 3% thì giảm lượt thử còn 3; tính tỷ lệ mua lại sau 30 ngày.
4. Chỉ lên Vercel Pro khi bắt đầu thu tiền thật.

Cách tính: lãi = người mua × (doanh thu × 98% − lượt đã mua × chi phí lượt) − người thử × lượt thử × chi phí lượt − chi phí cố định.
