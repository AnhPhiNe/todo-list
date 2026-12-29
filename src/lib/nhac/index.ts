import { create } from 'zustand';
import { BAI_DAU, DS_API, DS_BAI, type Bai } from './danhSach';
import { AM_EVENT, NHAC_EVENT } from './suKien';

/**
 * Nhạc nền phát từ SoundCloud. Khung phát là một iframe ẩn gắn ngoài React nên đổi trang nhạc vẫn chạy.
 * Nói chuyện với khung bằng postMessage theo đúng giao thức của SoundCloud Widget, không nạp mã của họ vào Nhịp.
 * Mặc định nhạc tự phát ở Hôm nay (ngheTiep); đã bấm dừng thì lần sau không tự phát và không gọi gì tới SoundCloud. Lựa chọn lưu trên máy này (localStorage), không thuộc dữ liệu đồng bộ.
 */
const GOC = 'https://w.soundcloud.com';
export const NHAC_KEY = 'nhip-nhac';
/** đã hỏi "nghe nhạc không" trên máy này (màn Chào hoặc lời mời ở Hôm nay) */
export const HOI_KEY = 'nhip-nhac-hoi';

const MO_MS = 12_000;
const KET_MS = 7_000;

interface TrangThai {
  bai: readonly Bai[];
  i: number;
  /** đang phát thật */
  phat: boolean;
  /** đang mở hoặc đang đổi bài */
  cho: boolean;
  /** khung đã sẵn sàng, tua được */
  san: boolean;
  /** vị trí trong bài, mili giây */
  vt: number;
  tron: boolean;
  lap: boolean;
  vol: number;
  loi: string;
  /** các bài vừa không phát được */
  hong: readonly number[];
}

interface Luu { id?: number; vt?: number; tron?: boolean; lap?: boolean; vol?: number; /** lần trước còn đang nghe */ bat?: boolean; /** 2: ghi từ khi nhạc tự phát ở Hôm nay; bản ghi cũ hơn chỉ giữ âm lượng, trộn, lặp */ v?: number }
function doc(): Luu {
  try {
    const o: unknown = JSON.parse(localStorage.getItem(NHAC_KEY) ?? 'null');
    if (!o || typeof o !== 'object') return {};
    const l = o as Luu;
    return l.v === 2 ? l : { tron: l.tron, lap: l.lap, vol: l.vol };
  } catch {
    return {};
  }
}
const so = (v: unknown, tu: number, den: number, macDinh: number) => (typeof v === 'number' && v >= tu && v <= den ? v : macDinh);

function banDau(): TrangThai {
  const l = doc();
  const cu = DS_BAI.findIndex((b) => b.id === l.id);
  const i = cu >= 0 ? cu : Math.max(0, DS_BAI.findIndex((b) => b.id === BAI_DAU));
  const dai = DS_BAI[i].dai;
  const vt = cu >= 0 ? so(l.vt, 0, 1e9, 0) : 0;
  return {
    bai: DS_BAI, i, phat: false, cho: false, san: false,
    vt: dai ? Math.min(vt, Math.max(0, dai - 15_000)) : 0,
    tron: l.tron === true, lap: l.lap === true, vol: so(l.vol, 0, 100, 40), loi: '', hong: [],
  };
}

export const useNhac = create<TrangThai>(banDau);
const { getState: g, setState: dat } = useNhac;

let khung: HTMLIFrameElement | null = null;
let kenh: BroadcastChannel | null = null;
/** bật từ màn Chào hoặc nghe tiếp: không mở được thì im lặng bỏ qua, không báo lỗi */
let im = false;
/** đã có tiếng ít nhất một lần kể từ khi mở khung */
let daPhat = false;
/** vị trí cần tua tới khi bài chạy */
let tu = 0;
let toDan = false;
let keo = false;
let hongLien = 0;
let bat = doc().bat !== false;
let daNghe: number[] = [];
let luuLuc = 0;
let ghiTen: (() => void) | null = null;
let henMo: number | undefined;
let henKet: number | undefined;
let henThu: number | undefined;
let henVol: number | undefined;
/** nhạc đang tạm lặng vì hết phiên tập trung */
let lang = false;

