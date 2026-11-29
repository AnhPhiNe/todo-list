import { dismissPlanInterest, recordAppliedReplan, shouldAskPlanInterest } from './betaInterest';

it('chỉ hỏi khi có hai lượt xếp lại khác nhau và chỉ ghi nhận theo tài khoản', () => {
  localStorage.clear();
  recordAppliedReplan('a', 'thread-1');
  recordAppliedReplan('a', 'thread-1');
  expect(shouldAskPlanInterest('a')).toBe(false);
  recordAppliedReplan('a', 'thread-2');
  expect(shouldAskPlanInterest('a')).toBe(true);
  expect(shouldAskPlanInterest('b')).toBe(false);
  dismissPlanInterest('a');
  expect(shouldAskPlanInterest('a')).toBe(false);
});
