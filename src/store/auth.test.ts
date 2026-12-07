import { FEEDBACK_BONUS_CREDITS, FREE_BETA_CREDITS, creditBreakdown, remainingCredits, trialQuotaLabel, trialQuotaShort, trialQuotaTiny, useAuth } from './auth';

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

it('tài khoản mới có 3 lượt, nhãn nói rõ duyệt đề xuất không tốn lượt', () => {
  expect(FREE_BETA_CREDITS).toBe(3);
  expect(FEEDBACK_BONUS_CREDITS).toBe(3);
  const profile = { displayName: null, avatarUrl: null, plan: 'free' as const, aiCredits: 5, aiUsed: 2 };
  expect(trialQuotaLabel(profile)).toBe('Còn 3/5 lượt · duyệt đề xuất không tốn lượt');
  expect(trialQuotaShort(profile)).toBe('Còn 3/5 lượt AI');
  // đầu trang Trợ lý trên điện thoại: đủ gọn để tên trang không bị bẻ dòng
  expect(trialQuotaTiny(profile)).toBe('3 lượt');
  expect(trialQuotaTiny({ ...profile, aiTrialExempt: true })).toBe('∞ lượt');
  expect(trialQuotaTiny({ ...profile, plan: 'pro' })).toBe('Pro');
  expect(trialQuotaLabel(null)).toBe('Còn 3/3 lượt · duyệt đề xuất không tốn lượt');
});

it('lượt đã mua cộng vào số còn lại và nhãn chỉ nói số còn lại', () => {
  const base = { displayName: null, avatarUrl: null, plan: 'free' as const, aiCredits: 5, aiUsed: 3 };
  expect(remainingCredits({ ...base, aiPaidCredits: 60 })).toBe(62);
  expect(remainingCredits({ ...base, aiUsed: 5, aiPaidCredits: 60 })).toBe(60);
  expect(remainingCredits({ ...base, aiUsed: 99, aiPaidCredits: 10 })).toBe(0);
  expect(trialQuotaLabel({ ...base, aiPaidCredits: 60 })).toBe('Còn 62 lượt · duyệt đề xuất không tốn lượt');
  expect(trialQuotaShort({ ...base, aiPaidCredits: 60 })).toBe('Còn 62 lượt AI');
  expect(creditBreakdown({ ...base, aiPaidCredits: 60 })).toEqual({ trial: 2, paid: 60, total: 62 });
  expect(creditBreakdown({ ...base, aiUsed: 20, aiPaidCredits: 60 })).toEqual({ trial: 0, paid: 45, total: 45 });
});

it('nhận paid_credits từ quota; không có thì giữ giá trị cũ', () => {
  useAuth.getState().setProfile({ displayName: null, avatarUrl: null, plan: 'free', aiCredits: 5, aiUsed: 1 });
  useAuth.getState().setQuota({ credits: 5, used: 1, paid_credits: 60 });
  expect(useAuth.getState().profile?.aiPaidCredits).toBe(60);
  expect(remainingCredits(useAuth.getState().profile)).toBe(64);
  useAuth.getState().setQuota({ credits: 5, used: 2 });
  expect(useAuth.getState().profile?.aiPaidCredits).toBe(60);
  useAuth.getState().setQuota({ credits: 5, remaining: 40, paid_credits: 60 });
  expect(useAuth.getState().profile?.aiUsed).toBe(25);
  useAuth.getState().setProfile(null);
});
