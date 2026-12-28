/** Lúc mở app: màn chờ phủ trang tới khi hồ vẽ xong và máy đã rảnh tay, để người dùng không thấy trang đứng hình rồi thuyền mới bật ra. */
const CHO_TOI_DA = 3000;
/** Máy coi là rảnh khi có bấy nhiêu khung hình liền nhau không trễ. */
const KHUNG_DEU = 4;
const TRE_MS = 34;
const CHO_DEU_TOI_DA = 700;
let san = false;
const doi = new Set<() => void>();

/** Hồ đã vẽ xong, hoặc biết chắc là không vẽ (máy không hỗ trợ, trang có nền riêng). */
export function hoSan(): void {
  san = true;
  for (const f of [...doi]) f();
}

/** Gọi `mo` khi các khung hình đã chạy đều, hoặc sau `CHO_DEU_TOI_DA`. */
export function khiDeu(mo: () => void): void {
  const dau = performance.now();
  let truoc = dau;
  let deu = -1; // khung đầu chỉ để lấy mốc
  const buoc = () => {
    const nay = performance.now();
    deu = deu < 0 || nay - truoc <= TRE_MS ? deu + 1 : 0;
    truoc = nay;
    if (deu >= KHUNG_DEU || nay - dau > CHO_DEU_TOI_DA) mo();
    else requestAnimationFrame(buoc);
  };
  requestAnimationFrame(buoc);
}

/** Hồ đã vẽ xong chưa. */
export const daHoSan = (): boolean => san;

/** Gọi `mo` một lần khi hồ sẵn sàng, quá lâu thì mở luôn. Trang không có hồ thì mở ngay khi máy rảnh tay. */
export function khiHoSan(mo: () => void, toiDa = CHO_TOI_DA): () => void {
  let xong = false;
  const f = () => {
    if (xong) return;
    xong = true;
    doi.delete(f);
    clearTimeout(hen);
    khiDeu(mo);
  };
  const hen = setTimeout(f, toiDa);
  doi.add(f);
  requestAnimationFrame(() => {
    if (san || !document.querySelector('.ho .ho-gl')) f();
  });
  return f; // gọi để khỏi đợi nữa
}
