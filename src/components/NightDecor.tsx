/** Vị trí sao cố định (% theo bề rộng, % theo chiều cao dải), không ngẫu nhiên để ảnh chụp và lần vẽ lại luôn giống nhau. */
const STARS: Array<[number, number, number, number]> = [
  [4, 22, 1.4, 0.7], [9, 58, 1, 0.5], [13, 12, 1.2, 0.8], [19, 40, 1, 0.45], [24, 70, 1.4, 0.6], [29, 18, 1, 0.6],
  [34, 52, 1.2, 0.5], [41, 10, 1.4, 0.85], [47, 34, 1, 0.5], [52, 64, 1.2, 0.55], [66, 14, 1, 0.65], [71, 46, 1.4, 0.7],
  [76, 26, 1, 0.5], [81, 8, 1.2, 0.75], [85, 56, 1, 0.5], [90, 30, 1.4, 0.8], [94, 12, 1, 0.55], [97, 48, 1.2, 0.6],
  [37, 28, 1, 0.4], [61, 38, 1, 0.45],
];

/**
 * Ánh trăng nhạt và vài đốm sao tĩnh ở dải trời đầu trang phụ, chỉ thấy khi trời đã khuya (độ đậm theo `night` 0..1).
 * Không có chuyển động nào nên không cần nhánh riêng cho reduced-motion; nằm sau nội dung nên không cản thao tác.
 */
export function NightDecor({ night }: { night: number }) {
  if (night < 0.02) return null;
  return (
    <div className="night-decor" aria-hidden="true" style={{ opacity: night }}>
      <span className="nd-moon" />
      {STARS.map(([x, y, r, o], i) => (
        <i key={i} className="nd-star" style={{ left: `${x}%`, top: `${y}%`, width: r * 2, height: r * 2, opacity: o }} />
      ))}
    </div>
  );
}
