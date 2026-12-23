/* Vịt con, linh vật của Nhịp (mockup reports/ben-ho-chieu/ngay/vit-con-v4-22-12.html, chốt 22/12).
 * Nhìn ngang, lông tơ kem, nhuộm ánh sáng theo cảnh; 3 trạng thái idle / think / done do lớp trên thẻ svg quyết định.
 * Chuỗi SVG tĩnh do mã tự dựng, không chứa dữ liệu người dùng. */
import type { Canh } from '../../lib/canh';
export type { Canh };
export type DuckState = 'idle' | 'think' | 'done';
interface Tone { L: string; Lo: number; sleepy?: number }
interface Acc { head?: string; water?: string; back?: string; noTuft?: number }

/** Mép lông tơ: đường bao hơi gợn, tính sẵn một lần. Không dùng bộ lọc nhiễu SVG vì rất nặng máy khi vịt chuyển động. */
function longTo(cx: number, cy: number, rx: number, ry: number, n: number, tran = (_x: number, y: number) => y): string {
  let d = '';
  for (let i = 0; i <= n; i++) {
    const g = (i / n) * Math.PI * 2;
    const nho = (r: number, k: number) => r + k * (0.5 + 0.5 * Math.sin(i * 12.9898 + cx));
    const xs = (t: number, k: number) => cx + nho(rx, k) * Math.cos(t);
    const x = (t: number, k: number) => xs(t, k).toFixed(2);
    const y = (t: number, k: number) => tran(xs(t, k), cy + nho(ry, k) * Math.sin(t)).toFixed(2);
    const giua = g - Math.PI / n;
    d += i ? `Q${x(giua, 0.62)} ${y(giua, 0.62)} ${x(g, -0.1)} ${y(g, -0.1)}` : `M${x(0, -0.1)} ${y(0, -0.1)}`;
  }
  return `${d}z`;
}
/* Thân dừng ở mép nước và các mảng sáng tô bằng dải màu theo đúng hình thân: không dùng clip-path,
 * vì cắt hình lồng nhau làm lần vẽ đầu khựng khoảng 0,1 giây và mỗi lần vịt nhún lại phải cắt lại. */
const mepNuoc = (x: number, y: number) => Math.min(y, 43.5 + 4.7 * Math.sqrt(Math.max(0, 1 - ((x - 28) / 14.9) ** 2)));
const THAN = longTo(28, 40, 15.5, 11.5, 52, mepNuoc);
const DAU = longTo(39, 26.5, 10.5, 10.5, 42);

const DEFS = '<defs><radialGradient id="nd-fl" cx="40%" cy="28%" r="78%"><stop offset="0" stop-color="#fff7da"/><stop offset=".55" stop-color="#f8dc92"/><stop offset="1" stop-color="#e7b765"/></radialGradient><linearGradient id="nd-reflG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8dc92" stop-opacity=".55"/><stop offset="1" stop-color="#f8dc92" stop-opacity="0"/></linearGradient><radialGradient id="nd-lamp" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff3c4"/><stop offset=".35" stop-color="#ffd98a" stop-opacity=".85"/><stop offset="1" stop-color="#ffb35c" stop-opacity="0"/></radialGradient><radialGradient id="nd-than" gradientUnits="userSpaceOnUse" cx=".4" cy=".28" r=".78" gradientTransform="matrix(32 0 0 24 12 28)"><stop offset="0" stop-color="#fff7da"/><stop offset=".55" stop-color="#f8dc92"/><stop offset="1" stop-color="#e7b765"/></radialGradient><linearGradient id="nd-chim" gradientUnits="userSpaceOnUse" x1="0" y1="41.5" x2="0" y2="48.5"><stop offset="0" stop-color="#7d95b8" stop-opacity="0"/><stop offset="1" stop-color="#4f6c96" stop-opacity=".62"/></linearGradient></defs>';

