import { extendRun, isInGrace, isOvertime, parseStoredRun, pauseRun, resumeRun } from './focus';
import { today } from './time';
import { loadRun, RUN_EVENT, RUN_KEY, stopRun } from '../store/focus';
import { extendRepeatingTasks } from '../store/repeat';
import { useStore } from '../store/store';
import { workspaceKey } from '../store/workspace';

/** Việc người dùng bấm ở thông báo hay widget khi app không mở. `kho` là kho dữ liệu (khách hay tài khoản nào) lúc bấm. */
export type ViecNgoai = { luc: number; kho?: string } & (
  | { loai: 'viec' | 'quen'; id: string; ngay: string; xong: boolean }
  | { loai: 'phien'; viec: 'tam-dung' | 'tiep' | 'them' | 'ket-thuc'; khoa: string; end: number }
);

const CHO_KEY = 'nhip-viec-ngoai';
/** Để quá lâu (đăng xuất, đổi tài khoản) thì bỏ. */
const HAN = 7 * 86400_000;
export const khoNay = (): string => workspaceKey('kho');

const doc = (): ViecNgoai[] => {
  try {
    const a = JSON.parse(localStorage.getItem(CHO_KEY) ?? '[]') as unknown;
    return Array.isArray(a) ? (a as ViecNgoai[]) : [];
  } catch {
    return [];
  }
};
const ghi = (ds: ViecNgoai[]): void => {
  if (ds.length) localStorage.setItem(CHO_KEY, JSON.stringify(ds));
  else localStorage.removeItem(CHO_KEY);
};

/**
 * Nhận việc từ điện thoại. Đồng hồ được chỉnh ngay trong bộ nhớ, đúng thời điểm đã bấm: phải xong trước khi trang chạy,
 * không thì bộ theo dõi thấy phiên quá giờ và ghi nhầm cả đoạn đã tạm dừng. Phần cần kho dữ liệu thì để dành cho `apDung`.
 */
export function nhan(ds: readonly ViecNgoai[]): void {
  const cho = doc();
  let doiPhien = false;
  for (const v of ds) {
    if (v.loai !== 'phien') {
      cho.push(v);
      continue;
    }
    const raw = localStorage.getItem(v.khoa);
    const run = raw && v.khoa.startsWith(RUN_KEY) ? parseStoredRun(JSON.parse(raw)) : null;
    if (!run || run.ended || isInGrace(run) || isOvertime(run)) {
      if (v.viec === 'ket-thuc') cho.push(v);
      continue;
    }
    const moi = v.viec === 'tiep' ? resumeRun(run, v.luc) : v.viec === 'them' ? extendRun(run) : pauseRun(run, v.luc);
    localStorage.setItem(v.khoa, JSON.stringify(moi));
    doiPhien = true;
    if (v.viec === 'ket-thuc') cho.push(v);
  }
  ghi(cho);
  if (doiPhien) window.dispatchEvent(new Event(RUN_EVENT));
}

/** Đưa các việc đang chờ vào kho đang mở. Việc của tài khoản khác thì để lại tới khi mở đúng tài khoản đó. */
export function apDung(now = Date.now()): void {
  const ds = doc();
  if (!ds.length) return;
  const kho = khoNay();
  const cua = ds.filter((v) => v.kho === kho);
  ghi(ds.filter((v) => v.kho !== kho && now - v.luc < HAN));
  const st = useStore.getState;
  for (const v of cua) {
    if (v.loai === 'phien') {
      const run = loadRun();
      if (run) stopRun(run, v.luc);
      continue;
    }
    if (v.loai === 'quen') {
      const h = st().data.habits.find((x) => x.id === v.id);
      if (h && Boolean(h.log[v.ngay]) !== v.xong) st().toggleHabit(v.id, v.ngay);
      continue;
    }
    // buổi lặp mấy ngày sau có thể chưa được tạo trong kho
    if (!st().data.tasks.some((t) => t.id === v.id)) {
      const them = extendRepeatingTasks(st().data, v.ngay < today() ? v.ngay : today(), v.ngay > today() ? v.ngay : today());
      if (them.tasks.some((t) => t.id === v.id)) useStore.setState({ data: them });
    }
    const t = st().data.tasks.find((x) => x.id === v.id);
    if (!t || (t.status === 'done') === v.xong) continue;
    st().patchTask(v.id, { status: v.xong ? 'done' : t.date ? 'scheduled' : 'inbox' }, v.xong ? `Đã xong “${t.title}”` : `Đã bỏ dấu xong “${t.title}”`);
  }
}
