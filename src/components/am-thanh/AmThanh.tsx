import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { useLocation } from 'react-router-dom';
import { create } from 'zustand';
import { DS_TRANG } from '../../lib/nhac/danhSach';
import { baiSau, baiTruoc, chonBai, datVol, doiLap, doiTron, dungNhac, phatNhac, tuaNhac, useNhac } from '../../lib/nhac';
import { useCanh } from '../../lib/useCanh';
import { MOBILE_Q, useMedia } from '../../lib/useMedia';
import { Sheet } from '../../ui/Sheet';
import { Duck } from '../duck/Duck';
import { Icon } from '../Icon';
import './am-thanh.css';

/** Hộp Âm thanh mở từ nhiều nơi (nút loa, menu tài khoản, thanh bên) nhưng chỉ có một hộp, đặt ở App. */
export const useHopAmThanh = create<{ mo: boolean }>(() => ({ mo: false }));
export const moAmThanh = (): void => useHopAmThanh.setState({ mo: true });
const dong = () => useHopAmThanh.setState({ mo: false });

/** Nhạc có đang phát không. */
export const useCoTieng = (): boolean => useNhac((s) => s.phat);

/** Nút loa: đang có tiếng thì đổi màu nhấn. Bấm vào mới mở hộp. `chiKhiCo`: chỉ hiện khi đang có tiếng. */
export function NutLoa({ className, size, chiKhiCo, chu }: { className: string; size?: number; chiKhiCo?: boolean; /** kèm chữ cạnh hình */ chu?: boolean }) {
  const co = useCoTieng();
  const mo = useHopAmThanh((s) => s.mo);
  if (chiKhiCo && !co) return null;
  return (
    <button
      type="button"
      className={`${className} at-loa${co ? ' co' : ''}`}
      data-am-thanh=""
      aria-haspopup="dialog"
      aria-expanded={mo}
      aria-label={co ? 'Âm thanh, đang bật' : 'Âm thanh'}
      title={chu ? undefined : 'Âm thanh'}
      onClick={(e) => {
        e.stopPropagation();
        moAmThanh();
      }}
    >
      <Icon name={co ? 'sound' : 'mute'} size={size} />
      {chu && 'Âm thanh'}
    </button>
  );
}

export const fmtGio = (ms: number): string => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const CotNhac = ({ chay }: { chay: boolean }) => (
  <span className={'at-cot' + (chay ? ' chay' : '')} aria-hidden="true"><i /><i /><i /></span>
);

const SONG = `M0 27 ${Array.from({ length: 20 }, (_, i) => `q4.25 ${i % 2 ? 5 : -5} 8.5 0 t8.5 0`).join(' ')}`;
const DuongSong = ({ lop }: { lop: string }) => (
  <svg className={`at-song ${lop}`} viewBox="0 0 340 44" preserveAspectRatio="none" aria-hidden="true"><path vectorEffect="non-scaling-stroke" d={SONG} /></svg>
);

