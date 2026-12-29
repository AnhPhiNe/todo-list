import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Duck } from '../duck/Duck';
import { useStore } from '../../store/store';
import { useCanh } from '../../lib/useCanh';
import type { Canh } from '../../lib/canh';

const CHAO: Record<Canh, string> = { dawn: 'Chào buổi sáng', day: '', sunset: 'Chào buổi chiều', night: 'Chào buổi tối', rain: 'Chào ngày mưa', snow: 'Chào ngày đông' };
/** Cảnh ngày kéo dài từ sáng tới chiều nên phải xem giờ, không thì 9 giờ sáng cũng chào buổi trưa. */
const chao = (canh: Canh, h = new Date().getHours()) => CHAO[canh] || (h < 11 ? 'Chào buổi sáng' : h < 14 ? 'Chào buổi trưa' : 'Chào buổi chiều');
export const CAU_XEP = 'Xếp giúp mình các việc chưa có giờ';

/** Lời chào và các nút của màn mở đầu. `gui`: gửi ngay; `keViec`: đưa con trỏ vào ô nhắn. */
export function LoiChao({ waiting, gui, keViec, xemMeo }: { waiting: number; gui: (s: string) => void; keViec: () => void; xemMeo: () => void }) {
  const canh = useCanh();
  const chuaCoGi = useStore((s) => s.data.tasks.length === 0);
  const maiNut = (chinh: boolean) => (
    <button type="button" className={`u-btn ${chinh ? 'u-btn--primary' : 'u-btn--quiet'}`} onClick={() => gui('Chuẩn bị cho ngày mai')}>
      Chuẩn bị ngày mai
    </button>
  );
  const meoNut = (
    <button type="button" className="u-btn u-btn--quiet" onClick={xemMeo}>
      Cách nhắn hiệu quả
    </button>
  );
  return (
    <div className="tro-mo">
      <h2>{chao(canh)}</h2>
      <p>{chuaCoGi ? 'Kể vài việc cần làm, Nhịp chia giờ giúp bạn' : 'Nhắn một câu, Nhịp lo phần xếp lịch'}</p>
      <div className="tro-mo-nut">
        {chuaCoGi ? (
          <>
            <button type="button" className="u-btn u-btn--primary" onClick={keViec}>
              Kể việc cần làm
            </button>
            {meoNut}
          </>
        ) : waiting ? (
          <>
            <button type="button" className="u-btn u-btn--primary" onClick={() => gui(CAU_XEP)}>
              Nhờ Nhịp xếp {waiting} việc chưa có giờ
            </button>
            {maiNut(false)}
            {meoNut}
          </>
        ) : (
          <>
            {maiNut(true)}
            {meoNut}
          </>
        )}
      </div>
    </div>
  );
}

const RA_KHOI_MS = 3000;
const VUI_MS = 2600;
/** Để trang hiện ra trước, cảnh vào sau vài khung hình: chuyển trang không bị khựng. */
const VAO_SAU_MS = 90;
/* đèn trời cảnh đêm: [ngang %, bề rộng, số giây bay hết trời, đã bay được bao nhiêu]; chiếc nhỏ ở xa nên bay chậm */
const DEN = [[76, 34, 34, 0.4], [88, 24, 42, 0.62], [40, 17, 50, 0.72], [72, 13, 58, 0.2], [20, 12, 60, 0.5], [52, 9, 70, 0.86], [90, 10, 66, 0.3], [8, 8, 74, 0.78], [33, 8, 72, 0.12]] as const;
const LAP_LANH = Array.from({ length: 16 }, (_, i) => ({ left: `${(i * 37 + 11) % 96}%`, top: `${57 + ((i * 13) % 30)}%`, width: 7 + (i % 4) * 5, animationDelay: `${-i * 0.61}s` }));

/** Tính theo cỡ vịt: phần trống dưới chân trong khung hình, và mức nhích lên tối đa (cao hơn thì vịt rời mặt nước nên ẩn hẳn). */
const CHAN_TRONG = 0.12;
const NHICH_MAX = 0.28;

/** Các nút bị đẩy lên (gõ nhiều dòng, màn hình thấp) thì đoàn thuyền nhích lên theo, hết chỗ thì ẩn: không bao giờ đè lên nút. */
function useNhuongNut(ref: RefObject<HTMLDivElement | null>, vao: boolean) {
  useLayoutEffect(() => {
    const doan = ref.current;
    const tro = doan?.closest<HTMLElement>('.tro');
    const list = tro?.querySelector('.tro-list');
    if (!doan || !tro || !list || typeof ResizeObserver === 'undefined') return;
    const xem = () => {
      const nut = tro.querySelector('.tro-mo-nut .u-btn');
      // offsetTop không tính hiệu ứng đang chạy; margin-top là phần đã nhích lần trước
      const day = doan.offsetTop - (parseFloat(doan.style.marginTop) || 0) + doan.offsetHeight * (1 - CHAN_TRONG);
      const max = doan.offsetHeight * NHICH_MAX;
      const lan = nut ? Math.ceil(day - (nut.getBoundingClientRect().top - tro.getBoundingClientRect().top)) : 0;
      doan.style.marginTop = lan > 0 && lan <= max ? `${-lan}px` : '';
      doan.toggleAttribute('data-khuat', lan > max);
    };
    const ro = new ResizeObserver(xem);
    ro.observe(list);
    ro.observe(doan);
    xem();
    return () => ro.disconnect();
  }, [ref, vao]);
}

/** Vịt con dắt đoàn thuyền, mỗi thuyền là một việc chưa có giờ (tối đa 3). Việc vừa được xếp thì thuyền ra khơi. */
export function DoanThuyen({ viec }: { viec: number }) {
  const canh = useCanh();
  const so = Math.min(3, viec);
  const [vao, setVao] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setVao(true), VAO_SAU_MS);
    return () => clearTimeout(id);
  }, []);
  const [hien, setHien] = useState(so);
  const [vui, setVui] = useState(false);
  const di = so < hien;
  useEffect(() => {
    if (so === hien) return;
    const id = setTimeout(() => setHien(so), so < hien ? RA_KHOI_MS : 0);
    return () => clearTimeout(id);
  }, [so, hien]);
  const doan = useRef<HTMLDivElement>(null);
  useNhuongNut(doan, vao);
  const hen = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(hen.current), []);
  if (!vao) return null;
  return (
    <div className="tro-canh" aria-hidden="true">
      <div className="tro-lap">
        {LAP_LANH.map((s) => (
          <i key={s.left} style={s} />
        ))}
      </div>
      {canh === 'night' && (
        <div className="troi">
          {DEN.map(([x, w, t, d]) => (
            <span key={x} style={{ left: `${x}%`, ['--w' as string]: `${w}px`, animationDuration: `${t}s`, animationDelay: `${-t * d}s` }} />
          ))}
        </div>
      )}
      <div ref={doan} className={'tro-doan' + (di ? ' di' : '')}>
        {hien > 0 && (
          <svg className="tro-day" viewBox="0 0 100 18" preserveAspectRatio="none">
            <path d="M8 9Q34 17 62 6" vectorEffect="non-scaling-stroke" />
          </svg>
        )}
        {Array.from({ length: hien }, (_, i) => (
          <div key={i} className="tro-thuyen">
            <i />
            <i />
          </div>
        ))}
        <span
          className="tro-vit"
          onClick={() => {
            setVui(true);
            clearTimeout(hen.current);
            hen.current = setTimeout(() => setVui(false), VUI_MS);
          }}
        >
          <Duck state={vui ? 'done' : 'idle'} size={136} />
        </span>
      </div>
    </div>
  );
}
