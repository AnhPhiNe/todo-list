import type { RealtimeChannel, Session } from '@supabase/supabase-js';
import { create } from 'zustand';
import { resetLiveReminders } from '../components/ReminderEngine';
import { useAuth } from '../store/auth';
import { resetDraftsFromStorage } from '../store/journal';
import { emptyData } from '../store/seed';
import { migrateCoreLabelColors } from '../store/labelColors';
import { readGuestData, switchWorkspace, useStore } from '../store/store';
import { appDataSchema, type AppData } from '../store/types';
import { clearAccountStorage, workspaceAccount } from '../store/workspace';
import { resetAgentWorkspace } from './agentActions';
import { loadChat } from '../store/assistant';
import { canonical, mergeCloudData, type CloudChoice, type CloudConflict } from './cloudMerge';
import { supabase } from './supabase';

const SYNC_DELAY = 900;

interface AccountSync {
  userId: string;
  channel: RealtimeChannel | null;
  timer: ReturnType<typeof setTimeout> | null;
  running: boolean;
  refreshRequested: boolean;
  /** phiên bản mới nhất máy chủ đã báo qua kênh trực tiếp */
  announced: number | null;
}

let initialized = false;
let active: AccountSync | null = null;
let applyingRemote = false;

export interface CloudReview {
  local: AppData;
  remote: AppData;
  version: number;
  conflicts: CloudConflict[];
}

export const useCloudReview = create<{ review: CloudReview | null }>()(() => ({ review: null }));

function stopSync() {
  const previous = active;
  active = null;
  useCloudReview.setState({ review: null });
  if (previous?.timer) clearTimeout(previous.timer);
  if (previous?.channel && supabase) void supabase.removeChannel(previous.channel);
}

function scheduleSync(account: AccountSync, delay = SYNC_DELAY) {
  if (account !== active) return;
  if (account.timer) clearTimeout(account.timer);
  account.timer = setTimeout(() => {
    account.timer = null;
    void syncAccount(account);
  }, delay);
}

function applyRemote(data: AppData, version: number) {
  applyingRemote = true;
  try {
    // màu nhãn lõi đổi sang bảng nhận diện cả khi dữ liệu đến từ đám mây (không chỉ lúc đọc từ máy)
    const labels = migrateCoreLabelColors(data.labels);
    if (labels !== data.labels) data = { ...data, labels };
    useStore.setState({ data, cloudVersion: version, cloudPending: false, cloudBase: null, history: [], toast: null });
  } finally {
    applyingRemote = false;
  }
}

export function hasContent(data: AppData) {
  return (
    data.tasks.length > 0 ||
    data.habits.length > 0 ||
    data.goals.length > 0 ||
    data.focus.length > 0 ||
    data.journal.length > 0 ||
    data.memories.length > 0 ||
    Boolean(data.taskSeries?.length) ||
    data.labels.some((label) => !label.core)
  );
}

const versionOf = (row: { version?: unknown } | null | undefined): number | null => {
  const version = Number(row?.version);
  return Number.isSafeInteger(version) && version >= 1 ? version : null;
};

/** Ghi thành công: nhận phiên bản mới, giữ lại những gì vừa sửa thêm trong lúc ghi để gửi tiếp. */
function finishWrite(account: AccountSync, sent: AppData, stored: AppData, readVersion: number, written: number) {
  const pending = useStore.getState().data !== sent;
  useCloudReview.setState({ review: null });
  if (!pending && stored !== sent) applyRemote(stored, written);
  else if (pending && stored !== sent) {
    // Dữ liệu vừa sửa tiếp bắt nguồn từ bản tại thời điểm bắt đầu ghi.
    useStore.setState({ cloudVersion: readVersion, cloudPending: true, cloudBase: sent });
  } else {
    useStore.setState({ cloudVersion: written, cloudPending: pending, cloudBase: pending ? stored : null });
  }
  if (pending) scheduleSync(account);
  else useAuth.getState().setSyncState('synced');
}

