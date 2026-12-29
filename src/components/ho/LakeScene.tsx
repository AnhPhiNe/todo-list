import { useEffect, useRef, useState } from 'react';
import { canhDaChon, canhGhiDe, isCanh, type Canh } from '../../lib/canh';
import { gioCanh, trang } from '../../lib/ho';
import { chonTay, haBac, useHieuUng, useMay } from '../../lib/mayYeu';
import { useClock } from '../../lib/useClock';
import { useStore } from '../../store/store';
import { useAnyDialogOpen } from '../useDialogFocus';
import { hoSan } from '../../lib/moMan';
import { dangMo, doiVitToiNoi, hoDungSau, nhoCanh, nhuongVit } from '../../lib/moCanh';
import type { Ho } from './engine';
import { hoBus, useHoFeed } from './feed';
import './ho.css';

let daBao = false;
const KEY_MO = 'nhip-ho-mo';
/** Màn mở đầu chỉ chạy một lần mỗi ngày trên máy này. */
function lanDauTrongNgay(today: string): boolean {
  try {
    if (localStorage.getItem(KEY_MO) === today) return false;
    localStorage.setItem(KEY_MO, today);
    return true;
  } catch {
    return false;
  }
}

/** Trình duyệt vẽ được hồ động không (không có thì giữ tranh tĩnh). */
const coWebgl = () => typeof WebGL2RenderingContext !== 'undefined' && typeof matchMedia === 'function';

/**
 * Nền chung của app: hồ động (bộ vẽ ở engine.ts, tải sau khi trang đã hiện). Hôm nay: mỗi việc một chiếc thuyền, tối là đèn;
 * Tập trung: một chiếc lớn giữa hồ; các trang khác: chỉ cảnh, vài giây sau thì lặng hẳn cho đỡ tốn máy.
 * Tranh tĩnh nằm sẵn bên dưới: hiện ngay lập tức, và ở lại nếu máy không vẽ được. Dữ liệu đọc từ useHoFeed do từng trang ghi vào.
 */
export type HoTrang = 'nay' | 'tt' | 'bang' | 'lam';
export const hoTrang = (path: string): HoTrang => (path.startsWith('/hom-nay') ? 'nay' : path.startsWith('/tap-trung') ? 'tt' : path.startsWith('/xep-hang') ? 'bang' : 'lam');

