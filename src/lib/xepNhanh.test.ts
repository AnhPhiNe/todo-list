import { doiGio, viecCanXep, xepNhanh, type BoiCanh } from './xepNhanh';
import { emptyData } from '../store/seed';
import type { AppData, Task } from '../store/types';

const nay = '2026-12-22';
const mai = '2026-12-23';
const kia = '2026-12-24';
const v = (id: string, extra: Partial<Task> = {}): Task => ({ id, title: id, labelId: 'canhan', duration: 60, status: 'inbox', createdAt: '2026-11-01', ...extra });
const co = (id: string, date: string, start: number, duration = 60): Task => v(id, { status: 'scheduled', date, start, duration });
const data = (tasks: Task[], extra: Partial<AppData> = {}): AppData => ({ ...emptyData(), tasks, ...extra });
const chay = (d: AppData, b: Partial<BoiCanh> = {}) => xepNhanh(viecCanXep(d.tasks, nay), d, { today: nay, now: 580, ngay: 'ba', buoi: 'ca', ...b });

it('hạn hôm nay xếp hôm nay, hạn ngày mai không trễ, việc còn lại rải sang ngày nhẹ; không việc nào bị đưa vào Để sau', () => {
  const kq = chay(data([v('a', { due: nay }), v('b', { due: mai }), v('c'), v('d'), v('e')]));
  expect(kq.size).toBe(5);
  expect(kq.get('a')!.date).toBe(nay);
  expect(kq.get('b')!.date <= mai).toBe(true);
  expect(new Set([...kq.values()].map((x) => x.date)).size).toBe(3);
});

it('không đè lịch có sẵn, nghỉ ít nhất 10 phút, bước 15 phút, không xếp vào giờ đã qua', () => {
  const d = data([co('x', nay, 600), v('a'), v('b'), v('c')]);
  const kq = chay(d, { ngay: 'nay' });
  const khoi = [{ start: 600, end: 660 }, ...[...kq.values()].map((x) => ({ start: x.start, end: x.start + 60 }))].sort((p, q) => p.start - q.start);
  khoi.slice(1).forEach((k, i) => expect(k.start - khoi[i]!.end).toBeGreaterThanOrEqual(10));
  for (const x of kq.values()) {
    expect(x.start % 15).toBe(0);
    expect(x.start).toBeGreaterThanOrEqual(585);
  }
});

it('chỉ xếp trong buổi đã chọn; hết chỗ thì bỏ trống để báo chưa đủ chỗ', () => {
  const kq = chay(data([v('a'), v('b'), v('c', { duration: 120 })]), { ngay: 'mai', buoi: 'toi' });
  for (const [id, x] of kq) expect([x.date, x.start >= 1110 && x.start + (id === 'c' ? 120 : 60) <= 1320]).toEqual([mai, true]);
  expect(kq.size).toBeLessThan(3);
});

it('tôn trọng điều đã nhớ và ngày đã hẹn; việc hẹn sau ba ngày tới không bị kéo về', () => {
  const nho = data([v('a'), v('b', { status: 'scheduled', date: kia }), v('xa', { status: 'scheduled', date: '2026-12-30' })], {
    memories: [{ id: 'm', text: 'Không xếp trước 14h', createdAt: nay, rule: { type: 'no_before', start: 840 } } as AppData['memories'][number]],
  });
  const kq = chay(nho);
  expect(kq.get('a')!.start).toBeGreaterThanOrEqual(840);
  expect(kq.get('b')).toMatchObject({ date: kia });
  expect(kq.has('xa')).toBe(false);
});

it('đổi giờ một việc: việc khác đứng yên, chỉ việc bị đè tìm giờ khác', () => {
  const d = data([v('a'), v('b'), v('c')]);
  const viec = viecCanXep(d.tasks, nay);
  const truoc = chay(d, { ngay: 'mai' });
  const ghim = doiGio('a', truoc.get('b')!, truoc, viec);
  const sau = chay(d, { ngay: 'mai', ghim });
  expect(sau.get('a')).toEqual(truoc.get('b'));
  expect(sau.get('c')).toEqual(truoc.get('c'));
  expect(sau.get('b')).not.toEqual(truoc.get('b'));
});
