import { PLANS, bestValuePlanId, perCreditVnd, savingsPct } from './plans';

describe('giá mỗi lượt', () => {
  it('làm tròn đến chục đồng từ PLANS', () => {
    expect(PLANS.map(perCreditVnd)).toEqual([480, 390]);
  });
  it('tiết kiệm tính từ PLANS: Pro ~19%, Nhẹ không tiết kiệm', () => {
    expect(savingsPct(PLANS[1]!)).toBe(19);
    expect(savingsPct(PLANS[0]!)).toBe(0);
  });
  it('gói rẻ hơn mỗi lượt được nhãn Lợi hơn', () => {
    expect(bestValuePlanId()).toBe('pro');
    expect(bestValuePlanId([PLANS[0]!, { ...PLANS[0]!, id: 'pro' }])).toBeNull();
  });
});
