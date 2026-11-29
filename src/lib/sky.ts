/** Bầu trời và đồi đổi màu theo giờ trong ngày. Giờ tính bằng phút từ 0h. */

type RGB = [number, number, number];
const hex = (h: string): RGB => {
  const s = h.replace('#', '');
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
};
const toHex = (a: RGB) =>
  '#' + a.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const mixA = (a: RGB, b: RGB, f: number): RGB => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
export const mix = (a: string, b: string, f: number) => toHex(mixA(hex(a), hex(b), f));

type Key = [number, string, string, string];
const KEYS: Key[] = [
  [0, '#050B1A', '#0B1A33', '#16294A'],
  [300, '#0E1A3A', '#2A2E5A', '#5B4A72'],
  [360, '#3B5BA0', '#E59A8C', '#FFC98F'],
  [450, '#4F95DC', '#A3CDEE', '#F6E3C2'],
  [720, '#2F84DD', '#7DBDF0', '#D6EDF9'],
  [960, '#4E8DD6', '#A2C4E6', '#F4D9B6'],
  [1065, '#33478A', '#D8706A', '#FFB46B'],
  [1150, '#162250', '#4A3B72', '#A35E70'],
  [1260, '#070F24', '#111E3D', '#22325C'],
  [1440, '#050B1A', '#0B1A33', '#16294A'],
];

export function skyAt(t: number): [string, string, string] {
  const m = ((t % 1440) + 1440) % 1440;
  for (let i = 0; i < KEYS.length - 1; i++) {
    const a = KEYS[i];
    const b = KEYS[i + 1];
    if (m >= a[0] && m <= b[0]) {
      let f = (m - a[0]) / (b[0] - a[0]);
      f = f * f * (3 - 2 * f);
      return [mix(a[1], b[1], f), mix(a[2], b[2], f), mix(a[3], b[3], f)];
    }
  }
  return [KEYS[0][1], KEYS[0][2], KEYS[0][3]];
}

export function dayAt(t: number): number {
  if (t < 330 || t > 1170) return 0;
  if (t < 450) return (t - 330) / 120;
  if (t > 1050) return (1170 - t) / 120;
  return 1;
}

export function warmAt(t: number): number {
  return Math.max(Math.exp(-(((t - 400) / 60) ** 2)), Math.exp(-(((t - 1090) / 60) ** 2)));
}

const HD = ['#A7CFA0', '#86BC7E', '#5F9F5C', '#3F7E45'];
const HN = ['#1D2D47', '#16263B', '#0F1C2D', '#0A1520'];
const HW = ['#E9A890', '#B98F7E', '#6E8A5E', '#456F42'];
const AER = [0.42, 0.24, 0.08, 0];

export interface SkyScene {
  vars: Record<string, string>;
  hills: string[];
  day: number;
  warm: number;
  isMoon: boolean;
  /** vị trí mặt trời hoặc trăng theo tỉ lệ 0..1 trên cung bầu trời */
  arc: number;
}

export function computeSky(t: number): SkyScene {
  const sk = skyAt(t);
  const day = dayAt(t);
  const warm = warmAt(t);
  const pg = hex(mix('#0B1427', sk[1], 0.2)).map(Math.round);
  const deep = hex(mix(sk[0], '#060B18', 0.7)).map(Math.round);
  const surf = hex(mix('#0B1427', sk[1], 0.12)).map(Math.round);
  const s2 = hex(sk[2]).map(Math.round);
  const s1 = hex(sk[1]).map(Math.round);
  // Nền thanh điều hướng tự động đậm hơn vào ban ngày sáng để đảm bảo độ tương phản WCAG AA (>= 4.5:1)
  const railAlpha1 = (0.52 + day * 0.22).toFixed(2);
  const railAlpha2 = (0.36 + day * 0.24).toFixed(2);
  const vars: Record<string, string> = {
    '--s0': sk[0],
    '--s1': sk[1],
    '--s2': sk[2],
    '--pg1': `rgba(${pg.join(',')},.5)`,
    '--pg2': `rgba(${pg.join(',')},.72)`,
    '--deep': `rgb(${deep.join(',')})`,
    '--surf': `rgb(${surf.join(',')})`,
    '--hz': `rgba(${s2.join(',')},.22)`,
    '--hz2': `rgba(${s1.join(',')},.16)`,
    '--rail1': `rgba(12,22,42,${railAlpha1})`,
    '--rail2': `rgba(10,18,36,${railAlpha2})`,
  };
  const hills = HN.map((n, i) => {
    let c = mixA(hex(n), hex(HD[i]), day);
    c = mixA(c, hex(HW[i]), warm * 0.4);
    c = mixA(c, hex(sk[2]), AER[i] * (0.4 + 0.6 * day));
    return toHex(c);
  });
  const isMoon = day < 0.35;
  const arc = Math.max(0, Math.min(1, isMoon ? ((t < 720 ? t + 1440 : t) - 1170) / (1770 - 1170) : (t - 330) / (1170 - 330)));
  return { vars, hills, day, warm, isMoon, arc };
}