function throwWriteError(error: { code?: string } | null) {
  if (!error) return;
  if (error.code === '23514') {
    useStore.getState().say('Dữ liệu đồng bộ vượt giới hạn 2 MB. Hãy tải bản sao lưu và dọn bớt việc cũ đã xong nhé.');
  }
  throw error;
}

/** Version là điều kiện UPDATE của PostgreSQL: máy khác đã ghi trước thì không hàng nào khớp và không có gì bị đè. */
const updateState = (userId: string, data: AppData, version: number) =>
  supabase!
    .from('user_states')
    .update({ data, version: version + 1, updated_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('version', version)
    .select('version')
    .maybeSingle();

/**
 * Đường thường ngày, không tải lại dữ liệu: máy đang giữ bản ở cloudVersion nên chỉ cần hỏi phiên bản, hoặc ghi thẳng với
 * điều kiện phiên bản chưa đổi. Trả về false khi máy chủ đã có bản khác: lúc đó mới phải tải cả dữ liệu về ghép.
 */
async function syncKnownVersion(account: AccountSync): Promise<boolean> {
  const known = useStore.getState().cloudVersion;
  if (known === null || known < 1 || (account.announced ?? 0) > known || useCloudReview.getState().review) return false;
  if (!useStore.getState().cloudPending) {
    const { data: row, error } = await supabase!.from('user_states').select('version').eq('user_id', account.userId).maybeSingle();
    if (account !== active) return true;
    if (error) throw error;
    if (versionOf(row) !== known) return false;
    // sửa đúng lúc đang hỏi thì ghi luôn ở dưới
    if (!useStore.getState().cloudPending) {
      useAuth.getState().setSyncState('synced');
      return true;
    }
  }
  const sent = useStore.getState().data;
  const write = await updateState(account.userId, sent, known);
  if (account !== active) return true;
  throwWriteError(write.error);
  if (!write.data) return false;
  finishWrite(account, sent, sent, known, versionOf(write.data) ?? known + 1);
  return true;
}

/**
 * discard: bỏ bản trên máy (đúng bản này) để nạp bản đồng bộ.
 * keepLocal: ngược lại, ghi đè bản đồng bộ bằng bản trên máy dù đã lệch phiên bản.
 */
async function syncAccount(
  account: AccountSync,
  discard?: AppData,
  keepLocal = false,
  selection?: { review: CloudReview; choices: ReadonlyMap<string, CloudChoice> },
): Promise<void> {
  if (!supabase || account !== active) return;
  if (account.running) {
    account.refreshRequested = true;
    return;
  }
  account.running = true;
  const setStatus = useAuth.getState().setSyncState;
  setStatus('syncing');
  try {
    if (!discard && !keepLocal && !selection && (await syncKnownVersion(account))) return;
    account.announced = null; // sắp tải bản mới nhất, tín hiệu cũ hết giá trị
    const { data: row, error } = await supabase
      .from('user_states')
      .select('data,version')
      .eq('user_id', account.userId)
      .maybeSingle();
    if (account !== active) return;
    if (error) throw error;

    const version = row ? Number(row.version) : 0;
    if (row && (!Number.isSafeInteger(version) || version < 1)) throw new Error('Invalid cloud version');
    const remote = row ? appDataSchema.parse(row.data) : emptyData();
    const local = useStore.getState();
    if (discard && discard === local.data) {
      applyRemote(remote, version);
      useCloudReview.setState({ review: null });
      setStatus('synced');
      return;
    }

    if (!local.cloudPending && !keepLocal) {
      if (local.cloudVersion !== version) applyRemote(remote, version);
      useCloudReview.setState({ review: null });
      setStatus('synced');
      return;
    }

    // Nếu phản hồi lần ghi trước bị mất, bản ghi đã lưu vẫn là xác nhận thành công.
    const remoteJson = canonical(remote);
    if (row && remoteJson === canonical(appDataSchema.parse(local.data))) {
      useStore.setState({ cloudVersion: version, cloudPending: false, cloudBase: null });
      useCloudReview.setState({ review: null });
      setStatus('synced');
      return;
    }

    let nextData = local.data;
    if (!keepLocal && version !== local.cloudVersion && !(version === 0 && local.cloudVersion === null)) {
      // Chỉ ghép nếu có bản nền. Các bản lưu trước khi tính năng này ra mắt vẫn giữ luồng xác nhận cũ.
      const choices = selection?.review.version === version && selection.review.local === local.data ? selection.choices : undefined;
      // Máy chưa từng đồng bộ (vừa đăng nhập, mạng chậm) thì bản nền là dữ liệu trống: việc vừa thêm được ghép vào.
      const base = local.cloudBase ?? (local.cloudVersion === null ? emptyData() : null);
      const merged = base && row ? mergeCloudData(base, local.data, remote, choices) : null;
      if (!merged || merged.conflicts.length) {
        const previous = useCloudReview.getState().review;
        if (!merged || previous?.version !== version || previous.local !== local.data) {
          useCloudReview.setState({ review: merged ? { local: local.data, remote, version, conflicts: merged.conflicts } : null });
        }
        setStatus('conflict');
        return;
      }
      nextData = merged.data;
      if (canonical(nextData) === remoteJson) {
        applyRemote(remote, version);
        useCloudReview.setState({ review: null });
        setStatus('synced');
        return;
      }
    }

    // Tạo lần đầu bằng INSERT để giữ bản do thiết bị khác vừa tạo.
    const write: { data?: unknown; error: { code?: string } | null } =
      version === 0
        ? await supabase.from('user_states').insert({ user_id: account.userId, data: nextData, version: 1, updated_at: new Date().toISOString() })
        : await updateState(account.userId, nextData, version);
    if (account !== active) return;
    if (write.error?.code === '23505' || (!write.error && version > 0 && !write.data)) {
      setStatus('conflict');
      if (local.cloudBase && !keepLocal && !discard) account.refreshRequested = true;
      return;
    }
    throwWriteError(write.error);
    // Máy chủ tự tăng phiên bản (trigger), nên lấy phiên bản nó trả về thay vì tự tính.
    finishWrite(account, local.data, nextData, version, versionOf(write.data as { version?: unknown } | null) ?? version + 1);
  } catch {
    if (account === active) setStatus('error');
  } finally {
    account.running = false;
    // tín hiệu đến trong lúc ghi thường là của chính lần ghi đó: chỉ đồng bộ tiếp khi máy chủ có bản mới hơn
    const behind = (account.announced ?? 0) > (useStore.getState().cloudVersion ?? 0) && useAuth.getState().syncState === 'synced';
    if (account === active && (account.refreshRequested || behind)) {
      account.refreshRequested = false;
      scheduleSync(account, 0);
    }
  }
}

function setSession(session: Session | null) {
  const userId = session?.user.id ?? null;
  const auth = useAuth.getState();
  const signedOut = Boolean(workspaceAccount()) && !userId;
  if (userId !== workspaceAccount()) {
    stopSync();
    resetAgentWorkspace();
    resetLiveReminders();
    switchWorkspace(userId);
    resetDraftsFromStorage();
    loadChat();
  }
  auth.setSession(session);
  auth.setReady(true);
  if (signedOut) useStore.getState().say('Đã đăng xuất.');
  if (!supabase || !userId || active) return;

  const account: AccountSync = { userId, channel: null, timer: null, running: false, refreshRequested: false, announced: null };
  active = account;
  scheduleSync(account, 0);
  void auth.refreshProfile();
  const channel = supabase.channel(`nhip-state:${userId}`, { config: { private: true } });
  account.channel = channel;
  // kênh riêng cần thẻ đăng nhập trước khi mở; tín hiệu chỉ mang số phiên bản, không kèm dữ liệu
  void supabase.realtime.setAuth().then(() => {
    if (account !== active) return;
    channel
      .on('broadcast', { event: 'doi' }, (message: { payload?: { version?: unknown } }) => {
        const version = versionOf(message.payload);
        if (account !== active || version === null || version === useStore.getState().cloudVersion) return;
        account.announced = version;
        if (!account.running) scheduleSync(account, 0);
      })
      // vừa nối lại thì hỏi phiên bản một lần, vì có thể đã lỡ tín hiệu
      .subscribe((status) => status === 'SUBSCRIBED' && scheduleSync(account, 0));
  });
}

export function retryCloudSync() {
  if (active) scheduleSync(active, 0);
}

export function reloadCloudVersion(): Promise<void> | undefined {
  if (active && useAuth.getState().syncState === 'conflict') return syncAccount(active, useStore.getState().data);
}

export type KeepLocalResult = 'ok' | 'conflict' | 'busy' | 'error';

export async function resolveCloudReview(review: CloudReview, choices: ReadonlyMap<string, CloudChoice>): Promise<KeepLocalResult> {
  const account = active;
  if (!account || useAuth.getState().syncState !== 'conflict') return 'error';
  if (account.running) return 'busy';
  if (useCloudReview.getState().review !== review || review.conflicts.some(({ key }) => !choices.has(key))) return 'conflict';
  await syncAccount(account, undefined, false, { review, choices });
  const state = useAuth.getState().syncState;
  return state === 'synced' ? 'ok' : state === 'conflict' ? 'conflict' : 'error';
}

/**
 * Xung đột đồng bộ: ghi đè bản trên cloud bằng bản trên máy. Chỉ ghi nếu phiên bản trên cloud vẫn đúng như vừa đọc;
 * nếu thiết bị khác lại ghi trong lúc đó thì dừng, giữ nguyên cả hai bản và vẫn ở trạng thái xung đột.
 */
export async function keepLocalVersion(): Promise<KeepLocalResult> {
  const account = active;
  if (!account || useAuth.getState().syncState !== 'conflict') return 'error';
  if (account.running) return 'busy';
  await syncAccount(account, undefined, true);
  const state = useAuth.getState().syncState;
  return state === 'synced' ? 'ok' : state === 'conflict' ? 'conflict' : 'error';
}

/**
 * Sau khi máy chủ đã xóa tài khoản: đăng xuất, đợi app chuyển về chế độ khách rồi dọn dữ liệu tài khoản đó trên máy.
 * Dọn sau khi chuyển, nếu không kho của tài khoản có thể bị ghi lại.
 */
export async function finishAccountDeletion(userId: string): Promise<void> {
  const signedOut = await useAuth.getState().signOut();
  // tài khoản đã mất trên máy chủ nên lệnh đăng xuất có thể báo lỗi; vẫn xóa phiên trên máy này
  if (!signedOut && supabase) await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
  for (let i = 0; i < 40 && workspaceAccount() === userId; i++) await new Promise((resolve) => setTimeout(resolve, 50));
  clearAccountStorage(userId);
}

export function canImportGuestData(data: AppData) {
  const guest = readGuestData();
  return Boolean(active && useAuth.getState().syncState === 'synced' && !hasContent(data) && guest && hasContent(guest));
}

export function importGuestData(): boolean {
  const store = useStore.getState();
  if (!canImportGuestData(store.data)) return false;
  const guest = readGuestData();
  if (!guest) return false;
  store.change('Đã nhập dữ liệu khách vào tài khoản này', () => guest);
  return true;
}

export function initAuthAndSync(): void {
  if (initialized || !supabase) return;
  initialized = true;

  supabase.auth.onAuthStateChange((_event, session) => {
    // Mỗi sự kiện xác thực đăng lịch riêng. Supabase phải nhả khóa phiên trước khi gọi Data API.
    setTimeout(() => setSession(session), 0);
  });

  useStore.subscribe((state, previous) => {
    if (applyingRemote || !active || state.data === previous.data) return;
    if (!state.cloudPending) {
      if (state.cloudVersion !== previous.cloudVersion) return;
      useStore.setState({ cloudPending: true, cloudBase: previous.cloudVersion !== null ? previous.data : null });
    }
    scheduleSync(active);
  });

  if (typeof window !== 'undefined') {
    window.addEventListener('online', retryCloudSync);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && active) {
        retryCloudSync();
        void useAuth.getState().refreshProfile();
      }
    });
  }
}
