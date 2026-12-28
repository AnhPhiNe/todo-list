import { baiSau, baiTruoc, dungNhac, phatNhac, tuaNhac, useNhac } from './nhac';
import { Nhip, type NhacMay, type NutNhac } from './nhacApp';

/** Máy tự đếm giờ theo bài, nên chỉ báo lại vị trí khi lệch hơn mức này (tua, kẹt mạng). */
const LECH_MS = 2500;

function bam({ viec, vt }: NutNhac): void {
  if (viec === 'phat') phatNhac();
  else if (viec === 'dung') dungNhac();
  else if (viec === 'sau') baiSau();
  else if (viec === 'truoc') baiTruoc();
  else if (viec === 'tua' && typeof vt === 'number') tuaNhac(vt, true);
}

/** Nối trình phát nhạc với bộ điều khiển của Android. APK 2.7 trở xuống chưa có hàm này thì thôi, nhạc vẫn phát như cũ. */
export function noiNhacMay(): () => void {
  let gui: NhacMay | null = null;
  let luc = 0;
  let coHam = true;
  const dua = (n: NhacMay | null) => {
    gui = n;
    luc = Date.now();
    void Nhip.datNhac({ nhac: n }).catch(() => {
      coHam = false;
    });
  };
  const xem = () => {
    if (!coHam) return;
    const s = useNhac.getState();
    // khung nhạc chưa mở hoặc đã đóng vì lỗi
    if (!s.phat && !s.cho && !s.san) {
      if (gui) dua(null);
      return;
    }
    const b = s.bai[s.i];
    const n: NhacMay = { phat: s.phat, cho: s.cho, ten: b.ten, ai: b.ai, vt: Math.round(s.vt), dai: b.dai };
    const doi = !gui || gui.phat !== n.phat || gui.cho !== n.cho || gui.ten !== n.ten || gui.ai !== n.ai || gui.dai !== n.dai;
    const doan = gui ? gui.vt + (gui.phat && !gui.cho ? Date.now() - luc : 0) : 0;
    if (doi || Math.abs(doan - n.vt) > LECH_MS) dua(n);
  };
  xem();
  const bo = useNhac.subscribe(xem);
  const nghe = Nhip.addListener('nutNhac', bam);
  return () => {
    bo();
    void nghe.then((h) => h.remove());
  };
}
