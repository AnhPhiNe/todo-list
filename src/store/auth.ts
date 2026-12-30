import type { Session, User } from '@supabase/supabase-js';
import { create } from 'zustand';
import { laApp, LINK_DANG_NHAP } from '../lib/laApp';
import { unsubscribePush } from '../lib/push';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export interface UserProfile {
  displayName: string | null;
  avatarUrl: string | null;
  plan: 'free' | 'pro';
  aiCredits: number;
  aiUsed: number;
  aiTrialExempt?: boolean;
  /** lượt đã mua (không hết hạn); cột chưa có trên máy chủ cũ thì để trống */
  aiPaidCredits?: number;
  /** đã nhận lượt tặng khi gửi góp ý đầu tiên; chưa biết (cột chưa có) thì để trống */
  feedbackBonusGranted?: boolean;
  /** lượt miễn phí mỗi ngày; 0 khi máy chủ chưa có lượt ngày (cột chưa có) */
  aiDailyLimit?: number;
  /** ngày (giờ Việt Nam, YYYY-MM-DD) của aiDailyUsed; khác hôm nay thì coi như chưa dùng lượt nào */
  aiDailyDay?: string | null;
  aiDailyUsed?: number;
}

export interface QuotaUpdate {
  plan?: string;
  credits?: number;
  used?: number;
  remaining?: number;
  trial_exempt?: boolean;
  paid_credits?: number;
  daily_limit?: number;
  daily_used?: number;
}

export type FeedbackPurpose = 'general' | 'urgent-bug';
export type SyncState = 'idle' | 'syncing' | 'synced' | 'error' | 'conflict';
/** Lượt thử trọn đời của tài khoản mới (khớp mặc định profiles.ai_credits và free_ai_credits của backend): 0 từ 21/12/2026. */
export const FREE_BETA_CREDITS = 0;
/** Lượt Trợ lý miễn phí mỗi ngày, làm mới lúc 0 giờ Việt Nam (khớp beta_ai_switch.free_daily_turns). */
export const FREE_DAILY_TURNS = 3;

/** Hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD (cùng mốc làm mới lượt với máy chủ). */
export function vnToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export const SYNC_LABEL: Record<SyncState, string> = {
  idle: 'Chờ đồng bộ',
  syncing: 'Đang đồng bộ…',
  synced: 'Đã đồng bộ',
  error: 'Đồng bộ tạm gián đoạn',
  conflict: 'Có thay đổi chưa đồng bộ',
};

interface AuthState {
  configured: boolean;
  ready: boolean;
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  syncState: SyncState;
  lastSyncedAt: number | null;
  authModalOpen: boolean;
  feedbackModalOpen: boolean;
  feedbackPurpose: FeedbackPurpose;

  setSession: (session: Session | null) => void;
  setReady: (ready: boolean) => void;
  setProfile: (profile: UserProfile | null) => void;
  setQuota: (q: QuotaUpdate) => void;
  setSyncState: (state: SyncState, syncedAt?: number) => void;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  openFeedbackModal: () => void;
  openUrgentBug: () => void;
  closeFeedbackModal: () => void;
  refreshProfile: () => Promise<void>;
  signInWithGoogle: () => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<boolean>;
}

function fallbackName(user: User | null): string | null {
  if (!user) return null;
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const full = typeof meta.full_name === 'string' ? meta.full_name.trim() : typeof meta.name === 'string' ? meta.name.trim() : '';
  if (full) return full;
  if (user.email) return user.email.split('@')[0] ?? null;
  return null;
}

function fallbackAvatar(user: User | null): string | null {
  if (!user) return null;
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const av = typeof meta.avatar_url === 'string' ? meta.avatar_url : typeof meta.picture === 'string' ? meta.picture : null;
  return av || null;
}

/** Lượt miễn phí mỗi ngày của tài khoản (0 khi máy chủ chưa có lượt ngày). */
export function dailyLimit(profile: UserProfile | null): number {
  return profile ? (profile.aiDailyLimit ?? 0) : FREE_DAILY_TURNS;
}

/** Lượt miễn phí còn lại hôm nay. */
export function dailyLeft(profile: UserProfile | null, today: string = vnToday()): number {
  const limit = dailyLimit(profile);
  const used = profile && profile.aiDailyDay === today ? (profile.aiDailyUsed ?? 0) : 0;
  return Math.max(0, limit - used);
}

/** Lượt dự phòng không hết hạn (lượt thử cũ còn lại và lượt nhận bằng mã), dùng sau khi hết lượt ngày. */
export function reserveCredits(profile: UserProfile | null): number {
  if (!profile) return 0;
  return Math.max(0, profile.aiCredits + (profile.aiPaidCredits ?? 0) - profile.aiUsed);
}

export function remainingCredits(profile: UserProfile | null): number {
  if (profile?.aiTrialExempt || profile?.plan === 'pro') return 999;
  return dailyLeft(profile) + reserveCredits(profile);
}

