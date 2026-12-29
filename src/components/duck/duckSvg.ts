/* Vịt con, linh vật của Nhịp (mockup reports/ben-ho-chieu/ngay/vit-con-v4-22-12.html, chốt 22/12).
 * Nhìn ngang, lông kem, nhuộm ánh sáng theo cảnh; 3 trạng thái idle / think / done do lớp trên thẻ svg quyết định.
 * Chuỗi SVG tĩnh do mã tự dựng, không chứa dữ liệu người dùng. */
import type { Canh } from '../../lib/canh';
export type { Canh };
export type DuckState = 'idle' | 'think' | 'done';
interface Tone { L: string; Lo: number; sleepy?: number }
interface Acc { head?: string; water?: string; back?: string; noTuft?: number }

/** Đường bao trơn của thân và đầu. Trước đây viền gợn nhỏ giả lông tơ, phóng to thì trông như răng cưa. */
function vienTron(cx: number, cy: number, rx: number, ry: number, n: number, tran = (_x: number, y: number) => y): string {
  // điểm kẹp của mỗi đoạn cong nằm ngoài hình bầu dục một chút thì các đoạn nối nhau mới trơn
  const ngoai = 1 / Math.cos(Math.PI / n);
  const diem = (g: number, k: number) => {
    const x = cx + rx * k * Math.cos(g);
    return `${x.toFixed(2)} ${tran(x, cy + ry * k * Math.sin(g)).toFixed(2)}`;
  };
  let d = `M${diem(0, 1)}`;
  for (let i = 1; i <= n; i++) {
    const g = (i / n) * Math.PI * 2;
    d += `Q${diem(g - Math.PI / n, ngoai)} ${diem(g, 1)}`;
  }
  return `${d}z`;
}
/* Thân dừng ở mép nước và các mảng sáng tô bằng dải màu theo đúng hình thân: không dùng clip-path,
 * vì cắt hình lồng nhau làm lần vẽ đầu khựng khoảng 0,1 giây và mỗi lần vịt nhún lại phải cắt lại. */
const mepNuoc = (x: number, y: number) => Math.min(y, 43.5 + 4.7 * Math.sqrt(Math.max(0, 1 - ((x - 28) / 14.9) ** 2)));
const THAN = vienTron(28, 40, 15.65, 11.65, 40, mepNuoc);
const DAU = vienTron(39, 26.5, 10.65, 10.65, 24);

const DEFS = '<defs><radialGradient id="nd-fl" cx="40%" cy="28%" r="78%"><stop offset="0" stop-color="#fff7da"/><stop offset=".55" stop-color="#f8dc92"/><stop offset="1" stop-color="#e7b765"/></radialGradient><linearGradient id="nd-reflG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8dc92" stop-opacity=".55"/><stop offset="1" stop-color="#f8dc92" stop-opacity="0"/></linearGradient><radialGradient id="nd-lamp" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff3c4"/><stop offset=".35" stop-color="#ffd98a" stop-opacity=".85"/><stop offset="1" stop-color="#ffb35c" stop-opacity="0"/></radialGradient><radialGradient id="nd-than" gradientUnits="userSpaceOnUse" cx=".4" cy=".28" r=".78" gradientTransform="matrix(32 0 0 24 12 28)"><stop offset="0" stop-color="#fff7da"/><stop offset=".55" stop-color="#f8dc92"/><stop offset="1" stop-color="#e7b765"/></radialGradient><linearGradient id="nd-chim" gradientUnits="userSpaceOnUse" x1="0" y1="41.5" x2="0" y2="48.5"><stop offset="0" stop-color="#7d95b8" stop-opacity="0"/><stop offset="1" stop-color="#4f6c96" stop-opacity=".62"/></linearGradient></defs>';

const SC: Record<Canh, Tone> = {
 dawn:{L:'#ffc3d4',Lo:.35,sleepy:1},
 day:{L:'#fffbe6',Lo:.4},
 // chiều và đêm giữ màu lông ban ngày: nhuộm cam, xanh thì lưng và đầu bị vệt
 sunset:{L:'#fffbe6',Lo:.4},
 night:{L:'#fffbe6',Lo:.4},
 rain:{L:'#cfdbe8',Lo:.3},
 snow:{L:'#fffbe6',Lo:.4}};
