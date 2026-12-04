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

  it('ưu tiên chừa tối thiểu 15 phút giữa các việc và vẫn lấp chỗ khi lịch dày', () => {
    const base = { ...inbox[3], status: 'inbox' as const, urgent: false, due: undefined, createdAt: today };
    const batch = [
      { ...base, id: 's1', title: 'Việc A', duration: 60 },
      { ...base, id: 's2', title: 'Việc B', duration: 60 },
      { ...base, id: 's3', title: 'Việc C', duration: 60 },
    ];
    const clean = autoPlan(batch, [], { today, now: 480 });
    const starts = ['s1', 's2', 's3'].map((id) => clean.patches.get(id)!.start!);
    expect(starts[0]).toBeLessThan(720);
    expect(starts[1]).toBeGreaterThanOrEqual(810);
    expect(starts[2]).toBeGreaterThanOrEqual(1110);
    expect(starts[1] - (starts[0] + 60)).toBeGreaterThanOrEqual(15);
    expect(starts[2] - (starts[1] + 60)).toBeGreaterThanOrEqual(15);
    expect(starts.every((x) => x % 15 === 0)).toBe(true);

    // Nếu ngày mai chỉ còn đúng 1 khe khít 60 phút, vẫn xếp vào thay vì đẩy sang Để sau
    const tomorrow = '2026-11-23';
    const wall = [
      { ...base, id: 'b1', status: 'scheduled' as const, date: tomorrow, start: 540, duration: 60 },
      { ...base, id: 'b2', status: 'scheduled' as const, date: tomorrow, start: 660, duration: 660 },
    ];
    const tight = autoPlan([{ ...base, id: 'tight-1', duration: 60 }], wall, { today, now: 480 });
    expect(tight.patches.get('tight-1')).toEqual({ status: 'scheduled', date: tomorrow, start: 600 });
  });
});
