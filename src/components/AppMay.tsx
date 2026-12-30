import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { App as MayApp } from '@capacitor/app';
import { khoiDongBan, quayLai } from '../lib/banMoi';
import { bangMay } from '../lib/bangMay';
import { canExtend, dayStats, isInGrace, isOvertime, type FocusRun } from '../lib/focus';
import { greetingName } from '../lib/greetingName';
import { docGio, HANG, hangBat, hangCua, PHIEN_TOI_THIEU, phutHang, viTri } from '../lib/hang';
import { noiNhacMay } from '../lib/nhacMay';
import { noiTroLyMay } from '../lib/troLyMay';
import { docQuyen, henNhac, Nhip, type PhienMay } from '../lib/nhacApp';
import { khoiDongKin, useKin } from '../lib/nhacKin';
import { datQuyenApp, notifyPermission } from '../lib/notify';
import { duongTrongApp } from '../lib/linkApp';
import { supabase } from '../lib/supabase';
import { toIso, today } from '../lib/time';
import { apDung, khoNay, nhan } from '../lib/viecNgoai';
import { useAuth } from '../store/auth';
import { loadRun, RUN_EVENT, RUN_KEY } from '../store/focus';
import { khoaHen, moiNhac, usePhong } from '../store/phong';
import { useStore } from '../store/store';
import { workspaceKey } from '../store/workspace';
import { BaoApkMoi } from './BanApp';
import { useCloudLoading } from './CloudGate';
import { XinSang } from './XinSang';

/** Đổi nhiều thứ liền nhau thì gộp một lần hẹn; rời app thì hẹn ngay vì app có thể bị tắt. */
const GOP_MS = 1500;

const HOI_KEY = 'nhip-app-hoi-thong-bao';
/** Lần đầu bấm Bắt đầu tập trung thì hỏi quyền thông báo, vì đồng hồ trên màn hình khóa cần quyền này. Chỉ hỏi một lần. */
async function xinMotLan(): Promise<void> {
  if (localStorage.getItem(HOI_KEY) || notifyPermission() !== 'default') return;
  localStorage.setItem(HOI_KEY, '1');
  datQuyenApp((await Nhip.xinQuyen()).quyen);
}

const henTatCa = (batNhac: boolean): Promise<void> => {
  const data = useStore.getState().data;
  const list = batNhac ? moiNhac() : [];
  return henNhac(list, (k) => {
    if (!batNhac) return false;
    if (k.taskId) return data.tasks.some((t) => t.id === k.taskId && t.status !== 'done');
    if (k.habitId) return data.habits.some((h) => h.id === k.habitId && !h.log[today()]);
    return true;
  });
};

/** Phiên đang chạy theo cách điện thoại cần để vẽ đồng hồ; null khi không có gì để đếm. */
export function phienMay(r: FocusRun | null, bao: boolean): PhienMay | null {
  if (!r || r.ended || isOvertime(r) || isInGrace(r)) return null;
  const { data } = useStore.getState();
  const phut = Math.round(r.total / 60);
  const cu = hangCua(data);
  const moi = viTri(phutHang([...data.focus, { id: 'dang-chay', date: today(), minutes: phut }]), data.settings.hang?.cao ?? 0);
  const len = r.phase === 'work' && phut >= PHIEN_TOI_THIEU && hangBat(data) && moi.b > cu.b;
  const xongLuc = new Date(r.left !== undefined ? Date.now() + r.left * 1000 : r.end);
  return {
    khoa: workspaceKey(RUN_KEY),
    kho: khoNay(),
    loai: r.phase,
    ten: r.title,
    end: r.end,
    total: r.total,
    ...(r.left !== undefined ? { left: r.left } : {}),
    them: r.phase === 'work' && canExtend(r),
    bao,
    lam: r.work,
    nghi: r.brk,
    ...(toIso(xongLuc) === today() ? { truoc: dayStats(data.focus, today()).total } : {}),
    muc: data.settings.focusGoalMinutes,
    ...(len ? { lenHang: { b: moi.b, ten: HANG[moi.b].ten, gio: docGio(HANG[moi.b].gio * 60) } } : {}),
  };
}

