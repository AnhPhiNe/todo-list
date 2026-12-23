import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { HuyHieuTen } from '../../components/hang/HuyHieu';
import type { Canh } from '../../lib/canh';
import { useHieuUng } from '../../lib/mayYeu';
import { chuNgan, chuTrangThai, dangHoc, type ThanhVien } from '../../lib/phong';
import { NUOC_H, NUOC_W, taoNuoc, type Nuoc } from './nuocPhong';

type Kieu = 'rong' | 'cao';
/** x, y (đáy) của tên từng ghế trên máy tính, theo tỉ lệ cảnh */
const CHO_RONG = [0.098, 0.2128, 0.3277, 0.4426, 0.5574, 0.6723, 0.7872, 0.902].map((x) => [x, 0.7051] as const);
/** điện thoại: tên nằm trên cuốn sách của từng người */
const CHO_CAO = [[0.316, 0.82], [0.68, 0.82], [0.355, 0.703], [0.645, 0.703], [0.378, 0.627], [0.616, 0.627], [0.36, 0.568], [0.64, 0.568]] as const;
/** thứ tự ngồi: mình trước, rồi người vào trước ngồi giữa bàn */
const GHE_RONG = [3, 2, 5, 1, 6, 4, 0, 7];
const GHE_CAO = [0, 1, 2, 3, 4, 5, 6, 7];
/** hai chỗ mời bạn khi mới có một mình */
const MOI = { rong: [2, 4], cao: [1, 2] } as const;
const KHUNG = { rong: { w: 1600, h: 1000 }, cao: { w: 900, h: 1700 } } as const;
/** chỗ đặt tranh hồ sau khung cửa: x, y, rộng (theo cỡ cảnh gốc) */
const TRANH = { rong: [230, -89, 1408], cao: [100, 270, 1033], bngang: [172, -285, 1632], bdoc: [-55, 178, 1359] } as const;
const VAT = {
  rong: { coc: [0.6027, 0.6485], den: [0.3966, 0.5543], vit: [29.33, 70.64], rx: 5.72, ry: 12.33, thuyen: [15, 83, 39.4, 5.6], u: 0.42 },
  cao: { coc: [0.6883, 0.6376], den: [0.3677, 0.5439], vit: [18.85, 70.28], rx: 16.37, ry: 11.69, thuyen: [7, 90, 44.9, 13], u: 0.74 },
} as const;
const PHONG: Record<Canh, string> = { dawn: 'ngay', day: 'ngay', sunset: 'chieu', night: 'dem', rain: 'mua' };

/** Cảnh phủ kín màn, canh sao cho mặt bàn nằm trên cụm nút ở đáy. */
export function khungPhong(W: number, H: number) {
  const kieu: Kieu = W / H > 1.05 ? 'rong' : 'cao';
  const K = KHUNG[kieu];
  const s = Math.max(W / K.w, H / K.h);
  const w = K.w * s;
  const h = K.h * s;
  const top = (day: number, ban: number) => (kieu === 'rong' ? Math.min(0, Math.max(H - h, H - day - ban * h)) : Math.min(0, H - day - ban * h));
  const o = { width: w, height: h, left: (W - w) / 2 };
  return { kieu, phong: { ...o, top: top(190, kieu === 'rong' ? 0.775 : 0.885) }, ban: { ...o, top: top(196, kieu === 'rong' ? 0.76 : 0.75) } };
}

const pt = (v: number) => `${v * 100}%`;
function oTranhHo(k: keyof typeof TRANH, kieu: Kieu): CSSProperties {
  const [x, y, w] = TRANH[k];
  const K = KHUNG[kieu];
  return { left: pt(x / K.w), top: pt(y / K.h), width: pt(w / K.w), height: pt((w * 0.625625) / K.h) };
}

