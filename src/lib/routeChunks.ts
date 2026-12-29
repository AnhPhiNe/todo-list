import { lazyPage, whenIdle, type LazyPage } from './lazyRoute';

/** Phòng học: một trang phủ kín màn, dùng chung cho máy tính và điện thoại. `/phong/:code` là link mời. */
export const phong = lazyPage(() => import('../pages/phong/PhongPage').then((m) => ({ default: m.PhongPage })));

const xepHang = lazyPage(() => import('../pages/xep-hang/XepHangPage').then((m) => ({ default: m.XepHangPage })));

/** Trang tách chunk riêng cho giao diện máy tính. Hôm nay, Hộp việc và Lịch nằm sẵn trong nhánh chính. */
export const desktopPages = {
  '/muc-tieu': lazyPage(() => import('../pages/GoalsPage').then((m) => ({ default: m.GoalsPage }))),
  '/thoi-quen': lazyPage(() => import('../pages/HabitsPage').then((m) => ({ default: m.HabitsPage }))),
  '/tap-trung': lazyPage(() => import('../pages/FocusPage').then((m) => ({ default: m.FocusPage }))),
  '/phong': phong,
  '/xep-hang': xepHang,
  '/nhin-lai': lazyPage(() => import('../pages/StatsPage').then((m) => ({ default: m.StatsPage }))),
  '/nhat-ky': lazyPage(() => import('../pages/JournalPage').then((m) => ({ default: m.JournalPage }))),
  '/tro-ly': lazyPage(() => import('../pages/AssistantPage').then((m) => ({ default: m.AssistantPage }))),
  '/goi': lazyPage(() => import('../pages/PlansPage').then((m) => ({ default: m.PlansPage }))),
  '/gop-y': lazyPage(() => import('../pages/GopYPage').then((m) => ({ default: m.GopYPage }))),
} satisfies Record<string, LazyPage>;

/** Tương tự cho giao diện điện thoại. */
export const mobilePages = {
  '/muc-tieu': lazyPage(() => import('../mobile/MobileGoals').then((m) => ({ default: m.MobileGoals }))),
  '/thoi-quen': lazyPage(() => import('../mobile/MobileHabits').then((m) => ({ default: m.MobileHabits }))),
  '/tap-trung': lazyPage(() => import('../mobile/MobileFocus').then((m) => ({ default: m.MobileFocus }))),
  '/phong': phong,
  '/xep-hang': xepHang,
  '/nhin-lai': lazyPage(() => import('../mobile/MobileStats').then((m) => ({ default: m.MobileStats }))),
  '/nhat-ky': lazyPage(() => import('../mobile/MobileJournal').then((m) => ({ default: m.MobileJournal }))),
  '/tro-ly': lazyPage(() => import('../mobile/MobileAssistant').then((m) => ({ default: m.MobileAssistant }))),
  '/goi': lazyPage(() => import('../mobile/MobilePlans').then((m) => ({ default: m.MobilePlans }))),
  '/gop-y': lazyPage(() => import('../pages/GopYPage').then((m) => ({ default: m.GopYPage }))),
  '/khac': lazyPage(() => import('../mobile/MobileKhac').then((m) => ({ default: m.MobileKhacPage }))),
} satisfies Record<string, LazyPage>;

type Pages = Record<string, LazyPage>;
/** Trang tách tệp ứng với một đường dẫn; trang nằm sẵn trong nhánh chính thì không có. */
export const trangCua = (path: string, mobile: boolean): LazyPage | null => (path.startsWith('/phong/') ? phong : ((mobile ? mobilePages : desktopPages) as Pages)[path] ?? null);
let activeSet: Pages = desktopPages;

/** Tải trước chunk của một trang (rê chuột, focus link). Đường dẫn không tách chunk thì bỏ qua. */
export function prefetchRoute(path: string): void {
  activeSet[path]?.preload();
}

const GIAN_MS = 150;
let idleStarted = false;
/** Khi trình duyệt rảnh, tải dần các chunk còn lại của nhánh đang dùng, mỗi lần một cái để không tranh băng thông. */
export function prefetchWhenIdle(mobile: boolean): () => void {
  activeSet = mobile ? mobilePages : desktopPages;
  if (idleStarted) return () => undefined;
  idleStarted = true;
  const queue = Object.values(activeSet);
  let cancel: () => void = () => undefined;
  const next = () => {
    const page = queue.shift();
    if (!page) return;
    page.preload();
    // giãn ra: nạp liền nhau thì mấy chục lần tính lại kiểu dáng dồn thành một quãng khựng
    const t = window.setTimeout(() => (cancel = whenIdle(next)), GIAN_MS);
    cancel = () => window.clearTimeout(t);
  };
  cancel = whenIdle(next);
  return () => {
    cancel();
    idleStarted = false;
  };
}