/** Tách số còn lại thành lượt hôm nay và lượt dự phòng (lượt ngày dùng trước). */
export function creditBreakdown(profile: UserProfile | null): { daily: number; reserve: number; total: number } {
  const total = remainingCredits(profile);
  if (profile?.aiTrialExempt || profile?.plan === 'pro') return { daily: 0, reserve: 0, total };
  return { daily: dailyLeft(profile), reserve: reserveCredits(profile), total };
}

/** "Còn 2/3 lượt hôm nay" khi chỉ có lượt ngày; có lượt dự phòng thì chỉ nói tổng số còn lại ("Còn 12 lượt"). */
function creditsPhrase(profile: UserProfile | null): string {
  const limit = dailyLimit(profile);
  if (reserveCredits(profile) > 0 || limit === 0) return `Còn ${remainingCredits(profile)} lượt`;
  return `Còn ${dailyLeft(profile)}/${limit} lượt hôm nay`;
}

/** Hàng Trợ lý ở Cài đặt, trang Tài khoản. */
export function trialQuotaLabel(profile: UserProfile | null): string {
  if (profile?.aiTrialExempt) return 'Không giới hạn lượt';
  if (profile?.plan === 'pro') return 'Gói Pro';
  const limit = dailyLimit(profile);
  if (reserveCredits(profile) > 0 || limit === 0) return `Còn ${remainingCredits(profile)} lượt`;
  return `Hôm nay còn ${dailyLeft(profile)} trong ${limit} lượt`;
}

/** Bản ngắn của nhãn lượt, cho chỗ hẹp như chip ở đầu khung Trợ lý. */
export function trialQuotaShort(profile: UserProfile | null): string {
  if (profile?.aiTrialExempt) return 'Miễn lượt thử AI';
  if (profile?.plan === 'pro') return 'Gói Pro';
  return `${creditsPhrase(profile)} AI`;
}

/** Dòng lượt dưới tên trang Trợ lý. */
export function turnsLine(profile: UserProfile | null): string {
  if (profile?.aiTrialExempt || profile?.plan === 'pro') return 'Không giới hạn lượt';
  if (remainingCredits(profile) > 0) return reserveCredits(profile) > 0 || !dailyLimit(profile) ? `Còn ${remainingCredits(profile)} lượt` : `Còn ${dailyLeft(profile)} lượt hôm nay`;
  return 'Đã hết lượt';
}

/** Nhãn lượt rất gọn cho đầu trang Trợ lý trên điện thoại (chỗ hẹp cạnh tên trang); câu đầy đủ đặt ở title. */
export function trialQuotaTiny(profile: UserProfile | null): string {
  if (profile?.aiTrialExempt) return '∞ lượt';
  if (profile?.plan === 'pro') return 'Pro';
  return `${remainingCredits(profile)} lượt`;
}

