import { autoPlan } from './autoplan';
import { seedData } from '../store/seed';

const today = '2026-11-22';
const data = seedData(today);
const inbox = data.tasks.filter((t) => t.status === 'inbox');

describe('Nhịp tự xếp', () => {
  const plan = autoPlan(inbox, data.tasks, { today, now: 870 });

  it('xếp hết mọi việc trong hộp', () => {
    expect(plan.patches.size).toBe(inbox.length);
    expect(plan.today + plan.tomorrow + plan.later).toBe(inbox.length);
  });

  it('việc quá lâu đi vào Để sau', () => {
    expect(plan.patches.get('t7')?.status).toBe('later'); // 12 ngày
    expect(plan.patches.get('t8')?.status).toBe('later'); // 15 ngày
  });

  it('việc gấp hạn hôm nay xếp sớm nhất sau giờ hiện tại', () => {
    const p = plan.patches.get('t1');
    expect(p?.date).toBe(today);
    expect(p?.start).toBeGreaterThanOrEqual(885);
  });

  it('không có hai việc trùng giờ trong cùng một ngày', () => {
    const placed = [...plan.patches.entries()]
      .map(([id, p]) => ({ ...inbox.find((t) => t.id === id)!, ...p }))
      .filter((t) => t.status === 'scheduled');
    const all = [...data.tasks.filter((t) => t.status !== 'inbox' && t.start !== undefined), ...placed];
    for (const a of all) {
      for (const b of all) {
        if (a === b || a.date !== b.date) continue;
        const overlap = (a.start as number) < (b.start as number) + b.duration && (b.start as number) < (a.start as number) + a.duration;
        expect(overlap, `${a.title} và ${b.title}`).toBe(false);
      }
    }
  });

  it('việc quá hạn được xếp vào hôm nay trước việc ngày mai', () => {
    const overdue = { ...inbox[3], id: 'od', title: 'Nộp học phí', due: '2026-11-20', duration: 30 };
    const p2 = autoPlan([overdue], data.tasks, { today, now: 870 });
    expect(p2.patches.get('od')?.date).toBe(today);
  });
});
