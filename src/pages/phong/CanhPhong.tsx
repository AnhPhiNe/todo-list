import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Icon } from '../../components/Icon';
import { useAnyDialogOpen } from '../../components/useDialogFocus';
import { HuyHieuTen } from '../../components/hang/HuyHieu';
import type { Canh } from '../../lib/canh';
import { useHieuUng } from '../../lib/mayYeu';
import { chuTrangThai, dangHoc, tenGon, type ThanhVien } from '../../lib/phong';
import { boCuc, choNgoi, dauNguoi, type BoCuc } from './boCuc';
import { giuaGhe, muonCanh, type CanhVe, type NguoiVe, type VeCanh } from './canhGL';
import type { Dang } from './nhanVatGL';
import { bayGiay } from './mayBay';
import { dangVao, vaoXong } from './moCua';

type Kieu = 'rong' | 'cao';
/** Góc bàn của mình: hai tranh ngang và dọc */
const KHUNG = { rong: { w: 1600, h: 1000 }, cao: { w: 900, h: 1700 } } as const;
/** chỗ đặt tranh hồ sau khung cửa: x, y, rộng (theo cỡ cảnh gốc) */
const TRANH = { phong: [230, -89, 1408, 1600, 1000], bngang: [172, -285, 1632, 1600, 1000], bdoc: [-55, 178, 1359, 900, 1700] } as const;
const VAT = {
  rong: { coc: [0.6027, 0.6485], den: [0.3966, 0.5543], vit: [29.33, 70.64], rx: 5.72, ry: 12.33, thuyen: [15, 83, 39.4, 5.6], u: 0.42 },
  cao: { coc: [0.6883, 0.6376], den: [0.3677, 0.5439], vit: [18.85, 70.28], rx: 16.37, ry: 11.69, thuyen: [7, 90, 44.9, 13], u: 0.74 },
} as const;
export const BUOI: Record<Canh, CanhVe['buoi']> = { dawn: 'ngay', day: 'ngay', sunset: 'chieu', night: 'dem', rain: 'mua', snow: 'mua' };

/** Góc bàn phủ kín màn, canh sao cho mặt bàn nằm trên cụm nút ở đáy. */
function khungBan(W: number, H: number) {
  const kieu: Kieu = W / H > 1.05 ? 'rong' : 'cao';
  const K = KHUNG[kieu];
  const s = Math.max(W / K.w, H / K.h);
  const [w, h] = [K.w * s, K.h * s];
  const y = H - 196 - (kieu === 'rong' ? 0.76 : 0.75) * h;
  return { kieu, khung: { width: w, height: h, left: (W - w) / 2, top: Math.min(0, kieu === 'rong' ? Math.max(H - h, y) : y) } };
}

const pt = (v: number) => `${v * 100}%`;
const oHo = (k: keyof typeof TRANH) => {
  const [x, y, w, W, H] = TRANH[k];
  return [x / W, y / H, w / W, (w * 0.625625) / H] as const;
};
const kieuHo = (k: keyof typeof TRANH): CSSProperties => {
  const [x, y, w, h] = oHo(k);
  return { left: pt(x), top: pt(y), width: pt(w), height: pt(h) };
};
const GHE = [0, 1, 2, 3, 4, 5, 6, 7];

/** Máy bay giấy từ người này sang người kia; `chu` là lời ghi trên tờ giấy khi tới nơi. */
export interface Bay {
  tu?: string;
  den: string;
  chu?: string;
}

export interface CanhPhongProps {
  canh: Canh;
  members: ThanhVien[];
  now: number;
  /** nhìn từ bàn của mình hay nhìn cả phòng */
  goc?: 'ban' | 'phong';
  /** đèn của mình đang sáng (đang học) */
  hoc?: boolean;
  /** 0..1 thuyền ngoài cửa sổ đã đi tới đâu */
  qua?: number;
  /** số bóng đèn sáng trên dây */
  bong?: number;
  /** những ai đang vẫy tay: rủ nhau, vừa vào cùng */
  vay?: ReadonlySet<string>;
  /** những ai nhảy lên mừng; mỗi mảng mới là một lần */
  mung?: readonly string[] | null;
  /** mỗi vật mới là một chuyến bay */
  bay?: Bay | null;
  /** hiện nút mời bạn ở ghế bên cạnh */
  moi?: boolean;
  /** dòng chữ dưới tên mình */
  chuToi?: string;
  /** màu tường, chỉ thư viện 3D dùng */
  son?: string;
  /** chạm vào mình thì đổi nhân vật */
  doiDuoc?: boolean;
  /** chữ trên thẻ giấy và số quyển sách đã học xong hôm nay, chỉ bàn mình 3D dùng */
  the?: string;
  sach?: number;
  onNguoi?: (id: string) => void;
  onMoi?: () => void;
}