function luu() {
  const s = g();
  try {
    localStorage.setItem(NHAC_KEY, JSON.stringify({ id: s.bai[s.i].id, vt: Math.round(s.vt), tron: s.tron, lap: s.lap, vol: s.vol, bat, v: 2 } satisfies Luu));
  } catch {
    /* bộ nhớ bị chặn: bỏ qua */
  }
}

const goi = (method: string, value?: unknown) => khung?.contentWindow?.postMessage(JSON.stringify({ method, value }), GOC);

/** Đổi âm lượng từ từ. iPhone không cho chỉnh âm lượng khung nhúng, khi đó nhạc chỉ bật hoặc dừng ngay. */
function volDan(tuMuc: number, den: () => number, ms: number, xong?: () => void) {
  window.clearInterval(henVol);
  const buoc = Math.max(1, Math.round(ms / 200));
  let k = 0;
  henVol = window.setInterval(() => {
    k++;
    goi('setVolume', tuMuc + ((den() - tuMuc) * k) / buoc);
    if (k >= buoc) {
      window.clearInterval(henVol);
      xong?.();
    }
  }, 200);
}

const hienKhung = (hien: boolean) => khung?.parentElement?.classList.toggle('hien', hien);

function dongKhung() {
  for (const h of [henMo, henKet, henThu]) window.clearTimeout(h);
  window.clearInterval(henVol);
  window.removeEventListener('message', nhan);
  khung?.parentElement?.remove();
  khung = null;
  daPhat = toDan = lang = false;
  ghiTen = null;
}

function hongMang() {
  const lang2 = im;
  dongKhung();
  im = false;
  dat({ phat: false, cho: false, san: false, loi: lang2 ? '' : 'Chưa mở được nhạc. Bạn kiểm tra mạng rồi bấm phát lại nhé.' });
}

/** Tên đã chép sẵn thì giữ nguyên, để tên bài không đổi chữ giữa chừng khi khung vừa mở. */
const tenSan = new Map(DS_BAI.map((b) => [b.id, b.ten]));

/** Danh sách thật từ SoundCloud. Lúc đầu nhiều bài chỉ có mã, tên tới sau vài giây. */
function nhanDs(ds: unknown) {
  if (!Array.isArray(ds) || !ds.length) return;
  const s = g();
  const biet = new Map([...DS_BAI, ...s.bai].map((b) => [b.id, b]));
  const bai: Bai[] = [];
  for (const x of ds as { id?: unknown; title?: unknown; duration?: unknown; permalink_url?: unknown; user?: { username?: unknown } }[]) {
    if (typeof x?.id !== 'number') return;
    const cu = biet.get(x.id);
    bai.push(
      typeof x.title === 'string' && x.title
        ? {
            id: x.id,
            ten: tenSan.get(x.id) ?? x.title.replace(/\s+/g, ' ').trim(),
            ai: typeof x.user?.username === 'string' ? x.user.username : (cu?.ai ?? ''),
            dai: typeof x.duration === 'number' ? x.duration : (cu?.dai ?? 0),
            link: typeof x.permalink_url === 'string' && x.permalink_url.startsWith('https://soundcloud.com/') ? x.permalink_url : (cu?.link ?? ''),
          }
        : (cu ?? { id: x.id, ten: 'Đang tải tên bài…', ai: '', dai: 0, link: '' }),
    );
  }
  const dangO = s.bai[s.i].id;
  const i = bai.findIndex((b) => b.id === dangO);
  if (i !== s.i) daNghe = [];
  dat(i >= 0 ? { bai, i } : { bai, i: 0, vt: 0 });
  if (i < 0) tu = 0;
}

