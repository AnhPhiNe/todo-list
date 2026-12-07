import type { Session, User } from '@supabase/supabase-js';
import { create } from 'zustand';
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
}

export interface QuotaUpdate {
  plan?: string;
  credits?: number;
  used?: number;
  remaining?: number;
  trial_exempt?: boolean;
  paid_credits?: number;
}

export type FeedbackPurpose = 'general' | 'plan-interest' | 'urgent-bug' | 'buy-plan';
export type SyncState = 'idle' | 'syncing' | 'synced' | 'error' | 'conflict';
export const FREE_BETA_CREDITS = 3;
/** Số lượt tặng thêm một lần cho góp ý đầu tiên có nội dung, và độ dài tối thiểu của nội dung đó. */
export const FEEDBACK_BONUS_CREDITS = 3;
export const FEEDBACK_BONUS_MIN_CHARS = 20;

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
  openPlanInterest: () => void;
  openUrgentBug: () => void;
  openBuyPlan: () => void;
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

export function remainingCredits(profile: UserProfile | null): number {
  if (!profile) return FREE_BETA_CREDITS;
  if (profile.aiTrialExempt || profile.plan === 'pro') return 999;
  return Math.max(0, profile.aiCredits + (profile.aiPaidCredits ?? 0) - profile.aiUsed);
}

/** Tổng lượt được cấp (thử + đã mua), dùng làm mẫu số "Còn X/Y". */
export function totalCredits(profile: UserProfile | null): number {
  return (profile?.aiCredits ?? FREE_BETA_CREDITS) + (profile?.aiPaidCredits ?? 0);
}

/** Tách số còn lại thành lượt thử và lượt đã mua (lượt thử dùng trước). */
export function creditBreakdown(profile: UserProfile | null): { trial: number; paid: number; total: number } {
  const total = remainingCredits(profile);
  if (!profile || profile.aiTrialExempt || profile.plan === 'pro') return { trial: 0, paid: 0, total };
  const trial = Math.min(total, Math.max(0, profile.aiCredits - profile.aiUsed));
  return { trial, paid: total - trial, total };
}

/** "Còn 2/3 lượt" khi chỉ có lượt thử; có lượt mua thì chỉ nói số còn lại ("Còn 62 lượt"). */
function creditsPhrase(profile: UserProfile | null): string {
  return (profile?.aiPaidCredits ?? 0) > 0 ? `Còn ${remainingCredits(profile)} lượt` : `Còn ${remainingCredits(profile)}/${totalCredits(profile)} lượt`;
}

export function trialQuotaLabel(profile: UserProfile | null): string {
  if (profile?.aiTrialExempt) return 'Miễn lượt thử AI';
  if (profile?.plan === 'pro') return 'Gói Pro';
  return `${creditsPhrase(profile)} · duyệt đề xuất không tốn lượt`;
}

/** Bản ngắn của nhãn lượt, cho chỗ hẹp như chip ở đầu khung Trợ lý. */
export function trialQuotaShort(profile: UserProfile | null): string {
  if (profile?.aiTrialExempt) return 'Miễn lượt thử AI';
  if (profile?.plan === 'pro') return 'Gói Pro';
  return `${creditsPhrase(profile)} AI`;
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
      };
      const plan = q.plan === 'free' || q.plan === 'pro' ? q.plan : base.plan;
      const aiCredits = typeof q.credits === 'number' ? q.credits : base.aiCredits;
      const aiPaidCredits = typeof q.paid_credits === 'number' ? q.paid_credits : base.aiPaidCredits;
      const aiUsed =
        typeof q.used === 'number' ? q.used : typeof q.remaining === 'number' ? Math.max(0, aiCredits + (aiPaidCredits ?? 0) - q.remaining) : base.aiUsed;
      return { profile: { ...base, plan, aiCredits, aiUsed, aiTrialExempt: q.trial_exempt ?? base.aiTrialExempt, ...(aiPaidCredits !== undefined ? { aiPaidCredits } : {}) } };
    }),

  setSyncState: (syncState, syncedAt) =>
    set((s) => ({
      syncState,
      lastSyncedAt: syncedAt ?? (syncState === 'synced' ? Date.now() : s.lastSyncedAt),
    })),

  openAuthModal: () => set({ authModalOpen: true }),
  closeAuthModal: () => set({ authModalOpen: false }),
  openFeedbackModal: () => set({ feedbackModalOpen: true, feedbackPurpose: 'general' }),
  openPlanInterest: () => set({ feedbackModalOpen: true, feedbackPurpose: 'plan-interest' }),
  openUrgentBug: () => set({ feedbackModalOpen: true, feedbackPurpose: 'urgent-bug' }),
  openBuyPlan: () => set({ feedbackModalOpen: true, feedbackPurpose: 'buy-plan' }),
  closeFeedbackModal: () => set({ feedbackModalOpen: false, feedbackPurpose: 'general' }),

  refreshProfile: async () => {
    const { user } = get();
    if (!supabase || !user) return;
    const columns = 'display_name,avatar_url,plan,ai_credits,ai_used,ai_trial_exempt';
    const read = (list: string) => supabase!.from('profiles').select(list).eq('user_id', user.id).maybeSingle();
    // cột ai_paid_credits / feedback_bonus_granted chưa có trên máy chủ cũ thì thử lại bớt cột, cuối cùng đọc như cũ
    const attempts = [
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
      },
    });
  },

  signInWithGoogle: async () => {
    if (!supabase) return { ok: false, error: 'Chưa cấu hình đăng nhập Supabase.' };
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
