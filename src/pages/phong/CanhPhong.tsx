import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useAnyDialogOpen } from '../../components/useDialogFocus';
import { HuyHieuTen } from '../../components/hang/HuyHieu';
import type { Canh } from '../../lib/canh';
import { useHieuUng } from '../../lib/mayYeu';
import { chuNgan, chuTrangThai, dangHoc, type ThanhVien } from '../../lib/phong';
import { taoCanh, type CanhVe, type VeCanh } from './canhGL';

type Kieu = 'rong' | 'cao';
/** x, y (đáy) của tên từng ghế trên máy tính, theo tỉ lệ cảnh */
const CHO_RONG = [0.098, 0.2128, 0.3277, 0.4426, 0.5574, 0.6723, 0.7872, 0.902].map((x) => [x, 0.7051] as const);
/** điện thoại: tên nằm trên cuốn sách của từng người */
const CHO_CAO = [[0.316, 0.82], [0.68, 0.82], [0.355, 0.703], [0.645, 0.703], [0.378, 0.627], [0.616, 0.627], [0.36, 0.568], [0.64, 0.568]] as const;
/** thứ tự ngồi: mình trước, rồi người vào trước ngồi giữa bàn */
const GHE_RONG = [3, 2, 5, 1, 6, 4, 0, 7];
const GHE_CAO = [0, 1, 2, 3, 4, 5, 6, 7];
/** hai chỗ mời bạn khi mới có một mình */
const MOI = { rong: [2], cao: [1] } as const;
const KHUNG = { rong: { w: 1600, h: 1000 }, cao: { w: 900, h: 1700 } } as const;
/** chỗ đặt tranh hồ sau khung cửa: x, y, rộng (theo cỡ cảnh gốc) */
const TRANH = { rong: [230, -89, 1408], cao: [100, 270, 1033], bngang: [172, -285, 1632], bdoc: [-55, 178, 1359] } as const;
const VAT = {
  rong: { coc: [0.6027, 0.6485], den: [0.3966, 0.5543], vit: [29.33, 70.64], rx: 5.72, ry: 12.33, thuyen: [15, 83, 39.4, 5.6], u: 0.42, tam: [0.44, 0.78] },
  cao: { coc: [0.6883, 0.6376], den: [0.3677, 0.5439], vit: [18.85, 70.28], rx: 16.37, ry: 11.69, thuyen: [7, 90, 44.9, 13], u: 0.74, tam: [0.32, 0.88] },
} as const;
const PHONG: Record<Canh, CanhVe['buoi']> = { dawn: 'ngay', day: 'ngay', sunset: 'chieu', night: 'dem', rain: 'mua' };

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

