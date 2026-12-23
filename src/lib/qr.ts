/** Mã QR phiên bản 4, mức sửa lỗi L, kiểu byte: đủ cho đường dẫn tới 78 ký tự. Trả về lưới 33×33, true là ô đậm. */
export const QR_CO = 33;
const DU_LIEU = 80;
const SUA_LOI = 20;

export function maQr(chu: string): boolean[][] | null {
  const b = new TextEncoder().encode(chu);
  if (b.length > DU_LIEU - 2) return null;

  /* dữ liệu: kiểu byte (0100), độ dài 8 bit, nội dung, kết thúc 0000, rồi chèn 236 và 17 cho đủ */
  const d = [0x40 | (b.length >> 4)];
  let du = b.length & 15;
  for (const x of b) {
    d.push((du << 4) | (x >> 4));
    du = x & 15;
  }
  d.push(du << 4);
  for (let i = 0; d.length < DU_LIEU; i++) d.push(i % 2 ? 17 : 236);

  /* Reed-Solomon trên GF(256) */
  const mu: number[] = [];
  const lg: number[] = [];
  for (let i = 0, x = 1; i < 255; i++) {
    mu[i] = x;
    lg[x] = i;
    x = x & 128 ? (x << 1) ^ 285 : x << 1;
  }
  const nhan = (x: number, y: number) => (x && y ? mu[(lg[x] + lg[y]) % 255] : 0);
  let sinh = [1];
  for (let i = 0; i < SUA_LOI; i++) {
    const moi = [...sinh, 0];
    sinh.forEach((v, j) => (moi[j + 1] ^= nhan(v, mu[i])));
    sinh = moi;
  }
  const r = [...d, ...Array<number>(SUA_LOI).fill(0)];
  for (let i = 0; i < DU_LIEU; i++) {
    const h = r[i];
    if (h) sinh.forEach((v, j) => (r[i + j] ^= nhan(v, h)));
  }
  const ma = [...d, ...r.slice(DU_LIEU)];

  /* khung cố định */
  const N = QR_CO;
  const o: (boolean | undefined)[][] = Array.from({ length: N }, () => Array<boolean | undefined>(N).fill(undefined));
  const goc = (y0: number, x0: number) => {
    for (let y = -1; y <= 7; y++)
      for (let x = -1; x <= 7; x++) {
        if (y0 + y < 0 || x0 + x < 0 || y0 + y >= N || x0 + x >= N) continue;
        const k = Math.max(Math.abs(y - 3), Math.abs(x - 3));
        o[y0 + y][x0 + x] = k !== 2 && k !== 4;
      }
  };
  goc(0, 0);
  goc(0, N - 7);
  goc(N - 7, 0);
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) o[26 + y][26 + x] = Math.max(Math.abs(y), Math.abs(x)) !== 1;
  for (let i = 8; i < N - 8; i++) o[6][i] = o[i][6] = i % 2 === 0;
  o[N - 8][8] = true;

  /* định dạng: mức L, mặt nạ 0 */
  const dang = 0b111011111000100;
  for (let i = 0; i < 15; i++) {
    const v = ((dang >> (14 - i)) & 1) === 1;
    if (i < 6) o[8][i] = v;
    else if (i < 8) o[8][i + 1] = v;
    else if (i === 8) o[7][8] = v;
    else o[14 - i][8] = v;
    if (i < 7) o[N - 1 - i][8] = v;
    else o[8][N - 15 + i] = v;
  }

  /* rải dữ liệu theo đường zigzag từ góc dưới phải, kèm mặt nạ 0 */
  let k = 0;
  for (let c = N - 1, len = true; c > 0; c -= 2, len = !len) {
    if (c === 6) c--;
    for (let i = 0; i < N; i++) {
      const y = len ? N - 1 - i : i;
      for (const x of [c, c - 1]) {
        if (o[y][x] !== undefined) continue;
        const bit = k < ma.length * 8 ? (ma[k >> 3] >> (7 - (k & 7))) & 1 : 0;
        k++;
        o[y][x] = (bit === 1) !== ((x + y) % 2 === 0);
      }
    }
  }
  return o as boolean[][];
}

/** Lưới QR thành một đường SVG, mỗi ô một đơn vị. */
export const duongQr = (o: boolean[][]): string => o.map((h, y) => h.map((v, x) => (v ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('');
