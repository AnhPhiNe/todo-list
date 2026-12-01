/**
 * Sao cố định [x theo % bề rộng, y theo px từ mép trên dải, bán kính px, độ mờ]. Không ngẫu nhiên để ảnh chụp và lần vẽ lại luôn giống nhau.
 * Chỉ đặt ở nửa phải (x >= 46%) để không bao giờ nằm sau chữ tiêu đề trang; thưa và mờ.
 */
const STARS: Array<[number, number, number, number]> = [
  [48, 8, 1, 0.4], [53, 44, 1, 0.3], [57, 20, 1.2, 0.45], [63, 62, 1, 0.3], [68, 6, 1, 0.4],
  [73, 34, 1.2, 0.35], [79, 10, 1, 0.45], [84, 52, 1, 0.3], [88, 28, 1.2, 0.4], [95, 9, 1, 0.4], [97, 46, 1, 0.3],
];
/** Điện thoại: thanh trên cùng sát mép nên chỉ giữ sao ở dải rất mỏng phía trên chữ và nút. */
const MOBILE_MAX_Y = 11;

/**
 * Ánh trăng nhạt và vài đốm sao tĩnh ở dải trời đầu trang phụ, chỉ thấy khi trời đã khuya (độ đậm theo `night` 0..1).
 * Trăng ở góc phải trên, sát mép: phía trên hàng tiêu đề nên không đè chữ. Không có chuyển động nào nên không cần nhánh riêng cho reduced-motion.
 */
export function NightDecor({ night, variant = 'desktop' }: { night: number; variant?: 'desktop' | 'mobile' }) {
  if (night < 0.02) return null;
  const stars = variant === 'mobile' ? STARS.filter((s) => s[1] <= MOBILE_MAX_Y) : STARS;
  return (
    <div className={`night-decor night-decor--${variant}`} aria-hidden="true" style={{ opacity: night }}>
      <span className="nd-moon" />
      {stars.map(([x, y, r, o], i) => (
        <i key={i} className="nd-star" style={{ left: `${x}%`, top: y, width: r * 2, height: r * 2, opacity: o }} />
      ))}
    </div>
  );
}
