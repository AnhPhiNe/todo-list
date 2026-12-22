import { mocCua, vuaTron } from './anMung';
import { emptyData } from '../store/seed';
import type { AppData, Task } from '../store/types';

const d = '2026-12-22';
const t = (id: string, status: Task['status']): Task => ({ id, title: id, labelId: 'x', duration: 30, status, date: d, start: 600, createdAt: d });
const moc = (extra: Partial<AppData>) => mocCua({ ...emptyData(), ...extra }, d);

it('Hôm nay: chỉ mừng khi vừa làm xong việc cuối, không mừng khi xóa việc còn lại', () => {
  const cu = moc({ tasks: [t('a', 'done'), t('b', 'scheduled')] });
  expect(vuaTron(cu, moc({ tasks: [t('a', 'done'), t('b', 'done')] }), '/hom-nay')).toEqual({ khoa: 'viec', so: 2 });
  expect(vuaTron(cu, moc({ tasks: [t('a', 'done')] }), '/hom-nay')).toBeNull();
  expect(vuaTron(cu, moc({ tasks: [t('a', 'done'), t('b', 'done')] }), '/hop-viec')).toBeNull();
});

it('Thói quen: đủ hết hôm nay; Mục tiêu: xong một chặng', () => {
  const h = (log: Record<string, true>) => ({ id: 'h', name: 'Đọc', labelId: 'x', perWeek: 7, log }) as AppData['habits'][number];
  expect(vuaTron(moc({ habits: [h({})] }), moc({ habits: [h({ [d]: true })] }), '/thoi-quen')?.khoa).toBe('thoi-quen');
  const g = (done: boolean) => ({ id: 'g', title: 'G', labelId: 'x', milestones: [{ id: 'm', title: 'M', tasks: [{ id: 'k', title: 'k', done }] }] }) as AppData['goals'][number];
  expect(vuaTron(moc({ goals: [g(false)] }), moc({ goals: [g(true)] }), '/muc-tieu')?.khoa).toBe('g/m');
});