/** Nối Nhịp với điện thoại khi chạy trong app Android: nút Quay lại, link mở app, đăng nhập, thông báo hẹn sẵn. */
export default function AppMay() {
  // navigate đổi theo từng trang: giữ qua ref để chỉ đăng ký nghe một lần
  const navigate = useNavigate();
  const di = useRef(navigate);
  di.current = navigate;
  const tasks = useStore((s) => s.data.tasks);
  const habits = useStore((s) => s.data.habits);
  const series = useStore((s) => s.data.taskSeries);
  const settings = useStore((s) => s.data.settings);
  const focus = useStore((s) => s.data.focus);
  const notify = settings.notify;
  const hen = usePhong(khoaHen);
  const kinMoi = useKin((s) => s.moi);
  const kinViec = useKin((s) => s.viec);
  const kinTru = useKin((s) => s.tru);
  const taiKhoan = useAuth((s) => s.user?.id ?? null);
  const dangTai = useCloudLoading();
  const sanSang = useRef(false);
  const [quyen, setQuyen] = useState(notifyPermission);
  const batNhac = notify?.enabled === true && quyen === 'granted';

  useEffect(() => {
    const doc = () =>
      void docQuyen().then((q) => {
        datQuyenApp(q);
        setQuyen(q);
      });
    // xin quyền xong ở Cài đặt cũng báo về đây
    const dongBo = () => setQuyen(notifyPermission());
    window.addEventListener('focus', dongBo);
    doc();
    void khoiDongKin();
    const moLink = async (link: string) => {
      const d = duongTrongApp(link);
      if (!d) return;
      if ('di' in d) return void di.current(d.di);
      const say = useStore.getState().say;
      if (!d.code || !supabase) return say('Chưa đăng nhập được. Bạn thử lại nhé.');
      const { error } = await supabase.auth.exchangeCodeForSession(d.code);
      if (error) return say('Chưa đăng nhập được. Bạn thử lại nhé.');
      useAuth.getState().closeAuthModal();
    };
    const layViec = () => void Nhip.layViecNgoai().then(({ ds }) => {
      nhan(ds);
      if (sanSang.current) apDung();
    });
    // trang đã hiện được một lúc thì coi như bản này chạy ổn
    const on = window.setTimeout(() => void khoiDongBan().catch(() => undefined), 2000);
    let luiLuc = 0;
    const nghe = [
      MayApp.addListener('pause', () => {
        luiLuc = Date.now();
      }),
      // còn bảng hay trang trước thì lùi, hết thì thu app lại (không tắt, đồng hồ vẫn chạy)
      MayApp.addListener('backButton', ({ canGoBack }) => (canGoBack ? window.history.back() : void MayApp.minimizeApp())),
      MayApp.addListener('resume', () => {
        doc();
        void khoiDongKin(); // vừa cho phép toàn màn hình ở Cài đặt của máy rồi quay lại
        layViec();
        void quayLai(luiLuc ? Date.now() - luiLuc : 0).catch(() => undefined);
      }),
      Nhip.addListener('viecNgoai', layViec),
      MayApp.addListener('appUrlOpen', ({ url }) => void moLink(url)),
    ];
    return () => {
      window.clearTimeout(on);
      window.removeEventListener('focus', dongBo);
      nghe.forEach((p) => void p.then((h) => h.remove()));
    };
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => void henTatCa(batNhac), GOP_MS);
    const an = () => {
      if (document.visibilityState !== 'hidden') return;
      window.clearTimeout(id);
      void henTatCa(batNhac);
    };
    document.addEventListener('visibilitychange', an);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('visibilitychange', an);
    };
  }, [batNhac, tasks, habits, series, notify, hen, kinMoi, kinViec, kinTru]);

  // đồng hồ trên màn hình khóa luôn chạy theo phiên; hết giờ thì báo, trừ khi người dùng đã tự tắt thông báo
  const baoHet = quyen === 'granted' && notify?.enabled !== false;
  useEffect(() => {
    let lan = '';
    const hen = () => {
      const phien = phienMay(loadRun(), baoHet);
      const moi = JSON.stringify(phien);
      if (moi === lan) return;
      lan = moi;
      void Nhip.datPhien({ phien });
      if (phien && !phien.left) void xinMotLan();
    };
    hen();
    window.addEventListener(RUN_EVENT, hen);
    return () => window.removeEventListener(RUN_EVENT, hen);
  }, [baoHet, taiKhoan]);

  // nhạc trên thông báo và màn hình khóa
  useEffect(noiNhacMay, []);
  useEffect(noiTroLyMay, []);

  // widget
  useEffect(() => {
    if (dangTai) return;
    const ve = () => void Nhip.datBang({ bang: bangMay(useStore.getState().data, today(), khoNay(), greetingName(useStore.getState().data.settings, useAuth.getState().profile)) });
    const id = window.setTimeout(ve, GOP_MS);
    const an = () => {
      if (document.visibilityState !== 'hidden') return;
      window.clearTimeout(id);
      ve();
    };
    document.addEventListener('visibilitychange', an);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('visibilitychange', an);
    };
  }, [dangTai, tasks, habits, series, focus, settings, taiKhoan]);

  // việc bấm ở thông báo hay widget: đợi đúng kho dữ liệu mở xong mới đưa vào
  useEffect(() => {
    sanSang.current = !dangTai;
    if (!dangTai) apDung();
  }, [dangTai, taiKhoan]);

  return (
    <>
      <BaoApkMoi />
      <XinSang />
    </>
  );
}