export const useAuth = create<AuthState>()((set, get) => ({
  configured: isSupabaseConfigured,
  ready: !isSupabaseConfigured,
  user: null,
  session: null,
  profile: null,
  syncState: 'idle',
  lastSyncedAt: null,
  authModalOpen: false,
  feedbackModalOpen: false,
  feedbackPurpose: 'general',

  setSession: (session) =>
    set((s) => ({
      session,
      user: session?.user ?? null,
      profile: session?.user
        ? (s.user?.id === session.user.id ? s.profile : null) ?? {
            displayName: fallbackName(session.user),
            avatarUrl: fallbackAvatar(session.user),
            plan: 'free',
            aiCredits: FREE_BETA_CREDITS,
            aiUsed: 0,
            aiDailyLimit: FREE_DAILY_TURNS,
          }
        : null,
      syncState: s.user?.id === session?.user.id ? s.syncState : 'idle',
      lastSyncedAt: s.user?.id === session?.user.id ? s.lastSyncedAt : null,
      authModalOpen: session?.user ? false : s.authModalOpen,
      feedbackModalOpen: s.user?.id === session?.user.id && s.feedbackModalOpen,
      feedbackPurpose: s.user?.id === session?.user.id ? s.feedbackPurpose : 'general',
    })),

  setReady: (ready) => set({ ready }),
  setProfile: (profile) => set({ profile }),

  setQuota: (q) =>
    set((s) => {
      const base: UserProfile = s.profile ?? {
        displayName: fallbackName(s.user),
        avatarUrl: fallbackAvatar(s.user),
        plan: 'free',
        aiCredits: FREE_BETA_CREDITS,
        aiUsed: 0,
        aiDailyLimit: FREE_DAILY_TURNS,
      };
      const plan = q.plan === 'free' || q.plan === 'pro' ? q.plan : base.plan;
      const aiCredits = typeof q.credits === 'number' ? q.credits : base.aiCredits;
      const aiPaidCredits = typeof q.paid_credits === 'number' ? q.paid_credits : base.aiPaidCredits;
      // số lượt ngày máy chủ gửi là của hôm nay (giờ Việt Nam)
      const daily =
        typeof q.daily_limit === 'number' && typeof q.daily_used === 'number'
          ? { aiDailyLimit: q.daily_limit, aiDailyUsed: q.daily_used, aiDailyDay: vnToday() }
          : {};
      const dailyRemaining = typeof q.daily_limit === 'number' && typeof q.daily_used === 'number' ? Math.max(0, q.daily_limit - q.daily_used) : 0;
      const aiUsed =
        typeof q.used === 'number'
          ? q.used
          : typeof q.remaining === 'number'
            ? Math.max(0, aiCredits + (aiPaidCredits ?? 0) - (q.remaining - dailyRemaining))
            : base.aiUsed;
      return {
        profile: {
          ...base,
          plan,
          aiCredits,
          aiUsed,
          aiTrialExempt: q.trial_exempt ?? base.aiTrialExempt,
          ...(aiPaidCredits !== undefined ? { aiPaidCredits } : {}),
          ...daily,
        },
      };
    }),

  setSyncState: (syncState, syncedAt) =>
    set((s) => ({
      syncState,
      lastSyncedAt: syncedAt ?? (syncState === 'synced' ? Date.now() : s.lastSyncedAt),
    })),

  openAuthModal: () => set({ authModalOpen: true }),
  closeAuthModal: () => set({ authModalOpen: false }),
  openFeedbackModal: () => set({ feedbackModalOpen: true, feedbackPurpose: 'general' }),
  openUrgentBug: () => set({ feedbackModalOpen: true, feedbackPurpose: 'urgent-bug' }),
  closeFeedbackModal: () => set({ feedbackModalOpen: false, feedbackPurpose: 'general' }),

  refreshProfile: async () => {
    const { user } = get();
    if (!supabase || !user) return;
    const columns = 'display_name,avatar_url,plan,ai_credits,ai_used,ai_trial_exempt';
    const read = (list: string) => supabase!.from('profiles').select(list).eq('user_id', user.id).maybeSingle();
    // cột lượt ngày / ai_paid_credits / feedback_bonus_granted chưa có trên máy chủ cũ thì thử lại bớt cột, cuối cùng đọc như cũ
    const attempts = [
      `${columns},ai_paid_credits,feedback_bonus_granted,ai_daily_day,ai_daily_used`,
      `${columns},ai_paid_credits,feedback_bonus_granted`,
      `${columns},ai_paid_credits`,
      `${columns},feedback_bonus_granted`,
      columns,
    ];
    let result = await read(attempts[0]!);
    for (let i = 1; result.error && i < attempts.length; i++) result = await read(attempts[i]!);
    const data = result.data as Record<string, unknown> | null;
    if (result.error || !data || get().user?.id !== user.id) return;
    set({
      profile: {
        displayName: (data.display_name as string | null) ?? fallbackName(user),
        avatarUrl: (data.avatar_url as string | null) ?? fallbackAvatar(user),
        plan: data.plan === 'pro' ? 'pro' : 'free',
        aiCredits: typeof data.ai_credits === 'number' ? data.ai_credits : FREE_BETA_CREDITS,
        aiUsed: typeof data.ai_used === 'number' ? data.ai_used : 0,
        aiTrialExempt: data.ai_trial_exempt === true,
        ...(typeof data.ai_paid_credits === 'number' ? { aiPaidCredits: data.ai_paid_credits } : {}),
        ...(typeof data.feedback_bonus_granted === 'boolean' ? { feedbackBonusGranted: data.feedback_bonus_granted } : {}),
        // có cột lượt ngày thì máy chủ đã có lượt ngày; giới hạn lấy theo mặc định, sự kiện quota của Trợ lý chỉnh lại nếu khác
        ...(typeof data.ai_daily_used === 'number'
          ? {
              aiDailyLimit: get().profile?.aiDailyLimit || FREE_DAILY_TURNS,
              aiDailyUsed: data.ai_daily_used,
              aiDailyDay: typeof data.ai_daily_day === 'string' ? data.ai_daily_day : null,
            }
          : {}),
      },
    });
  },

  signInWithGoogle: async () => {
    if (!supabase) return { ok: false, error: 'Chưa cấu hình đăng nhập Supabase.' };
    if (laApp()) {
      // Google chặn đăng nhập trong WebView: mở trình duyệt của máy, xong thì link đưa về app
      const loi = { ok: false, error: 'Không mở được đăng nhập Google. Bạn thử lại nhé.' };
      try {
        const { data, error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: LINK_DANG_NHAP, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
        });
        if (error || !data.url) return loi;
        const { Browser } = await import('@capacitor/browser');
        await Browser.open({ url: data.url });
        return { ok: true };
      } catch {
        return loi;
      }
    }
    const redirectTo = typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : undefined;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error) return { ok: false, error: 'Không mở được đăng nhập Google. Bạn thử lại nhé.' };
    return { ok: true };
  },

  signOut: async () => {
    if (!supabase) return false;
    await unsubscribePush();
    const { error } = await supabase.auth.signOut();
    return !error;
  },
}));