const oHo = (k: keyof typeof TRANH, kieu: Kieu) => {
  const [x, y, w] = TRANH[k];
  const K = KHUNG[kieu];
  return [x / K.w, y / K.h, w / K.w, (w * 0.625625) / K.h] as const;
};
const GHE = [0, 1, 2, 3, 4, 5, 6, 7];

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

  const taiBan = goc === 'ban';
  const ghe = kieu === 'rong' ? GHE_RONG : GHE_CAO;
  const cho = kieu === 'rong' ? CHO_RONG : CHO_CAO;
  const ngoi = useMemo(() => [...members.filter((m) => m.me), ...members.filter((m) => !m.me)], [members]);
  const den = (i: number) => `/phong/${kieu}-den${i}.webp`;
  const sangGhe = GHE.map((g) => ngoi.some((m, i) => ghe[i] === g && (m.me ? hoc : dangHoc(m, now))));

  /* cả căn phòng do card hình vẽ trong một khung; tranh tĩnh bên dưới chỉ để chờ, hoặc cho máy không vẽ được */
  const dong = useHieuUng() === 'full';
  const hopMo = useAnyDialogOpen();
  const oVe = useRef<HTMLDivElement>(null);
  const ve = useRef<VeCanh | null>(null);
  const [san, setSan] = useState(false);
  const [hong, setHong] = useState(false);
  const [tu, toi, ty, tw] = v.thuyen;
  const K = KHUNG[kieu];
  const canhVe: CanhVe = {
    W: co.W, H: co.H, ho, buoi, dem: canh !== 'day' && canh !== 'dawn', mep: kieu === 'cao', taiBan, hoc, sang: sangGhe,
    phong: { anh: `/phong/${kieu}-${buoi}.webp`, den: GHE.map(den), co: [K.w, K.h], khung: phong, tam: v.tam, ho: oHo(kieu, kieu) },
    ban: { anh: `/phong/${bk}-${buoi}.webp`, den: [`/phong/${bk}-den0.webp`], co: [K.w, K.h], khung: ban, tam: [0.5, 0.78], ho: oHo(bk, kieu) },
    vat: { coc: v.coc, den: v.den, vit: [v.vit[0], v.vit[1], v.rx, v.ry], thuyen: [tu + (toi - tu) * qua, ty, tw], u: v.u },
  };
  useEffect(() => {
    if (!oVe.current || hong) return;
    // khung vẽ mới cho mỗi lần dựng: khung đã hủy thì không xin lại bộ vẽ được
    const cv = oVe.current.appendChild(document.createElement('canvas'));
    const e = taoCanh(cv, dong, { san: () => setSan(true), hong: () => setHong(true) });
    if (!e) {
      cv.remove();
      return setHong(true);
    }
    ve.current = e;
    return () => {
      ve.current = null;
      setSan(false);
      e.huy();
      cv.remove();
    };
  }, [dong, hong]);
  // mỗi giây trang vẽ lại một lần vì đồng hồ; chỉ báo cho bộ vẽ khi cảnh đổi thật
  const khoa = JSON.stringify(canhVe);
  useEffect(() => ve.current?.dat(JSON.parse(khoa) as CanhVe), [khoa, dong, hong]);
  useEffect(() => ve.current?.nghi(hopMo), [hopMo, dong, hong]);
  const gheToi = ghe[0]!;
  useEffect(() => {
    if (!sang) return;
    ve.current?.loe(gheToi);
    ve.current?.loe(-1);
  }, [sang, gheToi]);
  const gheBan = ghe[ngoi.findIndex((m) => m.id === sangBan.id)] ?? 0;
  const lanLoe = useRef(0);
  useEffect(() => {
    if (sangBan.n === lanLoe.current) return;
    lanLoe.current = sangBan.n;
    ve.current?.loe(gheBan);
  }, [sangBan.n, gheBan]);

  return (
    <div ref={khung} className={`phg-canh ${kieu}${taiBan ? ' ngoi' : ''}`}>
      {!san && (
        <>
          <div className="phg-phong" style={phong} aria-hidden="true">
            <img className="phg-ho" src={ho} style={oTranhHo(kieu, kieu)} alt="" />
            <img src={canhVe.phong.anh} alt="" />
            {GHE.map((g) => sangGhe[g] && <img key={g} className="phg-sang" src={den(g)} alt="" />)}
          </div>
          <div className="phg-ban" style={ban} aria-hidden="true">
            <img className="phg-ho" src={ho} style={oTranhHo(bk, kieu)} alt="" />
            <img src={canhVe.ban.anh} alt="" />
            {hoc && <img className="phg-sang" src={canhVe.ban.den[0]} alt="" />}
          </div>
        </>
      )}
      <div ref={oVe} className={'phg-ve' + (san ? ' co' : '')} aria-hidden="true" />
      <div className="phg-bong" aria-hidden="true" />
      <div className="phg-ten" style={phong} inert={taiBan}>
        {ngoi.map((m, i) => {
          const c = cho[ghe[i]];
          if (!c) return null;
          return (
            <button key={m.id} type="button" className={'phg-ng' + (dangHoc(m, now) ? ' on' : '') + (m.me ? ' toi' : '') + (ghe[i] % 2 ? ' le' : '')} style={{ left: pt(c[0]), top: pt(c[1]) }} aria-label={`${m.me ? 'Bạn' : m.name}, ${chuTrangThai(m, now)}`} onClick={() => onNguoi(m.id)}>
              <HuyHieuTen ten={m.name} b={m.rank} anh={m.photo} />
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
