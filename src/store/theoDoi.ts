import { laApp } from '../lib/laApp';
import { isStandalone } from '../lib/notify';
import { supabase } from '../lib/supabase';
import { today } from '../lib/time';
import { useAuth } from './auth';
import { useStore } from './store';
import type { AppData } from './types';
import { workspaceAccount } from './workspace';

/** Rời app quá lâu rồi quay lại thì tính là một lần mở mới. */
const MO_LAI_MS = 30 * 60_000;

export const soNgay = (d: AppData, ngay: string) => ({
  p_tasks: d.tasks.filter((t) => t.status === 'done' && t.doneAt === ngay).length,
  p_focus: d.focus.reduce((s, f) => (f.date === ngay ? s + f.minutes : s), 0),
  p_habits: d.habits.filter((h) => h.log[ngay]).length,
});

let trang = new Set<string>();
let ngayTrang = '';
let lanCuoi = 0;
let daGui = '';
let hong = false;

/** Chỉ nhớ phần đầu của địa chỉ (/phong/abc thành phong), nên mã phòng hay mã việc không bao giờ được gửi. */
export function ghiTrang(duong: string): void {
  if (ngayTrang !== today()) {
    ngayTrang = today();
    trang = new Set();
  }
  const dau = duong.split(/[/?#]/)[1] || 'hom-nay';
  if (/^[a-z-]{1,24}$/.test(dau)) trang.add(dau);
}

/** Gửi số liệu dùng app của hôm nay (`da-cai` trong danh sách trang: đang mở bằng bản web đã cài; `bam-cai`: có bấm Cài app): số đếm và tên trang, không có tên việc hay nội dung nào. */
export async function guiTheoDoi(): Promise<void> {
  const id = useAuth.getState().user?.id;
  if (hong || !supabase || !id || workspaceAccount() !== id) return;
  const luc = Date.now();
  const mo = luc - lanCuoi > MO_LAI_MS;
  lanCuoi = luc;
  const so = { p_app: laApp() ? 'android' : 'web', ...soNgay(useStore.getState().data, today()), p_pages: [...trang, ...(!laApp() && isStandalone() ? ['da-cai'] : [])].sort() };
  const moi = JSON.stringify([id, today(), so]);
  if (!mo && moi === daGui) return;
  daGui = moi;
  const { error } = await supabase.rpc('track_usage', { ...so, p_open: mo }).then((r) => r, () => ({ error: true }));
  if (error) {
    daGui = '';
    // máy chủ chưa có hàm này thì thôi hẳn cho tới lần mở app sau
    if ((error as { code?: string }).code === 'PGRST202') hong = true;
    else if (mo) lanCuoi = 0;
  }
}