const SC: Record<Canh, Tone> = {
 dawn:{L:'#ffc3d4',Lo:.35,sleepy:1},
 day:{L:'#fffbe6',Lo:.4},
 // chiều và đêm giữ màu lông ban ngày: nhuộm cam, xanh thì lưng và đầu bị vệt
 sunset:{L:'#fffbe6',Lo:.4},
 night:{L:'#fffbe6',Lo:.4},
 rain:{L:'#cfdbe8',Lo:.3}};
const RIP = (c: string) =>`<path class="rp r1" d="M12 47.6q19 2.6 38 0" stroke="${c}" stroke-width=".7" fill="none"/><path class="rp r2" d="M8 50q23 3.4 46 0" stroke="${c}" stroke-width=".6" fill="none"/><path class="rp r3" d="M15 52.6q16 2 32 0" stroke="${c}" stroke-width=".5" fill="none"/>`;
function body(k: Canh, o: Tone): string {
  const acc = ({
    dawn:{head:'<path d="M31.6 18.2c1.6-3.6 6-3.6 6.4-.6c-1.4 2.8-4.8 3.2-6.4.6z" fill="#ffb4c8"/><path d="M33.4 17.6l3.4-.5" stroke="#e58aa4" stroke-width=".6"/>'},
    day:{},
    sunset:{water:'<path class="tw" d="M9 50.5l.6-1.6.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6z" fill="#ffd9a8"/><path class="tw b" d="M52 49l.5-1.3.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3-1.3-.5z" fill="#ffd9a8"/>'},
    night:{noTuft:1,head:'<g transform="rotate(-7 37 22) translate(-1.6 -3.2)"><path d="M29.4 23Q28.4 12.6 37.6 11q8.4-1.4 13.4 5.2q-3.8-1.4-6.6.2q1.4 2.6 1.2 5.6z" fill="#5a6bc8"/><path d="M34.6 12.6l1.6 9M41.4 11l1 10" stroke="#8090e0" stroke-width="1.4" opacity=".6"/><path d="M28.8 23q8.6 2.4 17.4-1.8" stroke="#eceffd" stroke-width="2.8" fill="none" stroke-linecap="round"/><circle class="glow" cx="52.4" cy="16.4" r="8" fill="url(#nd-lamp)"/><circle cx="52.4" cy="16.4" r="2.6" fill="#fff6d2"/><circle cx="52.4" cy="13.9" r="1" fill="#2a2440"/></g>'},
    rain:{noTuft:1,back:'<path d="M20 38Q24 22 31 10" stroke="#4f8a5c" stroke-width="1.3" fill="none" stroke-linecap="round"/>',head:'<path d="M15 11.5q16-12 32 0q-3.6-1.8-6.6 0q-3.2-2.2-6.6-.2q-3.2-2.2-6.6 0q-3.2-1.8-6.4.4z" fill="#6aa877"/><path d="M31 1.8v9M24.6 4l5.6 6.4M37.4 4l-5.6 6.4" stroke="#4f8a5c" stroke-width=".7" stroke-linecap="round"/>',water:'<path class="drop" d="M8 20v3" stroke="#d6e6ff" stroke-width="1" stroke-linecap="round"/><path class="drop b" d="M55 26v3" stroke="#d6e6ff" stroke-width="1" stroke-linecap="round"/><path class="drop c" d="M50 10v3" stroke="#d6e6ff" stroke-width="1" stroke-linecap="round"/>'}
  } as Record<Canh, Acc>)[k];
  const ripC = ({ sunset: '#ffc08a', night: '#c9d3ff' } as Partial<Record<Canh, string>>)[k] ?? '#ffffff';
  const sang = (id: string, m: string) => `<radialGradient id="${id}${k}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="matrix(${m})"><stop offset=".97" stop-color="${o.L}" stop-opacity="${o.Lo}"/><stop offset="1" stop-color="${o.L}" stop-opacity="0"/></radialGradient>`;
  return `<defs>${sang('nd-s1', '13 0 0 5.5 20 30.5')}${sang('nd-s2', '9 0 0 4.5 37 16.5')}</defs>${RIP(ripC)}
  <path class="refl" d="M14.4 46.6Q28 52 41.6 46.6Q41 55.4 28 56Q15 55.4 14.4 46.6z" fill="url(#nd-reflG)"/>
  ${acc.water||''}
  <g class="bub" fill="none" stroke="#fff" stroke-width=".5"><circle cx="13" cy="46" r=".9"/></g><g class="bub" fill="none" stroke="#fff" stroke-width=".5"><circle cx="16" cy="46.5" r=".6"/></g><g class="bub" fill="none" stroke="#fff" stroke-width=".5"><circle cx="11" cy="47" r=".5"/></g>
  <g class="duck">
    ${acc.back||''}
    <g>
      <path d="${THAN}" fill="url(#nd-than)"/><path d="${THAN}" fill="url(#nd-s1${k})"/><path d="${THAN}" fill="url(#nd-chim)"/>
      <path d="${DAU}" fill="url(#nd-fl)"/>
      <path d="${DAU}" fill="url(#nd-s2${k})"/>
      <path class="wing" d="M16.5 39.5q6-6.4 13.6-2q-3.4 6.4-13.6 2z" fill="#e9bf72" opacity=".85"/>
    </g>
    <path class="mep" d="M11.8 43.4A16.2 5.7 0 0 0 44.2 43.4" stroke="${ripC}" stroke-width=".8" stroke-linecap="round" fill="none" opacity=".62"/>
    <g class="hd">
      ${acc.noTuft?'':'<path d="M35.6 17.2q-.8-3.4 1.4-4.6q-.1 2 .9 3.2q.5-2.8 3.2-3.2q-1.4 1.8-1.1 4.2" fill="#f6d686"/>'}
            <g class="eyes"><ellipse cx="44" cy="24.6" rx="1.7" ry="2.1" fill="#2a2030"/><circle cx="44.6" cy="23.8" r=".65" fill="#fff"/></g>
      <path class="happy" d="M42.4 25q1.6-1.8 3.2 0" stroke="#2a2030" stroke-width=".95" fill="none" stroke-linecap="round"/>
      <path d="M47.4 26.2q5-1.6 7.8.6q-.4 2.4-4 2.7q-3 .2-3.8-1.8z" fill="#f2a35e"/><path d="M48 27.6q3.4.5 7-.3" stroke="#cf8148" stroke-width=".5" fill="none"/>
      <ellipse cx="44.2" cy="29.4" rx="2.2" ry="1.4" fill="#ff9c86" opacity=".42"/>
      ${acc.head||''}
    </g>
    <g class="dots" fill="#fff"${k==='night'?' transform="translate(-35 7)"':''}><circle cx="50" cy="12" r="1.3"/><circle cx="54.5" cy="10" r="1.6"/><circle cx="59.5" cy="7.4" r="1.9"/></g>
    <g class="spk" fill="#fff3c4"><path d="M53 15l.8-2.2.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8z"/><path d="M58 22l.5-1.4.5 1.4 1.4.5-1.4.5-.5 1.4-.5-1.4-1.4-.5z"/><path d="M47.5 9.5l.5-1.4.5 1.4 1.4.5-1.4.5-.5 1.4-.5-1.4-1.4-.5z"/></g>
    <circle class="spl" style="--dx:-4px" cx="18" cy="44" r=".9" fill="#e4f2ff"/><circle class="spl" style="--dx:4px" cx="40" cy="44" r=".8" fill="#e4f2ff"/><circle class="spl" style="--dx:-2px" cx="24" cy="45" r=".6" fill="#e4f2ff"/>
  </g>`;
}

export function duckSvgBody(k: Canh): string {
  return (DEFS + body(k, SC[k])).replace(/>\s+</g, '><').trim();
}

export function isSleepy(k: Canh): boolean {
  return Boolean(SC[k].sleepy);
}
