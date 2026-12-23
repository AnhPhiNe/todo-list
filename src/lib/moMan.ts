/** Lúc mở app: màn chờ phủ trang tới khi hồ vẽ xong khung đầu, để người dùng không thấy trang đứng hình rồi thuyền mới bật ra. */
const CHO_TOI_DA = 1600;
let san = false;
const doi = new Set<() => void>();

/** Hồ đã vẽ xong, hoặc biết chắc là không vẽ (máy không hỗ trợ, trang có nền riêng). */
export function hoSan(): void {
  san = true;
  for (const f of [...doi]) f();
}

/** Gọi `mo` một lần khi hồ sẵn sàng, quá lâu thì mở luôn. Trang không có hồ thì mở ngay ở khung hình kế. */
export function khiHoSan(mo: () => void): void {
  let xong = false;
  const f = () => {
    if (xong) return;
    xong = true;
    doi.delete(f);
    clearTimeout(hen);
    // thêm hai khung hình cho khung đầu của hồ lên màn hình
    requestAnimationFrame(() => requestAnimationFrame(mo));
  };
  const hen = setTimeout(f, CHO_TOI_DA);
  doi.add(f);
  requestAnimationFrame(() => {
    if (san || !document.querySelector('.ho .ho-gl')) f();
  });
}