const KHONG_AI: ReadonlySet<string> = new Set();
const dangCua = (m: ThanhVien, now: number, vay: ReadonlySet<string>, hocToi: boolean): Dang => {
  if (vay.has(m.id)) return 'vay';
  if (m.me ? hocToi : dangHoc(m, now)) return 'doc';
  if (m.state === 'break' && (m.het === null || m.het > now)) return 'nghi';
  return m.me ? 'dung' : 'lim';
};

/** Bên trong căn nhà gỗ: cả phòng ngồi sau bàn, và góc bàn của mình; chuyển qua lại như bước tới bàn. */
export function CanhPhong({ canh, members, now, goc = 'phong', hoc = false, qua = 0, bong = 0, vay = KHONG_AI, mung, bay, moi, chuToi, doiDuoc, onNguoi, onMoi }: CanhPhongProps) {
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
  const b: BoCuc = useMemo(() => boCuc(co.W || 1, co.H || 1), [co]);
  const { kieu, khung: ban } = khungBan(co.W || 1, co.H || 1);
  const bk = kieu === 'rong' ? 'bngang' : 'bdoc';
  const buoi = BUOI[canh];
  const ho = `/canh/${canh}-1600.webp`;
  const v = VAT[kieu];
  const phong = { left: b.x, top: b.y, width: 1600 * b.s, height: 1000 * b.s };

  const taiBan = goc === 'ban';
  /** Màn dọc cao hơn tranh: sàn phải tan vào nền trước mép này, kẻo thấy một vệt cắt ngang. */
  const day = Math.min(co.H, b.y + (1000 + b.cach) * b.s, ban.top + ban.height * 0.9);
  const tenCa = members.map((m) => m.name);
  const ngoi = useMemo(() => [...members.filter((m) => m.me), ...members.filter((m) => !m.me)].slice(0, 8), [members]);
  const den = (g: number) => `/phong/rong-den${g}.webp`;
  const nguoi: NguoiVe[] = ngoi.map((m, i) => ({ id: m.id, nv: m.nv, ...choNgoi(b, i), dang: dangCua(m, now, vay, hoc), hoc: m.me ? hoc : dangHoc(m, now) }));

  /* cả căn phòng do card hình vẽ trong một khung; tranh tĩnh bên dưới chỉ để chờ, hoặc cho máy không vẽ được */
  const dong = useHieuUng() === 'full';
  const hopMo = useAnyDialogOpen();
  const oVe = useRef<HTMLDivElement>(null);
  const oBay = useRef<HTMLDivElement>(null);
  const ve = useRef<VeCanh | null>(null);
  const [san, setSan] = useState(false);
  const [hong, setHong] = useState(false);
  const [tu, toi, ty, tw] = v.thuyen;
  const K = KHUNG[kieu];
  const toiNgoi = choNgoi(b, 0);
  const canhVe: CanhVe = {
    W: co.W, H: co.H, ho, buoi, dem: canh !== 'day' && canh !== 'dawn', mep: kieu === 'cao', taiBan, hoc,
    phong: {
      anh: `/phong/rong-${buoi}.webp`, den: GHE.map(den), co: [1600, 1000], khung: phong, ho: oHo('phong'),
      tam: [giuaGhe(toiNgoi.g) / 1600, (toiNgoi.h * b.cach + 620) / 1000],
      mat: `/phong/ban-${buoi}.webp`, nguoi, cach: b.cach, bong,
    },
    ban: { anh: `/phong/${bk}-${buoi}.webp`, den: [`/phong/${bk}-den0.webp`], co: [K.w, K.h], khung: ban, tam: [0.5, 0.78], ho: oHo(bk) },
    vat: { coc: v.coc, den: v.den, vit: [v.vit[0], v.vit[1], v.rx, v.ry], thuyen: [tu + (toi - tu) * qua, ty, tw], u: v.u },
  };
  useEffect(() => {
    if (!oVe.current || hong) return;
    const m = muonCanh(oVe.current, dong, { san: () => setSan(true), hong: () => setHong(true) });
    if (!m) return setHong(true);
    ve.current = m.e;
    return () => {
      ve.current = null;
      setSan(false);
      m.tra();
    };
  }, [dong, hong]);
  // mỗi giây trang vẽ lại một lần vì đồng hồ; chỉ báo cho bộ vẽ khi cảnh đổi thật
  const khoa = JSON.stringify(canhVe);
  const toiId = ngoi.find((m) => m.me)?.id;
  useEffect(() => ve.current?.dat(JSON.parse(khoa) as CanhVe, dangVao() ? toiId : undefined), [khoa, dong, hong, toiId]);
  // hình bước vào phòng chỉ tan khi phòng thật đã vẽ đủ người, kẻo thấy phòng trống rồi người mới hiện
  const coNguoi = members.length > 0;
  useEffect(() => {
    if (!coNguoi || !dangVao()) return;
    if (hong) return vaoXong();
    let id = 0;
    const xem = () => {
      if (ve.current?.du(toiId)) return vaoXong();
      id = requestAnimationFrame(xem);
    };
    xem();
    return () => cancelAnimationFrame(id);
  }, [coNguoi, hong, dong, toiId]);
  useEffect(() => mung?.forEach((id) => ve.current?.mung(id)), [mung]);
  useEffect(() => ve.current?.nghi(hopMo), [hopMo, dong, hong]);

  // máy bay giấy: chỉ bay một lần cho mỗi chuyến, dù bố cục đổi giữa chừng
  const cho = useRef({ b, ngoi, taiBan });
  cho.current = { b, ngoi, taiBan };
  const bayCu = useRef(bay);
  useEffect(() => {
    if (!bay || bay === bayCu.current) return;
    bayCu.current = bay;
    const c = cho.current;
    const viTri = (id?: string) => c.ngoi.findIndex((m) => m.id === id);
    const den_ = viTri(bay.den);
    const toiNoi = () => {
      ve.current?.loe(bay.den);
      ve.current?.nay(bay.den);
      if (c.ngoi[den_]?.me) ve.current?.loe();
    };
    if (den_ < 0 || c.taiBan || !oBay.current) return toiNoi();
    const tu_ = viTri(bay.tu);
    const dich = dauNguoi(c.b, den_);
    // không biết ai gửi (phòng mở) thì bay vào từ mép màn
    const nguon = tu_ < 0 ? ([dich[0] < c.b.W / 2 ? c.b.W + 30 : -30, dich[1] - 90] as const) : dauNguoi(c.b, tu_);
    void bayGiay(oBay.current, nguon, dich, c.b, bay.chu, toiNoi);
  }, [bay]);

  const rongTen = giuaGhe(1) - giuaGhe(0);
  const caoTen = Math.max(44, 260 * b.s);
  const oTen = (i: number, y: number): CSSProperties => {
    const { h, g } = choNgoi(b, i);
    return { left: b.x + giuaGhe(g) * b.s, top: b.y + (h * b.cach + y) * b.s };
  };
  return (
    <div ref={khung} className={`phg-canh${taiBan ? ' ngoi' : ''}`}>
      {!san && (
        <>
          <div className="phg-phong" style={phong} aria-hidden="true">
            <img className="phg-ho" src={ho} style={kieuHo('phong')} alt="" />
            <img src={canhVe.phong.anh} alt="" />
            {nguoi.map((n) => n.dang === 'doc' && !n.h && <img key={n.g} className="phg-sang" src={den(n.g)} alt="" />)}
          </div>
          <div className={'phg-ban' + (kieu === 'cao' ? ' cao' : '')} style={ban} aria-hidden="true">
            <img className="phg-ho" src={ho} style={kieuHo(bk)} alt="" />
            <img src={canhVe.ban.anh} alt="" />
            {hoc && <img className="phg-sang" src={canhVe.ban.den[0]} alt="" />}
          </div>
        </>
      )}
      <div ref={oVe} className={'phg-ve' + (san ? ' co' : '')} aria-hidden="true" />
      <div className="phg-bong" style={{ '--day': `${Math.round(day)}px` } as CSSProperties} aria-hidden="true" />
      <div className="phg-ten" inert={taiBan}>
        {ngoi.map((m, i) => {
          const chu = m.me && chuToi ? chuToi : chuTrangThai(m, now);
          return (
            <button key={m.id} type="button" className={'phg-ng' + ((m.me ? hoc : dangHoc(m, now)) ? ' on' : '') + (m.me ? ' toi' : '')} style={{ ...oTen(i, b.doc ? 752 : 744), width: rongTen * b.s - 6, height: caoTen, marginTop: -caoTen }} aria-label={`${m.me ? 'Bạn' : m.name}, ${chu}`} onPointerEnter={(e) => e.pointerType === 'mouse' && ve.current?.nay(m.id)} onPointerDown={(e) => e.pointerType !== 'mouse' && ve.current?.nay(m.id)} onClick={() => onNguoi?.(m.id)}>
              {hong && <HuyHieuTen ten={m.name} b={m.rank} anh={m.photo} />}
              <b>{m.me ? 'Bạn' : tenGon(m.name, tenCa)}</b>
              {/* màn rất hẹp thì bỏ chữ "còn" cho khỏi đè sang người bên cạnh */}
              <span>{m.me && doiDuoc ? <u>{chu}</u> : chu.startsWith('còn ') ? <><i>còn </i>{chu.slice(4)}</> : chu}</span>
            </button>
          );
        })}
        {moi && (
          <button type="button" className="phg-moi" style={oTen(1, 578)} aria-label="Mời bạn" title="Mời bạn" onClick={onMoi}>
            <Icon name="plus" />
          </button>
        )}
      </div>
      <div ref={oBay} className="phg-bay" aria-hidden="true" />
    </div>
  );
}
