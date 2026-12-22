import { FREE_BETA_CREDITS, FREE_DAILY_TURNS, creditBreakdown, dailyLeft, remainingCredits, trialQuotaLabel, trialQuotaShort, trialQuotaTiny, useAuth, vnToday } from './auth';

it('hiển thị và gỡ miễn lượt theo quota trả về từ máy chủ', () => {
  useAuth.getState().setProfile({ displayName: null, avatarUrl: null, plan: 'free', aiCredits: 10, aiUsed: 10 });
  expect(remainingCredits(useAuth.getState().profile)).toBe(0);

  useAuth.getState().setQuota({ plan: 'free', credits: 10, used: 10, remaining: 999, trial_exempt: true });
  expect(remainingCredits(useAuth.getState().profile)).toBeGreaterThan(0);
  expect(trialQuotaLabel(useAuth.getState().profile)).toBe('Miễn lượt thử AI');

  useAuth.getState().setQuota({ plan: 'free', credits: 10, used: 10, remaining: 0, trial_exempt: false });
  expect(remainingCredits(useAuth.getState().profile)).toBe(0);
  expect(trialQuotaLabel(useAuth.getState().profile)).toBe('Còn 0 lượt · duyệt đề xuất không tốn lượt');
  useAuth.getState().setProfile(null);
});

it('mỗi ngày 3 lượt miễn phí, nhãn nói rõ là lượt hôm nay', () => {
  expect(FREE_BETA_CREDITS).toBe(0);
  expect(FREE_DAILY_TURNS).toBe(3);
  const today = vnToday();
  const profile = { displayName: null, avatarUrl: null, plan: 'free' as const, aiCredits: 0, aiUsed: 0, aiDailyLimit: 3, aiDailyDay: today, aiDailyUsed: 1 };
  expect(trialQuotaLabel(profile)).toBe('Còn 2/3 lượt hôm nay · duyệt đề xuất không tốn lượt');
  expect(trialQuotaShort(profile)).toBe('Còn 2/3 lượt hôm nay AI');
  // đầu trang Trợ lý trên điện thoại: đủ gọn để tên trang không bị bẻ dòng
  expect(trialQuotaTiny(profile)).toBe('2 lượt');
  expect(trialQuotaTiny({ ...profile, aiTrialExempt: true })).toBe('∞ lượt');
  expect(trialQuotaTiny({ ...profile, plan: 'pro' })).toBe('Pro');
  expect(trialQuotaLabel(null)).toBe('Còn 3/3 lượt hôm nay · duyệt đề xuất không tốn lượt');
  // sang ngày mới thì lượt đã dùng của hôm qua không còn tính
  expect(dailyLeft({ ...profile, aiDailyDay: '2000-01-01', aiDailyUsed: 3 })).toBe(3);
  expect(dailyLeft({ ...profile, aiDailyUsed: 3 })).toBe(0);
  expect(vnToday(new Date('2026-12-21T17:30:00Z'))).toBe('2026-12-22');
});

it('nhận lượt ngày từ quota của máy chủ', () => {
  useAuth.getState().setProfile({ displayName: null, avatarUrl: null, plan: 'free', aiCredits: 0, aiUsed: 0 });
  useAuth.getState().setQuota({ plan: 'free', credits: 0, used: 0, remaining: 1, daily_limit: 3, daily_used: 2 });
  const profile = useAuth.getState().profile;
  expect(profile?.aiDailyDay).toBe(vnToday());
  expect(remainingCredits(profile)).toBe(1);
  useAuth.getState().setProfile(null);
});

it('lượt đã mua cộng vào số còn lại và nhãn chỉ nói số còn lại', () => {
  const base = { displayName: null, avatarUrl: null, plan: 'free' as const, aiCredits: 5, aiUsed: 3 };
  expect(remainingCredits({ ...base, aiPaidCredits: 60 })).toBe(62);
  expect(remainingCredits({ ...base, aiUsed: 5, aiPaidCredits: 60 })).toBe(60);
  expect(remainingCredits({ ...base, aiUsed: 99, aiPaidCredits: 10 })).toBe(0);
  expect(trialQuotaLabel({ ...base, aiPaidCredits: 60 })).toBe('Còn 62 lượt · duyệt đề xuất không tốn lượt');
  expect(trialQuotaShort({ ...base, aiPaidCredits: 60 })).toBe('Còn 62 lượt AI');
  expect(creditBreakdown({ ...base, aiPaidCredits: 60 })).toEqual({ daily: 0, reserve: 62, total: 62 });
  expect(creditBreakdown({ ...base, aiUsed: 20, aiPaidCredits: 60, aiDailyLimit: 3 })).toEqual({ daily: 3, reserve: 45, total: 48 });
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
