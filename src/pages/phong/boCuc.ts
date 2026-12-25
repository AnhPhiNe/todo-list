import { giuaGhe } from './canhGL';

/** Cảnh gốc 1600x1000: tám ghế một hàng. Màn dọc thì chia hai hàng bàn, hàng dưới gần mình hơn. */
export const GHE_NGANG = [3, 4, 2, 5, 1, 6, 0, 7];
const GHE_DOC = [[1, 3], [1, 4], [0, 3], [0, 4], [1, 2], [0, 5], [1, 5], [0, 2]] as const;

export interface BoCuc {
  W: number;
  H: number;
  doc: boolean;
  s: number;
  x: number;
  y: number;
  /** hàng bàn thứ hai thấp hơn ngần này, theo cảnh gốc */
  cach: number;
}

/** Đặt căn phòng lên màn `W` x `H`, chừa chỗ cho cụm nút ở đáy. */
export function boCuc(W: number, H: number): BoCuc {
  const gon = W <= 900 && W / H < 1.05;
  const chan = gon ? (H < 640 ? 196 : 262) : 178;
  if (W / H >= 1.25) {
    const s = Math.max(W / 1600, H / 1000);
    return { W, H, doc: false, s, x: Math.max(W - 1600 * s, Math.min(0, W / 2 - 847 * s)), y: Math.min(0, Math.max(H - 1000 * s, H - chan - 775 * s)), cach: 0 };
  }
  const s = Math.max(W / 1600, Math.min(W / 693, (H - 90) / 1000));
  // dưới 290 thì mũ người hàng dưới đè lên tên người hàng trên
  const cach = Math.min(330, Math.max(290, (H - chan) / s - 770));
  return { W, H, doc: true, s, x: Math.max(W - 1600 * s, Math.min(0, W / 2 - 823 * s)), y: Math.min(0, H - chan - (762 + cach) * s), cach };
}

/** Chỗ của người thứ `i` (mình là 0). */
export const choNgoi = (b: BoCuc, i: number): { h: 0 | 1; g: number } => (b.doc ? { h: GHE_DOC[i]![0], g: GHE_DOC[i]![1] } : { h: 0, g: GHE_NGANG[i]! });

/** Điểm trên đầu người thứ `i`, px. */
export function dauNguoi(b: BoCuc, i: number): readonly [number, number] {
  const { h, g } = choNgoi(b, i);
  return [b.x + giuaGhe(g) * b.s, b.y + (h * b.cach + 535) * b.s];
}
