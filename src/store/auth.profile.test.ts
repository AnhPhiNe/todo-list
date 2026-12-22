import type { User } from '@supabase/supabase-js';
import { useAuth } from './auth';

const db = vi.hoisted(() => ({ lists: [] as string[], withBonusColumn: true, withPaidColumn: true, withDailyColumns: true }));

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    from: () => ({
      select: (list: string) => ({
        eq: () => ({
          maybeSingle: async () => {
            db.lists.push(list);
            if (list.includes('feedback_bonus_granted') && !db.withBonusColumn) return { data: null, error: { code: '42703' } };
            if (list.includes('ai_paid_credits') && !db.withPaidColumn) return { data: null, error: { code: '42703' } };
            if (list.includes('ai_daily_used') && !db.withDailyColumns) return { data: null, error: { code: '42703' } };
            return {
              data: {
                display_name: 'An', avatar_url: null, plan: 'free', ai_credits: 15, ai_used: 4, ai_trial_exempt: false,
                ...(list.includes('ai_paid_credits') ? { ai_paid_credits: 60 } : {}),
                ...(list.includes('feedback_bonus_granted') ? { feedback_bonus_granted: true } : {}),
                ...(list.includes('ai_daily_used') ? { ai_daily_day: '2026-12-21', ai_daily_used: 2 } : {}),
              },
              error: null,
            };
          },
        }),
      }),
    }),
  },
}));

beforeEach(() => {
  db.lists = [];
  db.withPaidColumn = true;
  db.withDailyColumns = true;
  useAuth.setState({ user: { id: 'u1' } as User, profile: null });
});

it('đọc cờ đã nhận lượt tặng góp ý khi cột có sẵn', async () => {
  db.withBonusColumn = true;
  await useAuth.getState().refreshProfile();
  expect(useAuth.getState().profile).toMatchObject({ aiCredits: 15, aiUsed: 4, feedbackBonusGranted: true });
});

it('cột chưa có trên máy chủ thì đọc lại phần còn lại, không mất hồ sơ', async () => {
  db.withBonusColumn = false;
  await useAuth.getState().refreshProfile();
  expect(db.lists).toHaveLength(3);
  expect(useAuth.getState().profile).toMatchObject({ aiCredits: 15, aiUsed: 4 });
  expect(useAuth.getState().profile?.feedbackBonusGranted).toBeUndefined();
});

it('đọc lượt đã mua khi cột có sẵn', async () => {
  db.withBonusColumn = true;
  await useAuth.getState().refreshProfile();
  expect(useAuth.getState().profile).toMatchObject({ aiPaidCredits: 60, feedbackBonusGranted: true });
});

it('cột lượt đã mua chưa có thì vẫn đọc được hồ sơ, không có aiPaidCredits', async () => {
  db.withBonusColumn = true;
  db.withPaidColumn = false;
  await useAuth.getState().refreshProfile();
  expect(useAuth.getState().profile).toMatchObject({ aiCredits: 15, aiUsed: 4, feedbackBonusGranted: true });
  expect(useAuth.getState().profile?.aiPaidCredits).toBeUndefined();
});

it('đọc lượt ngày khi máy chủ có cột lượt ngày; chưa có thì không có lượt ngày', async () => {
  db.withBonusColumn = true;
  await useAuth.getState().refreshProfile();
  expect(useAuth.getState().profile).toMatchObject({ aiDailyLimit: 3, aiDailyDay: '2026-12-21', aiDailyUsed: 2 });
  db.withDailyColumns = false;
  useAuth.setState({ profile: null });
  await useAuth.getState().refreshProfile();
  expect(useAuth.getState().profile?.aiDailyLimit).toBeUndefined();
});
