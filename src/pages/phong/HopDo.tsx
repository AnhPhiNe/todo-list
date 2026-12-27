import { memo, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { HuyHieu, Sao } from '../../components/hang/HuyHieu';
import { Icon } from '../../components/Icon';
import { HANG } from '../../lib/hang';
import { AO, CO, KINH, LOAI, LONG, MU, VAI, doiLoai, ngauNhien, type NhanVat } from '../../lib/nhanVat';
import { MOBILE_Q, useMedia } from '../../lib/useMedia';
import { Button } from '../../ui/Button';
import { MatNhanVat } from './AnhNhanVat';
import { Hop } from './Hop';

const THE = ['Nhân vật', 'Mũ, kính', 'Cổ, áo', 'Màu'] as const;

interface NhomDo {
  ten: string;
  k: keyof NhanVat;
  o: Record<string, string | readonly [string, readonly number[]]>;
  cot: number;
  lop?: string;
}
const NHOM: readonly (readonly NhomDo[])[] = [
  [{ ten: 'Bạn là ai', k: 'loai', o: LOAI, cot: 3, lop: 'loai' }, { ten: 'Màu lông', k: 'long', o: LONG, cot: 6 }],
  [{ ten: 'Đội đầu', k: 'doi', o: MU, cot: 5 }, { ten: 'Kính', k: 'kinh', o: KINH, cot: 4 }],
  [{ ten: 'Trên cổ', k: 'co', o: CO, cot: 4, lop: 'than' }, { ten: 'Áo', k: 'ao', o: AO, cot: 4, lop: 'than' }],
  [{ ten: 'Màu mũ, nơ và khăn', k: 'vai', o: VAI, cot: 6 }, { ten: 'Màu áo', k: 'mau', o: VAI, cot: 6 }],
];

/** Thẻ cao nhất phải có mặt ngay từ đầu để hộp không đổi chiều cao. */
const CAO_NHAT = 1;

interface TheDoProps {
  i: number;
  nv: NhanVat;
  hien: boolean;
  /** đã vẽ hình trong các ô chưa */
  hinh: boolean;
  onDoi: (n: NhanVat) => void;
}
/** Một thẻ của tủ đồ. Thẻ đang khuất thì giữ nguyên, tới lúc xem mới vẽ theo bộ đồ mới. */
const TheDo = memo(
  function TheDo({ i, nv, hien, hinh, onDoi }: TheDoProps) {
    return (
      <div role="tabpanel" id={`phg-b${i}`} aria-labelledby={`phg-t${i}`} className={hien ? undefined : 'an'}>
        {NHOM[i]!.map(({ ten, k, o, cot, lop }) => (
          <div key={k} className="nhom" role="group" aria-label={ten}>
            <b>{ten}</b>
            <div className={`chon ${lop ?? ''}`} style={{ ['--c' as string]: cot }}>
              {Object.entries(o).map(([v, x]) => {
                const mau = typeof x !== 'string';
                return (
                  <button key={v} type="button" className={mau ? 'mau' : undefined} aria-pressed={nv[k] === v} onClick={() => nv[k] !== v && onDoi({ ...nv, [k]: v } as NhanVat)}>
                    {mau ? <i style={{ background: `rgb(${x[1].join()})` }} /> : hinh ? <MatNhanVat nv={{ ...nv, [k]: v } as NhanVat} ca={lop === 'than'} /> : <span className="phg-mnv" />}
                    {mau ? x[0] : x}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        {i === 3 && <p className="ghi">{nv.ao === 'mua' ? 'Áo mưa luôn màu vàng.' : nv.ao === 'khong' ? 'Bạn chưa mặc áo, chọn ở thẻ Cổ, áo.' : ''}</p>}
      </div>
    );
  },
  (a, b) => !a.hien && !b.hien && a.hinh === b.hinh,
);

/** Tủ đồ: bốn thẻ, chạm món nào mặc ngay món đó, bạn cùng phòng thấy đúng bộ này. */
export function HopDo({ nv, onDoi, hang, onHang, phu, onDong }: { nv: NhanVat; onDoi: (n: NhanVat) => void; hang?: { b: number; sao: number }; onHang: () => void; phu: string; onDong: () => void }) {
  const [the, setThe] = useState(0);
  const [nay, setNay] = useState(0);
  /* mở hộp chỉ dựng thẻ đang xem; hộp trượt xong mới chuẩn bị lần lượt các thẻ sau, nên mở nhanh mà chuyển thẻ cũng nhanh */
  const [san, setSan] = useState(CAO_NHAT);
  useEffect(() => {
    if (san > NHOM.length) return;
    const id = window.setTimeout(() => setSan(san + 1), san === CAO_NHAT ? 700 : 450);
    return () => window.clearTimeout(id);
  }, [san]);
  const thanh = useRef<HTMLDivElement>(null);
  const gon = useMedia(MOBILE_Q);
  const longTruoc = useRef(nv.long === 'cam' ? 'vang' : nv.long);
  const doi = (m: NhanVat) => {
    const n = m.loai === nv.loai ? m : doiLoai(nv, m.loai, longTruoc.current);
    if (n.long !== 'cam') longTruoc.current = n.long;
    onDoi(n);
    setNay((x) => x + 1);
  };
  const phim = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? 3 : 0;
    if (!d) return;
    e.preventDefault();
    const i = (the + d) % 4;
    setThe(i);
    thanh.current?.querySelectorAll<HTMLElement>('[role=tab]')[i]?.focus();
  };
  return (
    <Hop
      title="Đổi nhân vật"
      lop="do"
      rong={820}
      onClose={onDong}
      phu={phu}
      san={{ nv, den: true, w: gon ? 410 : 232, day: gon ? 684 : 716, cao: 0.79, nay }}
      trenSan={
        hang && (
          <button type="button" className="hangm" aria-haspopup="dialog" onClick={onHang}>
            <HuyHieu b={hang.b} co={38} />
            Hạng {HANG[hang.b]!.ten} <Sao n={hang.sao} />
            <Icon name="chevR" />
          </button>
        )
      }
    >
      <div ref={thanh} className="the" role="tablist" aria-label="Loại đồ" style={{ ['--i' as string]: the }} onKeyDown={phim}>
        {THE.map((t, i) => (
          <button key={t} type="button" role="tab" id={`phg-t${i}`} aria-controls={`phg-b${i}`} aria-selected={i === the} tabIndex={i === the ? 0 : -1} onClick={() => setThe(i)}>
            {t}
          </button>
        ))}
      </div>
      {/* bốn thẻ chồng một chỗ nên hộp không đổi chiều cao khi chuyển thẻ */}
      <div className="chong">
        {NHOM.map((_, i) => (i === the || i <= san) && <TheDo key={i} i={i} nv={nv} hien={i === the} hinh={i === the || i < san} onDoi={doi} />)}
      </div>
      <div className="nut doi chan">
        <Button onClick={onDong}>Xong</Button>
        <Button variant="quiet" onClick={() => doi(ngauNhien(nv))}>
          Ngẫu nhiên
        </Button>
      </div>
    </Hop>
  );
}