function nhan(e: MessageEvent) {
  if (!khung || e.origin !== GOC || e.source !== khung.contentWindow || typeof e.data !== 'string') return;
  let m: { method?: string; value?: unknown };
  try {
    m = JSON.parse(e.data);
  } catch {
    return;
  }
  const s = g();
  switch (m.method) {
    case 'ready': {
      if (s.san) return;
      window.clearTimeout(henMo);
      for (const ten of ['play', 'playProgress', 'pause', 'finish', 'error']) goi('addEventListener', ten);
      goi('setVolume', toDan ? 0 : s.vol);
      dat({ san: true });
      // đợi biết thứ tự bài thật rồi mới phát; không thấy trả lời thì cứ phát theo danh sách chép sẵn
      const chay = () => {
        ghiTen = null;
        window.clearTimeout(henMo);
        phatBai(g().i, true);
      };
      ghiTen = chay;
      henMo = window.setTimeout(chay, 1500);
      goi('getSounds');
      return;
    }
    case 'getSounds':
      nhanDs(m.value);
      ghiTen?.();
      return;
    case 'play':
      if (!lang) dat({ phat: true });
      if (!g().bai[g().i].link || g().bai.some((b) => !b.ai)) window.setTimeout(() => goi('getSounds'), 4000);
      return;
    case 'playProgress':
      return tienDo((m.value ?? {}) as { soundId?: number; currentPosition?: number });
    case 'pause':
      dat({ phat: false });
      return luu();
    case 'finish':
      tu = 0;
      dat({ vt: 0 });
      return phatBai(s.lap ? s.i : keTiep());
    case 'error':
      if (s.san) boQua();
      else hongMang();
  }
}

function tienDo(v: { soundId?: number; currentPosition?: number }) {
  const s = g();
  if (v.soundId !== undefined && v.soundId !== s.bai[s.i].id) {
    if (s.cho) return; // tiếng của bài cũ còn sót lại
    const i = s.bai.findIndex((b) => b.id === v.soundId);
    if (i >= 0) dat({ i });
  }
  if (!v.currentPosition || v.currentPosition <= 0) return;
  if (tu) {
    goi('seekTo', tu);
    tu = 0;
    return;
  }
  if (g().cho || !daPhat) {
    daPhat = true;
    im = false;
    hongLien = 0;
    window.clearTimeout(henKet);
    window.clearTimeout(henThu);
    hienKhung(false);
    const id = g().bai[g().i].id;
    dat((x) => ({ cho: false, phat: true, loi: '', hong: x.hong.filter((h) => h !== id) }));
    if (toDan) {
      toDan = false;
      volDan(0, () => g().vol, 5000);
    }
  }
  if (!keo) dat({ vt: v.currentPosition });
  if (Date.now() - luuLuc > 3000) {
    luuLuc = Date.now();
    luu();
  }
}

function boQua() {
  const s = g();
  window.clearTimeout(henKet);
  dat({ hong: [...new Set([...s.hong, s.bai[s.i].id])] });
  if (++hongLien < 3) return phatBai(keTiep());
  hongLien = 0;
  goi('pause');
  window.clearTimeout(henThu);
  dat({ cho: false, phat: false, loi: im ? '' : 'Mấy bài này đang không phát được. Bạn chọn bài khác nhé.' });
  im = false;
}

/** Quá lâu chưa có tiếng: lần đầu nhiều khả năng do trình duyệt chặn tự phát, nên đưa khung SoundCloud ra cho người dùng chạm một lần. */
function canhKet() {
  window.clearTimeout(henKet);
  henKet = window.setTimeout(() => {
    if (!khung) return;
    if (daPhat) return boQua();
    window.clearTimeout(henThu);
    if (im) return hongMang();
    hienKhung(true);
    dat({ cho: false, loi: 'Trình duyệt cần bạn chạm nút phát trong khung SoundCloud một lần.' });
  }, KET_MS);
}

