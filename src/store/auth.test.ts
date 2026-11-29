import { remainingCredits, trialQuotaLabel, useAuth } from './auth';

it('hiển thị và gỡ miễn lượt theo quota trả về từ máy chủ', () => {
  useAuth.getState().setProfile({ displayName: null, avatarUrl: null, plan: 'free', aiCredits: 2, aiUsed: 2 });
  expect(remainingCredits(useAuth.getState().profile)).toBe(0);

  useAuth.getState().setQuota({ plan: 'free', credits: 2, used: 2, remaining: 999, trial_exempt: true });
  expect(remainingCredits(useAuth.getState().profile)).toBeGreaterThan(0);
  expect(trialQuotaLabel(useAuth.getState().profile)).toBe('Miễn lượt thử AI');

  useAuth.getState().setQuota({ plan: 'free', credits: 2, used: 2, remaining: 0, trial_exempt: false });
  expect(remainingCredits(useAuth.getState().profile)).toBe(0);
  expect(trialQuotaLabel(useAuth.getState().profile)).toBe('Còn 0/2 lượt AI');
  useAuth.getState().setProfile(null);
});
