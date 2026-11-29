import { FREE_BETA_CREDITS, remainingCredits, trialQuotaLabel, trialQuotaShort, useAuth } from './auth';

it('hiển thị và gỡ miễn lượt theo quota trả về từ máy chủ', () => {
  useAuth.getState().setProfile({ displayName: null, avatarUrl: null, plan: 'free', aiCredits: 10, aiUsed: 10 });
  expect(remainingCredits(useAuth.getState().profile)).toBe(0);

  useAuth.getState().setQuota({ plan: 'free', credits: 10, used: 10, remaining: 999, trial_exempt: true });
  expect(remainingCredits(useAuth.getState().profile)).toBeGreaterThan(0);
  expect(trialQuotaLabel(useAuth.getState().profile)).toBe('Miễn lượt thử AI');

  useAuth.getState().setQuota({ plan: 'free', credits: 10, used: 10, remaining: 0, trial_exempt: false });
  expect(remainingCredits(useAuth.getState().profile)).toBe(0);
  expect(trialQuotaLabel(useAuth.getState().profile)).toBe('Còn 0/10 lượt · duyệt đề xuất không tốn lượt');
  useAuth.getState().setProfile(null);
});

it('tài khoản mới có 10 lượt, nhãn nói rõ duyệt đề xuất không tốn lượt', () => {
  expect(FREE_BETA_CREDITS).toBe(10);
  const profile = { displayName: null, avatarUrl: null, plan: 'free' as const, aiCredits: 10, aiUsed: 3 };
  expect(trialQuotaLabel(profile)).toBe('Còn 7/10 lượt · duyệt đề xuất không tốn lượt');
  expect(trialQuotaShort(profile)).toBe('Còn 7/10 lượt AI');
  expect(trialQuotaLabel(null)).toBe('Còn 10/10 lượt · duyệt đề xuất không tốn lượt');
});