function keTiep(): number {
  const { bai, i, tron, hong } = g();
  if (!tron) return (i + 1) % bai.length;
  daNghe.push(i);
  let con = bai.map((_, n) => n).filter((n) => !daNghe.includes(n) && !hong.includes(bai[n].id));
  if (!con.length) {
    daNghe = [i];
    con = bai.map((_, n) => n).filter((n) => n !== i);
  }
  return con[Math.floor(Math.random() * con.length)] ?? i;
}

function moKhung() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return hongMang();
  dat({ cho: true, loi: '' });
  const hop = document.createElement('div');
  hop.className = 'nhac-khung';
  const f = document.createElement('iframe');
  f.allow = 'autoplay; encrypted-media';
  f.title = 'Trình phát SoundCloud';
  f.tabIndex = -1;
  f.src = `${GOC}/player/?${new URLSearchParams({ url: DS_API, auto_play: 'false', show_artwork: 'false', hide_related: 'true', show_comments: 'false', show_teaser: 'false' })}`;
  hop.append(f);
  khung = f;
  window.addEventListener('message', nhan);
  document.body.append(hop);
  henMo = window.setTimeout(hongMang, MO_MS);
}

/** Phát bài thứ n. `giu`: giữ vị trí đang nghe dở. */
function phatBai(n: number, giu = false) {
  const s = g();
  tu = giu ? s.vt : 0;
  lang = false;
  bat = true;
  dat({ i: n, vt: tu, loi: '', cho: true });
  luu();
  window.dispatchEvent(new Event(NHAC_EVENT));
  kenh ??= moKenh();
  kenh?.postMessage('phat');
  if (!khung) return moKhung();
  if (!g().san) return;
  const lenh = () => {
    goi('skip', n);
    goi('play');
  };
  lenh();
  // bài ở xa cuối danh sách có khi chưa nhận lệnh đầu: nhắc lại tối đa hai lần
  window.clearTimeout(henThu);
  const thu = (k: number) => {
    henThu = window.setTimeout(() => {
      if (!g().cho || g().i !== n || !k) return;
      lenh();
      thu(k - 1);
    }, 2000);
  };
  thu(2);
  canhKet();
}

/** Mở Nhịp ở hai tab thì chỉ một tab có nhạc. */
function moKenh(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  const k = new BroadcastChannel(NHAC_KEY);
  k.onmessage = () => ngung();
  return k;
}

/** Dừng tiếng nhưng không đổi lựa chọn "lần sau nghe tiếp". */
function ngung() {
  if (!khung) return;
  window.clearTimeout(henThu);
  window.clearTimeout(henKet);
  window.clearInterval(henVol);
  lang = false;
  if (!daPhat) {
    im = true; // chưa kịp có tiếng: bỏ hẳn, không báo lỗi
    return hongMang();
  }
  goi('pause');
  goi('setVolume', g().vol);
  dat({ phat: false, cho: false });
}

export function phatNhac(tuyChon: { im?: boolean; dan?: boolean } = {}): void {
  const s = g();
  if (s.phat || s.cho) return;
  if (!khung) {
    im = tuyChon.im === true;
    toDan = tuyChon.dan === true;
    return phatBai(s.i, true);
  }
  if (!daPhat || s.hong.includes(s.bai[s.i].id)) return phatBai(s.i, true);
  lang = false;
  bat = true;
  goi('setVolume', s.vol);
  goi('play');
  window.dispatchEvent(new Event(NHAC_EVENT));
  kenh?.postMessage('phat');
}
export function dungNhac(): void {
  bat = false;
  ngung();
  luu();
}
export function chonBai(n: number): void {
  const s = g();
  if (n === s.i && s.phat) return dungNhac();
  if (n === s.i && !s.cho) return phatNhac();
  phatBai(n);
}
export const baiSau = (): void => phatBai(keTiep());
export function baiTruoc(): void {
  const s = g();
  if (s.vt > 4000 && s.san) {
    goi('seekTo', 0);
    dat({ vt: 0 });
    return;
  }
  phatBai(s.tron && daNghe.length ? daNghe.pop()! : (s.i - 1 + s.bai.length) % s.bai.length);
}
/** Kéo thanh thời gian: `xong` là đã thả tay. */
export function tuaNhac(vt: number, xong: boolean): void {
  keo = !xong;
  dat({ vt });
  if (xong) goi('seekTo', vt);
}
export function doiTron(): void {
  daNghe = [];
  dat((s) => ({ tron: !s.tron }));
  luu();
}
export function doiLap(): void {
  dat((s) => ({ lap: !s.lap }));
  luu();
}
export function datVol(vol: number): void {
  window.clearInterval(henVol);
  dat({ vol });
  goi('setVolume', vol);
  luu();
}