/** `an`: trang đang mở có nền riêng (Trợ lý). Hồ vẫn giữ nguyên, chỉ ẩn và ngừng vẽ, để quay lại là có ngay chứ không dựng lại từ đầu. */
export function LakeScene({ canh, trang: noi = 'nay', an = false, dat }: { canh: Canh; trang?: HoTrang; an?: boolean; /** hồ nhích đi khi đổi trang */ dat?: string }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const fx = useRef<HTMLCanvasElement>(null);
  const ho = useRef<Ho | null>(null);
  const { today, now } = useClock();
  const settings = useStore((s) => s.data.settings);
  const level = useHieuUng();
  const feed = useHoFeed((s) => s.feed);
  const dialog = useAnyDialogOpen() || an;
  const truocAn = useRef(an);
  const [can, setCan] = useState(!an);
  if (!an && !can) setCan(true);
  const [san, setSan] = useState(false);
  const [hong, setHong] = useState(false);
  const tuDong = !canhGhiDe() && !isCanh(canhDaChon(settings));
  const { h, rain, tuyet } = gioCanh(canh, tuDong, now);
  // giá trị mới nhất cho lúc bộ vẽ tải xong
  const moi = useRef({ h, rain, tuyet, level, feed, dialog, noi });
  moi.current = { h, rain, tuyet, level, feed, dialog, noi };

  useEffect(() => {
    if (!can || !coWebgl() || hong) {
      hoSan();
      return;
    }
    let bo = false;
    const sau = hoDungSau();
    void import('./engine')
      .then(({ taoHo }) => {
        if (bo || !cv.current || !fx.current) return;
        const v = moi.current;
        const e = taoHo(cv.current, fx.current, {
          level: v.level,
          left: () => document.body.classList.contains('nhip-tt-giua') && window.innerWidth >= 1100 ? 0 : document.querySelector('.rail')?.getBoundingClientRect().right ?? 0,
          khe: () => {
            const o = (c: string) => document.querySelector(c)?.getBoundingClientRect();
            const ctl = o('.fcv-ctl');
            const chu = o('.fcv-top')?.bottom ?? 0;
            // điện thoại đang chạy giờ: nút nằm ở đáy, thuyền đứng giữa chữ và nút
            if (ctl && innerWidth <= 900 && document.querySelector('.fcv.act') && ctl.top - chu > 40) return { tren: chu, duoi: ctl.top, giua: true };
            const tren = ctl?.bottom;
            const duoi = [o('.fcv-mini'), o('.fcv-info')].find((r) => r?.height)?.top ?? window.innerHeight;
            return tren && duoi > tren ? { tren, duoi } : null;
          },
          pha: trang(today).pha,
          ...(sau ? { nhuong: nhuongVit, doiNang: doiVitToiNoi } : {}),
          onFrame: (hits, more, xong) => hoBus.onFrame?.(hits, more, xong),
          kem: useMay.getState().bac > 0 || matchMedia('(pointer: coarse)').matches,
          nho: matchMedia('(pointer: coarse)').matches,
          onCham: (bac) => {
            if (!haBac(bac) || bac !== 2 || daBao) return;
            daBao = true; // thử lại rồi vẫn chậm thì không nhắc lần nữa
            useStore.getState().say('Máy đang bận nên hồ tạm đứng yên.', { label: 'Bật lại', run: () => chonTay('full') });
          },
          onMem: () => useMay.setState({ mem: true }),
          onReady: () => {
            setSan(true);
            hoSan();
          },
          onLost: () => {
            setSan(false);
            setHong(true);
          },
        });
        if (!e) return setHong(true);
        ho.current = e;
        hoBus.poke = e.poke;
        hoBus.ho = e;
        // đang mở app thì màn mở app tự gọi đúng lúc trời nước mở ra
        if (v.noi === 'nay' && sau) {
          lanDauTrongNgay(today); // coi như đã mở đầu hôm nay, kẻo lần đầu quay lại trang này hồ phóng vào thêm lần nữa
          e.moDau(true);
        }
        else if (v.noi === 'nay' && lanDauTrongNgay(today) && !dangMo()) e.moDau();
        e.yen(v.noi === 'lam');
        e.canh(v.h, v.rain, v.tuyet);
        e.feed(v.feed);
        e.pause(v.dialog);
      })
      .catch(() => setHong(true));
    return () => {
      bo = true;
      hoBus.poke = null;
      hoBus.ho = null;
      ho.current?.destroy();
      ho.current = null;
      setSan(false);
    };
    // qua ngày mới thì dựng lại để đổi tuổi trăng
  }, [today, hong, can]);

  useEffect(() => {
    if (noi === 'nay' && ho.current && lanDauTrongNgay(today)) ho.current.moDau();
    ho.current?.yen(noi === 'lam');
  }, [noi, today]);
  useEffect(() => ho.current?.canh(h, rain, tuyet), [h, rain, tuyet]);
  useEffect(() => nhoCanh(tuDong ? null : canh), [tuDong, canh]);
  useEffect(() => ho.current?.level(level), [level]);
  useEffect(() => ho.current?.feed(feed), [feed]);
  // mở bảng thì dừng ngay; đóng thì đợi bảng trượt xong mới chạy lại, để hai việc nặng không trùng nhịp
  useEffect(() => {
    const tuAn = truocAn.current;
    truocAn.current = an;
    if (dialog) return ho.current?.pause(true);
    // vừa ở trang có nền riêng ra (phòng học, Trợ lý): chạy lại ngay, thuyền của trang trước nữa thì bỏ luôn
    if (tuAn) return ho.current?.pause(false, true);
    const hen = window.setTimeout(() => ho.current?.pause(false), 280);
    return () => window.clearTimeout(hen);
  }, [dialog, an]);

  return (
    <div className="ho" data-canh={canh} data-trang={noi} data-san={san ? '1' : undefined} style={an ? { visibility: 'hidden', transition: 'visibility 0s .7s' } : { transform: dat }} aria-hidden="true">
      <img className="ho-tranh" src={`/ho/${canh}.webp`} srcSet={`/ho/${canh}-900.webp 900w, /ho/${canh}.webp 1600w`} sizes="(max-width: 900px) 140vh, 102vw" alt="" decoding="async" draggable={false} />
      <div className="ho-diu" />
      {!hong && (
        <>
          <canvas ref={cv} key={`g${today}`} className="ho-gl" />
          <canvas ref={fx} key={`f${today}`} className="ho-fx" />
        </>
      )}
      <div className="ho-man" />
    </div>
  );
}
