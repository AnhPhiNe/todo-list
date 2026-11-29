import type { RealtimeChannel, Session } from '@supabase/supabase-js';
import { useAuth } from '../store/auth';
import { resetDraftsFromStorage } from '../store/journal';
import { emptyData } from '../store/seed';
import { readGuestData, switchWorkspace, useStore } from '../store/store';
import { appDataSchema, type AppData } from '../store/types';
import { workspaceAccount } from '../store/workspace';
import { resetAgentWorkspace } from './agentActions';
import { supabase } from './supabase';

const SYNC_DELAY = 900;

interface AccountSync {
  userId: string;
  channel: RealtimeChannel | null;
  timer: ReturnType<typeof setTimeout> | null;
  running: boolean;
  refreshRequested: boolean;
}

let initialized = false;
let active: AccountSync | null = null;
let applyingRemote = false;

function stopSync() {
  const previous = active;
  active = null;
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
    useStore.setState({ data, cloudVersion: version, cloudPending: false, history: [], toast: null });
  } finally {
    applyingRemote = false;
  }
}

function hasContent(data: AppData) {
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

async function syncAccount(account: AccountSync, discard?: AppData): Promise<void> {
  if (!supabase || account !== active) return;
  if (account.running) {
    account.refreshRequested = true;
    return;
  }
  account.running = true;
  const setStatus = useAuth.getState().setSyncState;
  setStatus('syncing');
  try {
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
      setStatus('synced');
      return;
    }

    if (!local.cloudPending) {
      if (local.cloudVersion !== version) applyRemote(remote, version);
      setStatus('synced');
      return;
    }

    // Nếu phản hồi lần ghi trước bị mất, bản ghi đã lưu vẫn là xác nhận thành công.
    if (row && JSON.stringify(remote) === JSON.stringify(appDataSchema.parse(local.data))) {
      useStore.setState({ cloudVersion: version, cloudPending: false });
      setStatus('synced');
      return;
    }

    if (version !== local.cloudVersion && !(version === 0 && local.cloudVersion === null)) {
      setStatus('conflict');
      return;
    }

    const next = { data: local.data, version: version + 1, updated_at: new Date().toISOString() };
    // Version là điều kiện UPDATE của PostgreSQL. Tạo lần đầu bằng INSERT để giữ bản do thiết bị khác vừa tạo.
    const write =
      version === 0
        ? await supabase.from('user_states').insert({ user_id: account.userId, ...next })
        : await supabase
            .from('user_states')
            .update(next)
            .eq('user_id', account.userId)
            .eq('version', version)
            .select('version')
            .maybeSingle();
    if (account !== active) return;
    if (write.error?.code === '23505' || (!write.error && version > 0 && !write.data)) {
      setStatus('conflict');
      return;
    }
    if (write.error) throw write.error;

    const pending = useStore.getState().data !== local.data;
    useStore.setState({ cloudVersion: next.version, cloudPending: pending });
    if (pending) scheduleSync(account);
    else setStatus('synced');
  } catch {
    if (account === active) setStatus('error');
  } finally {
    account.running = false;
    if (account === active && account.refreshRequested) {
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
    switchWorkspace(userId);
    resetDraftsFromStorage();
  }
  auth.setSession(session);
  auth.setReady(true);
  if (signedOut) useStore.getState().say('Đã đăng xuất.');
  if (!supabase || !userId || active) return;

  const account: AccountSync = { userId, channel: null, timer: null, running: false, refreshRequested: false };
  active = account;
  scheduleSync(account, 0);
  void auth.refreshProfile();
  account.channel = supabase
    .channel(`nhip-state-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'user_states', filter: `user_id=eq.${userId}` }, () => {
      scheduleSync(account, 0);
    })
    .subscribe();
}

export function retryCloudSync() {
  if (active) scheduleSync(active, 0);
}

export function reloadCloudVersion(): Promise<void> | undefined {
  if (active && useAuth.getState().syncState === 'conflict') return syncAccount(active, useStore.getState().data);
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
    if (!state.cloudPending) useStore.setState({ cloudPending: true });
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