const RIP = (c: string) =>`<path class="rp r1" d="M12 47.6q19 2.6 38 0" stroke="${c}" stroke-width=".7" fill="none"/><path class="rp r2" d="M8 50q23 3.4 46 0" stroke="${c}" stroke-width=".6" fill="none"/><path class="rp r3" d="M15 52.6q16 2 32 0" stroke="${c}" stroke-width=".5" fill="none"/>`;
function body(k: Canh, o: Tone): string {
  const acc = ({
    dawn:{head:'<path d="M31.6 18.2c1.6-3.6 6-3.6 6.4-.6c-1.4 2.8-4.8 3.2-6.4.6z" fill="#ffb4c8"/><path d="M33.4 17.6l3.4-.5" stroke="#e58aa4" stroke-width=".6"/>'},
    day:{},
    sunset:{water:'<path class="tw" d="M9 50.5l.6-1.6.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6z" fill="#ffd9a8"/><path class="tw b" d="M52 49l.5-1.3.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3-1.3-.5z" fill="#ffd9a8"/>'},
    night:{noTuft:1,head:'<path d="M29.9 20.4C28.4 11.6 33.2 7.9 39.2 7.9C45.2 7.9 49.6 10.4 53 15.4Q50 13.6 47 14.2Q48 16.6 48.1 19.6Q39 23.4 29.9 20.4z" fill="#5a6bc8"/><path d="M35 9.6Q34.2 14.6 35.4 20M41.4 8.6Q41.6 14 42.6 19.6" stroke="#8090e0" stroke-width="1.3" fill="none" opacity=".6"/><path d="M29.7 20.2Q38.8 23 48.3 19" stroke="#eceffd" stroke-width="2.8" fill="none" stroke-linecap="round"/><circle class="glow" cx="53.4" cy="16.4" r="8" fill="url(#nd-lamp)"/><circle cx="53.4" cy="16.4" r="2.8" fill="#fff6d2"/>'},
    rain:{noTuft:1,back:'<path d="M20 38Q24 22 31 10" stroke="#4f8a5c" stroke-width="1.3" fill="none" stroke-linecap="round"/>',head:'<path d="M15 11.5q16-12 32 0q-3.6-1.8-6.6 0q-3.2-2.2-6.6-.2q-3.2-2.2-6.6 0q-3.2-1.8-6.4.4z" fill="#6aa877"/><path d="M31 1.8v9M24.6 4l5.6 6.4M37.4 4l-5.6 6.4" stroke="#4f8a5c" stroke-width=".7" stroke-linecap="round"/>',water:'<path class="drop" d="M8 20v3" stroke="#d6e6ff" stroke-width="1" stroke-linecap="round"/><path class="drop b" d="M55 26v3" stroke="#d6e6ff" stroke-width="1" stroke-linecap="round"/><path class="drop c" d="M50 10v3" stroke="#d6e6ff" stroke-width="1" stroke-linecap="round"/>'},
    snow:{noTuft:1,head:'<path d="M29.6 20.2C28 11.2 33 7.6 38.9 7.6C44.9 7.6 49.3 11.4 48.5 19.2Q39 22.8 29.6 20.2z" fill="#d4503a"/><path d="M33.6 9.8Q32.4 15 33.2 20M38.8 7.8Q38.6 14 38.9 20.6M44 9.4Q45.4 14.4 44.8 19.8" stroke="#b23c2a" stroke-width="1" fill="none"/><path d="M29.8 20.2Q38.8 23.4 48.4 19.2" stroke="#fff3e0" stroke-width="3.8" fill="none" stroke-linecap="round"/><circle cx="38.6" cy="6.6" r="3.3" fill="#fff8ec"/><path d="M36.4 7.6q2 1.6 4.4.2" stroke="#e2d3c0" stroke-width=".6" fill="none"/><path d="M34 36q-3 4.6-1.4 9" stroke="#b23c2a" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M31 33.8Q38 40 46.6 35.4" stroke="#d4503a" stroke-width="4.4" fill="none" stroke-linecap="round"/><path d="M34.6 34.8l-1.4 3.4M39 36.2l-.4 3.6M43.2 35.6l.8 3.4M31.2 41.4l3.4.6" stroke="#fff3e0" stroke-width="1" stroke-linecap="round"/>',water:'<circle class="drop" cx="8" cy="20" r="1" fill="#f4f8ff"/><circle class="drop b" cx="56" cy="28" r=".9" fill="#f4f8ff"/><circle class="drop c" cx="18" cy="12" r=".8" fill="#f4f8ff"/>'}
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