/** Hết phiên tập trung thì nhạc nhỏ dần rồi nghỉ; vào phiên mới thì phát lại. Người dùng tự bấm phát hay dừng giữa chừng thì theo người dùng. */
export function langNhac(yen: boolean): void {
  if (yen) {
    if (!g().phat || lang) return;
    volDan(g().vol, () => 0, 3000, () => {
      lang = true;
      goi('pause');
    });
  } else if (lang) {
    lang = false;
    goi('setVolume', 0);
    goi('play');
    volDan(0, () => g().vol, 3000);
  } else if (g().phat) {
    window.clearInterval(henVol);
    goi('setVolume', g().vol);
  }
}

export { AM_EVENT, NHAC_EVENT };

export function daHoiNhac(): boolean {
  try {
    return localStorage.getItem(HOI_KEY) === '1';
  } catch {
    return true;
  }
}
export function ghiDaHoi(): void {
  try {
    localStorage.setItem(HOI_KEY, '1');
  } catch {
    /* bỏ qua */
  }
}

/** Đang ở trang Hôm nay và đã qua màn Chào. */
function oHomNay(): boolean {
  try {
    return /^\/(hom-nay\/?)?$/.test(location.pathname) && localStorage.getItem('nhip-welcomed') === '1';
  } catch {
    return false;
  }
}

/**
 * Nhạc tự phát ở Hôm nay. Trong app Android phát được ngay khi mở (`moXong` gọi lại lúc cảnh mở xong); trình duyệt thì chặn tiếng
 * tới khi người dùng chạm, nên phát ở cú chạm hoặc phím đầu tiên. Đang nghe dở từ lần trước thì trang nào cũng nghe tiếp.
 * Lần trước đã bấm dừng thì thôi. Trả về hàm gỡ.
 */
export function ngheTiep(moXong?: (f: () => void) => () => void): () => void {
  const dangDo = doc().bat === true;
  const duoc = () => bat && !khung && (dangDo || oHomNay());
  const tuPhat = () => {
    ghiDaHoi(); // đã có nhạc thì không mời nữa
    phatNhac({ im: true, dan: true });
  };
  const am = () => ngung();
  window.addEventListener(AM_EVENT, am);
  const cat = () => khung && luu();
  window.addEventListener('pagehide', cat);
  const loai = ['pointerup', 'keydown'] as const;
  const go = () => loai.forEach((t) => document.removeEventListener(t, cham, true));
  const cham = (e: Event) => {
    if ((e.target as Element | null)?.closest?.('[data-am-thanh]')) return go();
    if (e instanceof KeyboardEvent && ['Escape', 'Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
    if (bat && !khung && !duoc()) return; // chưa tới Hôm nay: đợi cú chạm sau
    go();
    if (duoc()) tuPhat();
  };
  const thoi = moXong?.(() => {
    if (document.visibilityState === 'visible' && duoc()) tuPhat();
  });
  if (bat) loai.forEach((t) => document.addEventListener(t, cham, true));
  return () => {
    go();
    thoi?.();
    window.removeEventListener(AM_EVENT, am);
    window.removeEventListener('pagehide', cat);
  };
}

/** chỉ cho test */
export function __datLaiNhac(): void {
  dongKhung();
  im = keo = false;
  tu = hongLien = luuLuc = 0;
  daNghe = [];
  bat = doc().bat !== false;
  dat(banDau(), true);
}
