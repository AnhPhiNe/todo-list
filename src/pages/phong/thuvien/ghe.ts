/** Mình luôn ngồi bàn đầu bên phải, gần cửa sổ của mình nhất. */
export const GHE_TOI = 1;
const GHE = [0, 3, 2, 5, 4, 7, 6];

/** Xếp ghế: ai đang ngồi đâu thì giữ nguyên, người mới vào ghế trống gần nhất, đủ tám người thì thôi. */
export function giuGhe(cu: ReadonlyMap<string, number>, ds: readonly { id: string; me?: boolean }[]): Map<string, number> {
  const ra = new Map<string, number>();
  for (const m of ds) {
    const g = m.me ? GHE_TOI : cu.get(m.id);
    if (g !== undefined && (m.me || g !== GHE_TOI)) ra.set(m.id, g);
  }
  const trong = GHE.filter((g) => ![...ra.values()].includes(g));
  for (const m of ds) if (!ra.has(m.id) && trong.length) ra.set(m.id, trong.shift()!);
  return ra;
}