/** Thanh thời gian là mặt nước, chiếc thuyền trôi theo bài hát. Tách riêng vì đổi vài lần mỗi giây. */
function ThanhGio() {
  const vt = useNhac((s) => s.vt);
  const dai = useNhac((s) => s.bai[s.i].dai);
  const san = useNhac((s) => s.san);
  const phat = useNhac((s) => s.phat);
  const p = dai ? Math.min(1, vt / dai) : 0;
  return (
    <div className="at-gio" style={{ ['--p' as string]: p } as CSSProperties}>
      <div className={'at-tua' + (phat ? ' chay' : '')} data-no-sheet-drag="">
        <DuongSong lop="nen" />
        <DuongSong lop="qua" />
        <svg className="at-thuyen" viewBox="0 0 26 24" aria-hidden="true">
          <g><path fill="#fff3e0" d="M12 2v13H4z" /><path fill="#ffd2a1" d="M14 5v10h7z" /><path fill="#e2765c" d="M2 17h22l-3.500 5h-15z" /></g>
        </svg>
        <input
          type="range" min={0} max={1000} value={Math.round(p * 1000)} disabled={!san || !dai}
          aria-label="Tua bài hát" aria-valuetext={fmtGio(vt)}
          onChange={(e) => tuaNhac((Number(e.target.value) / 1000) * dai, false)}
          onPointerUp={(e) => tuaNhac((Number(e.currentTarget.value) / 1000) * dai, true)}
          onKeyUp={(e) => { if (e.key.startsWith('Arrow') || ['Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) tuaNhac((Number(e.currentTarget.value) / 1000) * dai, true); }}
          onBlur={(e) => { if (useNhac.getState().vt !== vt) tuaNhac((Number(e.currentTarget.value) / 1000) * dai, true); }}
        />
      </div>
      <div className="at-so"><span>{fmtGio(vt)}</span><span>{dai ? fmtGio(dai) : ''}</span></div>
    </div>
  );
}

function DanhSach() {
  const bai = useNhac((s) => s.bai);
  const i = useNhac((s) => s.i);
  const phat = useNhac((s) => s.phat);
  const hong = useNhac((s) => s.hong);
  const ds = useRef<HTMLOListElement>(null);
  // chỉ cuộn trong danh sách, không kéo cả trang theo
  useLayoutEffect(() => {
    const o = ds.current;
    const h = o?.children[i] as HTMLElement | undefined;
    if (!o || !h) return;
    const tren = h.offsetTop - o.offsetTop;
    if (tren < o.scrollTop || tren + h.offsetHeight > o.scrollTop + o.clientHeight) o.scrollTop = Math.max(0, tren - 60);
  }, [i]);
  return (
    <>
      <div className="at-ds-dau"><b>Danh sách nhạc</b><span>{bai.length} bài</span></div>
      <ol className="at-ds" ref={ds}>
        {bai.map((b, n) => {
          const loi = hong.includes(b.id);
          return (
            <li key={b.id}>
              <button type="button" className={loi ? 'hong' : undefined} aria-current={n === i ? 'true' : undefined} onClick={() => chonBai(n)}>
                <span className="so">{n === i ? <CotNhac chay={phat} /> : n + 1}</span>
                <span className="chu"><b>{b.ten}</b><small>{loi ? 'Bài này không phát được' : b.ai}</small></span>
                <span className="so">{b.dai ? fmtGio(b.dai) : ''}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </>
  );
}

/** Bìa của hộp nhạc: mặt hồ lúc này, vịt con ngồi nghe. */
function Tranh({ phat }: { phat: boolean }) {
  const canh = useCanh();
  return (
    <div className={'at-tranh' + (phat ? ' co-nhac' : '')} aria-hidden="true">
      <img src={`/ho/${canh}-900.webp`} alt="" />
      <span className="not">♪</span>
      <span className="not">♫</span>
      <Duck canh="day" state={phat ? 'idle' : 'done'} className={phat ? 'nghe' : undefined} size={104} />
    </div>
  );
}

export function NoiDung({ mobile }: { mobile: boolean }) {
  const b = useNhac((s) => s.bai[s.i]);
  const { phat, cho, tron, lap, vol, loi } = useNhac();
  return (
    <div className="at" data-am-thanh="">
      <div className="at-trai">
        {!mobile && <Tranh phat={phat} />}
        <h3 className="at-ten">{b.ten}</h3>
        <p className="at-ai" aria-live="polite">{cho ? 'Đang mở nhạc…' : b.ai}</p>
        <ThanhGio />
        <div className="at-dk">
          <button type="button" className="phu" aria-pressed={tron} aria-label="Trộn bài" title="Trộn bài" onClick={doiTron}><Icon name="tron" /></button>
          <button type="button" aria-label="Bài trước" title="Bài trước" onClick={baiTruoc}><Icon name="baiTruoc" /></button>
          <button type="button" className="chinh" disabled={cho} aria-label={phat ? 'Dừng nhạc' : 'Phát nhạc'} onClick={() => (phat ? dungNhac() : phatNhac())}>
            <Icon name={phat ? 'pause' : 'play'} />
          </button>
          <button type="button" aria-label="Bài sau" title="Bài sau" onClick={baiSau}><Icon name="baiSau" /></button>
          <button type="button" className="phu" aria-pressed={lap} aria-label="Lặp bài này" title="Lặp bài này" onClick={doiLap}><Icon name="lapMot" /></button>
        </div>
        {loi && <p className="at-loi" role="alert">{loi}</p>}
        {!mobile && (
          <label className="at-vol" style={{ ['--v' as string]: `${vol}%` } as CSSProperties}>
            <Icon name={vol ? 'sound' : 'mute'} />
            <input type="range" min={0} max={100} value={vol} aria-label="Âm lượng" onChange={(e) => datVol(Number(e.target.value))} />
          </label>
        )}
      </div>
      <div className="at-phai">
        <DanhSach />
        <p className="at-chan"><span>Phát từ SoundCloud</span><a href={b.link || DS_TRANG} target="_blank" rel="noopener noreferrer">Xem bài gốc</a></p>
      </div>
    </div>
  );
}

export function HopAmThanh() {
  const mo = useHopAmThanh((s) => s.mo);
  const mobile = useMedia(MOBILE_Q);
  return (
    <Sheet open={mo} onClose={dong} title="Âm thanh" className="at-hop" mid={800}>
      <NoiDung mobile={mobile} />
    </Sheet>
  );
}

/** Phòng học phủ kín thanh bên và đầu trang, nên khi đang có tiếng thì có riêng một nút loa ở mép trái. */
export function LoaTrongPhong() {
  const { pathname } = useLocation();
  return pathname.startsWith('/phong') ? <NutLoa className="at-noi" size={21} chiKhiCo /> : null;
}
