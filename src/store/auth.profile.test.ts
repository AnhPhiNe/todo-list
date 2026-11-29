import type { User } from '@supabase/supabase-js';
import { useAuth } from './auth';

const db = vi.hoisted(() => ({ lists: [] as string[], withBonusColumn: true }));

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    from: () => ({
      select: (list: string) => ({
        eq: () => ({
          maybeSingle: async () => {
            db.lists.push(list);
            if (list.includes('feedback_bonus_granted') && !db.withBonusColumn) return { data: null, error: { code: '42703' } };
            return {
              data: {
                display_name: 'An', avatar_url: null, plan: 'free', ai_credits: 15, ai_used: 4, ai_trial_exempt: false,
                ...(list.includes('feedback_bonus_granted') ? { feedback_bonus_granted: true } : {}),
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
  expect(db.lists).toHaveLength(2);
  expect(useAuth.getState().profile).toMatchObject({ aiCredits: 15, aiUsed: 4 });
  expect(useAuth.getState().profile?.feedbackBonusGranted).toBeUndefined();
});