export interface CanhPhongProps {
  canh: Canh;
  members: ThanhVien[];
  now: number;
  /** nhìn từ bàn của mình hay nhìn cả phòng */
  goc: 'ban' | 'phong';
  /** đèn của mình đang sáng (đang học) */
  hoc: boolean;
  /** 0..1 thuyền ngoài cửa sổ đã đi tới đâu */
  qua: number;
  /** tăng một thì đèn của mình bừng sáng */
  sang: number;
  /** đèn của bạn vừa được cổ vũ */
  sangBan: { id: string; n: number };
  /** hiện hai ô mời bạn quanh bàn */
  moi: boolean;
  onNguoi: (id: string) => void;
  onMoi: () => void;
}

/** Bên trong căn nhà gỗ: cả phòng (tám đèn quanh bàn) và góc bàn của mình, chuyển qua lại như bước tới bàn. */
export function CanhPhong({ canh, members, now, goc, hoc, qua, sang, sangBan, moi, onNguoi, onMoi }: CanhPhongProps) {
  const khung = useRef<HTMLDivElement>(null);
  const [co, setCo] = useState(() => ({ W: window.innerWidth, H: window.innerHeight }));
  useLayoutEffect(() => {
    const e = khung.current;
    if (!e) return;
    const do_ = () => setCo((c) => (c.W === e.clientWidth && c.H === e.clientHeight ? c : { W: e.clientWidth, H: e.clientHeight }));
    do_();
    const ro = new ResizeObserver(do_);
    ro.observe(e);
    return () => ro.disconnect();
  }, []);
  const { kieu, phong, ban } = khungPhong(co.W || 1, co.H || 1);
  const bk = kieu === 'rong' ? 'bngang' : 'bdoc';
  const buoi = PHONG[canh];
  const ho = `/canh/${canh}-1600.webp`;
  const v = VAT[kieu];
  const K = KHUNG[kieu];

  /* hồ động sau khung cửa */
  const dong = useHieuUng() === 'full';
  const nuoc = useRef<Nuoc | null>(null);
  const cvPhong = useRef<HTMLCanvasElement>(null);
  const cvBan = useRef<HTMLCanvasElement>(null);
  const cvHoi = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const n = taoNuoc(dong);
    nuoc.current = n;
    return () => {
      nuoc.current = null;
      n?.huy();
    };
  }, [dong]);
  useEffect(() => nuoc.current?.nap(ho, { mua: canh === 'rain', dem: canh !== 'day' && canh !== 'dawn' }), [ho, canh, dong]);
  const taiBan = goc === 'ban';
  useEffect(() => {
    const a = cvPhong.current;
    const b = cvBan.current;
    if (!a || !b) return;
    const hoi = taiBan && hoc && cvHoi.current ? { canvas: cvHoi.current, coc: v.coc, den: v.den, u: v.u, sang: buoi === 'ngay' ? 0.7 : 1 } : null;
    // chỉ vẽ khung đang nhìn; khung vừa rời giữ hình cuối và mờ đi. Hơi trà đợi chuyển xong mới bốc.
    nuoc.current?.dat([taiBan ? b : a], null);
    const id = window.setTimeout(() => nuoc.current?.dat([taiBan ? b : a], hoi), 1800);
    return () => window.clearTimeout(id);
  }, [taiBan, hoc, v, buoi, dong]);

  const ghe = kieu === 'rong' ? GHE_RONG : GHE_CAO;
  const cho = kieu === 'rong' ? CHO_RONG : CHO_CAO;
  const ngoi = useMemo(() => [...members.filter((m) => m.me), ...members.filter((m) => !m.me)], [members]);
  const den = (i: number) => `/phong/${kieu}-den${i}.webp`;
  const loe = (n: number, g: number) => n > 0 && <img key={`loe-${g}-${n}`} className="phg-loe" src={den(g)} alt="" />;
  const gheCua = (id: string) => ghe[ngoi.findIndex((m) => m.id === id)] ?? 0;

  const canhBan = (
    <>
      <img src={`/phong/${bk}-${buoi}.webp`} alt="" />
      <img className={'phg-sang' + (hoc ? ' on' : '')} src={`/phong/${bk}-den0.webp`} alt="" />
    </>
  );
  const vitX = v.vit[0];
  const vitY = v.vit[1];
  const [tu, toi, ty, tw] = v.thuyen;

  return (
    <div ref={khung} className={`phg-canh ${kieu}${taiBan ? ' ngoi' : ''}`}>
      <div className="phg-phong" style={phong} aria-hidden="true">
        <img className="phg-ho" src={ho} style={oTranhHo(kieu, kieu)} alt="" />
        <canvas ref={cvPhong} className="phg-ho" width={NUOC_W} height={NUOC_H} style={oTranhHo(kieu, kieu)} />
        <img src={`/phong/${kieu}-${buoi}.webp`} alt="" />
        {ngoi.map((m, i) => ghe[i] !== undefined && <img key={m.id} className={'phg-sang' + ((m.me ? hoc : dangHoc(m, now)) ? ' on' : '')} src={den(ghe[i])} alt="" />)}
        {loe(sang, ghe[0])}
        {loe(sangBan.n, gheCua(sangBan.id))}
      </div>
      <div className="phg-ban" style={ban} aria-hidden="true">
        <img className="phg-ho" src={ho} style={oTranhHo(bk, kieu)} alt="" />
        <canvas ref={cvBan} className="phg-ho" width={NUOC_W} height={NUOC_H} style={oTranhHo(bk, kieu)} />
        <div className={`phg-thuyen ${buoi}${hoc ? ' di' : ''}`} style={{ left: `${tu + (toi - tu) * qua}%`, top: `${ty}%`, width: `${tw}%` }}>
          <i />
          <i />
        </div>
        {canhBan}
        {/* vịt thở: cắt đúng ô quanh con vịt từ cảnh (không nhân cả bức tranh, máy yếu sẽ khựng), phồng lên xẹp xuống rất nhẹ */}
        <div className="phg-tho" style={{ left: `${vitX - v.rx}%`, top: `${vitY - v.ry * 1.42}%`, width: `${v.rx * 2}%`, height: `${v.ry * 2}%`, transformOrigin: '50% 71%' }}>
          <div style={{ width: `${5000 / v.rx}%`, height: `${5000 / v.ry}%`, left: `${(-(vitX - v.rx) * 50) / v.rx}%`, top: `${(-(vitY - v.ry * 1.42) * 50) / v.ry}%` }}>{canhBan}</div>
        </div>
        {sang > 0 && <img key={sang} className="phg-loe" src={`/phong/${bk}-den0.webp`} alt="" />}
        <canvas ref={cvHoi} width={K.w / 2} height={K.h / 2} />
      </div>
      <div className="phg-bong" aria-hidden="true" />
      <div className="phg-ten" style={phong} inert={taiBan}>
        {ngoi.map((m, i) => {
          const c = cho[ghe[i]];
          if (!c) return null;
          return (
            <button key={m.id} type="button" className={'phg-ng' + (dangHoc(m, now) ? ' on' : '') + (m.me ? ' toi' : '') + (ghe[i] % 2 ? ' le' : '')} style={{ left: pt(c[0]), top: pt(c[1]) }} aria-label={`${m.me ? 'Bạn' : m.name}, ${chuTrangThai(m, now)}`} onClick={() => onNguoi(m.id)}>
              <HuyHieuTen ten={m.name} b={m.rank} />
              <b>{m.me ? 'Bạn' : m.name}</b>
              <span>{kieu === 'cao' ? chuNgan(m, now) : chuTrangThai(m, now)}</span>
            </button>
          );
        })}
        {moi &&
          MOI[kieu].map((g) => (
            <button key={g} type="button" className="phg-moi" style={{ left: pt(cho[g][0]), top: pt(cho[g][1]) }} onClick={onMoi}>
              + Mời bạn
            </button>
          ))}
      </div>
    </div>
  );
}
