/* Vịt con, linh vật của Nhịp (mockup reports/ben-ho-chieu/ngay/vit-con-v4-22-12.html, chốt 22/12).
 * Nhìn ngang, lông tơ kem, nhuộm ánh sáng theo cảnh; 3 trạng thái idle / think / done do lớp trên thẻ svg quyết định.
 * Chuỗi SVG tĩnh do mã tự dựng, không chứa dữ liệu người dùng. */
import type { Canh } from '../../lib/canh';
export type { Canh };
export type DuckState = 'idle' | 'think' | 'done';
interface Tone { L: string; Lo: number; D: string; Do: number; sleepy?: number }
interface Acc { head?: string; water?: string; back?: string; noTuft?: number }

const DEFS = '<defs><radialGradient id="nd-fl" cx="40%" cy="28%" r="78%"><stop offset="0" stop-color="#fff7da"/><stop offset=".55" stop-color="#f8dc92"/><stop offset="1" stop-color="#e7b765"/></radialGradient><linearGradient id="nd-reflG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8dc92" stop-opacity=".55"/><stop offset="1" stop-color="#f8dc92" stop-opacity="0"/></linearGradient><radialGradient id="nd-lamp" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff3c4"/><stop offset=".35" stop-color="#ffd98a" stop-opacity=".85"/><stop offset="1" stop-color="#ffb35c" stop-opacity="0"/></radialGradient><filter id="nd-fluff" x="-15%" y="-15%" width="130%" height="130%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.1" xChannelSelector="R" yChannelSelector="G"/></filter><filter id="nd-soft" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="1.1"/></filter><clipPath id="nd-above"><rect x="0" y="0" width="64" height="47"/></clipPath><clipPath id="nd-shape"><ellipse cx="28" cy="40" rx="15.5" ry="11.5"/><circle cx="39" cy="26.5" r="10.5"/></clipPath></defs>';

const SC: Record<Canh, Tone> = {
 dawn:{L:'#ffc3d4',Lo:.35,D:'#b07aa0',Do:.18,sleepy:1},
 day:{L:'#fffbe6',Lo:.4,D:'#c89a52',Do:.12},
 // chiều và đêm giữ màu lông ban ngày: nhuộm cam, xanh thì lưng và đầu bị vệt
 sunset:{L:'#fffbe6',Lo:.4,D:'#c89a52',Do:.12},
 night:{L:'#fffbe6',Lo:.4,D:'#c89a52',Do:.12},
 rain:{L:'#cfdbe8',Lo:.3,D:'#3c4e62',Do:.3}};
const RIP = (c: string) =>`<path class="rp r1" d="M12 47.6q19 2.6 38 0" stroke="${c}" stroke-width=".7" fill="none"/><path class="rp r2" d="M8 50q23 3.4 46 0" stroke="${c}" stroke-width=".6" fill="none"/><path class="rp r3" d="M15 52.6q16 2 32 0" stroke="${c}" stroke-width=".5" fill="none"/>`;
function body(k: Canh, o: Tone): string {
  const acc = ({
    dawn:{head:'<path d="M31.6 18.2c1.6-3.6 6-3.6 6.4-.6c-1.4 2.8-4.8 3.2-6.4.6z" fill="#ffb4c8"/><path d="M33.4 17.6l3.4-.5" stroke="#e58aa4" stroke-width=".6"/>'},
    day:{},
    sunset:{water:'<path class="tw" d="M9 50.5l.6-1.6.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6z" fill="#ffd9a8"/><path class="tw b" d="M52 49l.5-1.3.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3-1.3-.5z" fill="#ffd9a8"/>'},
    night:{noTuft:1,head:'<path d="M29.4 23Q28.4 12.6 37.6 11q8.4-1.4 13.4 5.2q-3.8-1.4-6.6.2q1.4 2.6 1.2 5.6z" fill="#5a6bc8"/><path d="M34.6 12.6l1.6 9M41.4 11l1 10" stroke="#8090e0" stroke-width="1.4" opacity=".6"/><path d="M28.8 23q8.6 2.4 17.4-1.8" stroke="#eceffd" stroke-width="2.8" fill="none" stroke-linecap="round"/><circle class="glow" cx="52.4" cy="16.4" r="8" fill="url(#nd-lamp)"/><circle cx="52.4" cy="16.4" r="2.6" fill="#fff6d2"/><circle cx="52.4" cy="13.9" r="1" fill="#2a2440"/>'},
    rain:{noTuft:1,back:'<path d="M20 38Q24 22 31 10" stroke="#4f8a5c" stroke-width="1.3" fill="none" stroke-linecap="round"/>',head:'<path d="M15 11.5q16-12 32 0q-3.6-1.8-6.6 0q-3.2-2.2-6.6-.2q-3.2-2.2-6.6 0q-3.2-1.8-6.4.4z" fill="#6aa877"/><path d="M31 1.8v9M24.6 4l5.6 6.4M37.4 4l-5.6 6.4" stroke="#4f8a5c" stroke-width=".7" stroke-linecap="round"/>',water:'<path class="drop" d="M8 20v3" stroke="#d6e6ff" stroke-width="1" stroke-linecap="round"/><path class="drop b" d="M55 26v3" stroke="#d6e6ff" stroke-width="1" stroke-linecap="round"/><path class="drop c" d="M50 10v3" stroke="#d6e6ff" stroke-width="1" stroke-linecap="round"/>'}
  } as Record<Canh, Acc>)[k];
  const ripC = ({ sunset: '#ffc08a', night: '#c9d3ff' } as Partial<Record<Canh, string>>)[k] ?? '#ffffff';
  return `${RIP(ripC)}
  <ellipse class="refl" cx="30" cy="50.2" rx="14" ry="3.2" fill="url(#nd-reflG)" filter="url(#nd-soft)"/>
  ${acc.water||''}
  <g class="bub" fill="none" stroke="#fff" stroke-width=".5"><circle cx="13" cy="46" r=".9"/></g><g class="bub" fill="none" stroke="#fff" stroke-width=".5"><circle cx="16" cy="46.5" r=".6"/></g><g class="bub" fill="none" stroke="#fff" stroke-width=".5"><circle cx="11" cy="47" r=".5"/></g>
  <g class="duck">
    ${acc.back||''}
    <g clip-path="url(#nd-above)">
      <g filter="url(#nd-fluff)"><ellipse cx="28" cy="40" rx="15.5" ry="11.5" fill="url(#nd-fl)"/><circle cx="39" cy="26.5" r="10.5" fill="url(#nd-fl)"/></g>
      <g clip-path="url(#nd-shape)">
        <ellipse cx="20" cy="30.5" rx="13" ry="5.5" fill="${o.L}" opacity="${o.Lo}"/><ellipse cx="37" cy="16.5" rx="9" ry="4.5" fill="${o.L}" opacity="${o.Lo}"/>
        <ellipse cx="30" cy="50" rx="22" ry="9" fill="${o.D}" opacity="${o.Do}"/>
      </g>
      <path class="wing" d="M16.5 39.5q6-6.4 13.6-2q-3.4 6.4-13.6 2z" fill="#e9bf72" opacity=".85"/>
    </g>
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
