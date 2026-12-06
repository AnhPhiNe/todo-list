import { remindText, seriesRuleText } from '../components/agent/proposalParts';
import type { AgentOp } from '../lib/agentClient';
import { applyOps } from '../lib/agentOps';
import { parseQuickAdd } from '../lib/quickadd';
import { computeReminders } from '../lib/reminders';
import { draftFromTask, evaluateDraft } from '../lib/taskEdit';
import {
  createSeries, defaultSeriesUntil, extendRepeatingTasks, followsSeriesTemplate, moveSeriesFrom, occurrence,
  pruneStrayOccurrences, repeatDates, repeatSummary, rescheduleSeriesFrom, setSeriesRemind,
} from './repeat';
import { CORE_LABELS, emptyData } from './seed';
import { appDataSchema, type AppData, type Task, type TaskSeries } from './types';

/* Dạng dữ liệu (xem src/store/types.ts): cách tuần là cadence 'weekly' + interval, hằng tháng là cadence 'weekly' + monthDay.
   Không có giá trị cadence mới nên bản app cũ vẫn đọc được chuỗi (hiểu thành hằng tuần) thay vì bỏ chuỗi. */

const base: TaskSeries = {
  id: 's', title: 'Họp nhóm', labelId: 'viec', duration: 60, start: 900, firstDate: '2026-11-23',
  until: '2027-03-31', cadence: 'weekly', weekdays: [0], skipped: [],
};
const series = (over: Partial<TaskSeries> = {}): TaskSeries => ({ ...base, ...over });
const on = { enabled: true, leadMinutes: 10 as const, habits: true };
const NOW = new Date(2026, 11, 7, 9, 0, 0); // T2 7/12/2026 09:00
const TODAY = '2026-11-22';
let n = 0;
const id = () => `new${++n}`;
const op = (o: Partial<AgentOp> & Pick<AgentOp, 'type' | 'args'>): AgentOp => ({ id: `op${++n}`, preview: 'x', risk: 'low', ...o });

describe('dữ liệu cũ và dữ liệu mới', () => {
  it('dữ liệu dạng cũ đọc rồi ghi lại không đổi', () => {
    const task: Task = {
      id: 's:2026-11-23', title: 'Họp nhóm', labelId: 'viec', duration: 60, status: 'scheduled', date: '2026-11-23', start: 900,
      createdAt: '2026-11-22', repeatSeriesId: 's', repeatOn: '2026-11-23',
    };
    const old = { ...emptyData(), taskSeries: [base], tasks: [task] };
    const parsed = appDataSchema.parse(JSON.parse(JSON.stringify(old)));
    expect(parsed.taskSeries).toEqual([base]);
    expect(parsed.tasks).toEqual([task]);
    expect(parsed.taskSeries![0]).not.toHaveProperty('interval');
    expect(parsed.tasks[0]).not.toHaveProperty('remindBefore');
  });

  it('chuỗi mới vẫn qua bộ đọc khoan dung (bản cũ không bỏ chuỗi) và giá trị lạ không làm hỏng dữ liệu', () => {
    const fresh = [series({ interval: 2 }), series({ id: 'm', monthDay: 31 }), series({ id: 'r', remindBefore: 30 })];
    expect(appDataSchema.parse({ ...emptyData(), taskSeries: fresh }).taskSeries).toEqual(fresh);
    expect(fresh.every((s) => s.cadence === 'weekly')).toBe(true); // bản cũ chỉ bỏ chuỗi có cadence lạ
    const odd = appDataSchema.parse({ ...emptyData(), taskSeries: [{ ...base, interval: 99, monthDay: 0, remindBefore: -5 }] });
    expect(odd.taskSeries).toHaveLength(1);
    expect(repeatDates(odd.taskSeries![0], '2026-11-23', '2026-12-06')).toEqual(['2026-11-23', '2026-11-30']);
  });
});

describe('mẫu lặp cách tuần và hằng tháng', () => {
  it('cách tuần theo tuần mốc chứa ngày bắt đầu', () => {
    const s = series({ firstDate: '2026-11-25', weekdays: [0, 2], interval: 2 });
    expect(repeatDates(s, '2026-11-23', '2026-12-20')).toEqual(['2026-11-25', '2026-12-07', '2026-12-09']);
    expect(repeatSummary(s)).toBe('Cách tuần · T2, T4');
    expect(repeatSummary(series({ interval: 3, weekdays: [3] }))).toBe('3 tuần một lần · T5');
  });

  it('hằng tháng ngày 31 rơi vào ngày cuối các tháng ngắn rồi quay lại 31', () => {
    const s = series({ firstDate: '2027-01-31', weekdays: [6], monthDay: 31, until: '2027-12-31' });
    expect(repeatDates(s, '2027-01-01', '2027-05-31')).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
    expect(repeatSummary(s)).toBe('Ngày 31 hằng tháng');
    const data = extendRepeatingTasks(createSeries(emptyData(), s), '2027-02-20', '2027-03-05');
    expect(data.tasks.map((t) => t.date)).toEqual(['2027-01-31', '2027-02-28']);
  });

  it('ngày kết thúc mặc định là 12 chu kỳ', () => {
    expect(defaultSeriesUntil('2026-11-23')).toBe('2027-02-14');
    expect(defaultSeriesUntil('2026-11-23', { cadence: 'weekly', interval: 2 })).toBe('2027-05-09');
    expect(defaultSeriesUntil('2027-01-31', { cadence: 'weekly', monthDay: 31 })).toBe('2028-01-30');
  });

  it('dọn buổi lạc do bản app cũ sinh theo hằng tuần, giữ buổi người dùng đã sửa', () => {
    const s = series({ interval: 2 });
    const stray = occurrence(s, '2026-11-30');
    const edited = { ...occurrence(s, '2026-12-14'), start: 1000 };
    const data: AppData = { ...emptyData(), taskSeries: [s], tasks: [occurrence(s, '2026-11-23'), stray, edited] };
    const pruned = pruneStrayOccurrences(data);
    expect(pruned.tasks.map((t) => t.id)).toEqual(['s:2026-11-23', 's:2026-12-14']);
  });

  it('dời chuỗi hằng tháng từ một buổi: nhánh mới lặp theo ngày mới', () => {
    const s = series({ id: 'tien', firstDate: '2026-11-30', weekdays: [0], monthDay: 30 });
    const data = extendRepeatingTasks(createSeries(emptyData(), s), '2026-12-01', '2027-01-31');
    const moved = moveSeriesFrom(data, 'tien:2026-12-30', '2027-01-05', 900, 'b');
    const fresh = moved.taskSeries!.find((x) => x.id === 'b')!;
    expect(fresh).toMatchObject({ monthDay: 5, firstDate: '2027-01-05' });
    expect(moved.taskSeries!.find((x) => x.id === 'tien')!.until).toBe('2026-12-29');
  });

  it('đổi lịch chuỗi cách tuần giữ pha, chuyển cả nhắc riêng', () => {
    const s = series({ id: 'hop', interval: 2, remindBefore: 20 });
    const data = createSeries(emptyData(), s);
    const next = rescheduleSeriesFrom(data, 'hop', '2026-12-01', [0], 960, 'hop2', 45);
    const fresh = next.taskSeries!.find((x) => x.id === 'hop2')!;
    expect(fresh).toMatchObject({ firstDate: '2026-12-07', interval: 2, start: 960, remindBefore: 45 });
    const cleared = rescheduleSeriesFrom(data, 'hop', '2026-12-01', [0], 900, 'hop3', null).taskSeries!.find((x) => x.id === 'hop3')!;
    expect(cleared).not.toHaveProperty('remindBefore');
  });
});

describe('nhắc riêng từng việc', () => {
  const task = (over: Partial<Task>): Task => ({
    id: 't1', title: 'Gọi điện', labelId: 'viec', duration: 30, status: 'scheduled', date: '2026-12-07', start: 14 * 60, createdAt: '2026-12-01', ...over,
  });

  it('nhắc riêng của việc thắng cài đặt chung, 0 là đúng giờ', () => {
    const data = { ...emptyData(), tasks: [task({ remindBefore: 45 }), task({ id: 't2', remindBefore: 0 }), task({ id: 't3' })] };
    const byId = Object.fromEntries(computeReminders(data, NOW, on).map((r) => [r.key.split(':')[1], r]));
    expect(new Date(byId.t1.fire_at).getTime()).toBe(new Date(2026, 11, 7, 13, 15).getTime());
    expect(new Date(byId.t2.fire_at).getTime()).toBe(new Date(2026, 11, 7, 14, 0).getTime());
    expect(new Date(byId.t3.fire_at).getTime()).toBe(new Date(2026, 11, 7, 13, 50).getTime());

  });

  it('buổi lặp theo nhắc của chuỗi, kể cả buổi bản cũ sinh ra không có trường nhắc', () => {
    const s = series({ id: 'hop', firstDate: '2026-12-07', remindBefore: 30 });
    const legacy = occurrence(s, '2026-12-07');
    expect(legacy).not.toHaveProperty('remindBefore'); // buổi không chép nhắc của chuỗi
    expect(followsSeriesTemplate(legacy, s)).toBe(true);
    expect(followsSeriesTemplate({ ...legacy, remindBefore: 30 }, s)).toBe(true); // bản trước đã chép sang
    expect(followsSeriesTemplate({ ...legacy, remindBefore: 15 }, s)).toBe(false); // nhắc riêng của buổi
    const [r] = computeReminders({ ...emptyData(), taskSeries: [s], tasks: [legacy] }, NOW, on);
    expect(new Date(r.fire_at).getTime()).toBe(new Date(2026, 11, 7, 14, 30).getTime());
  });

  it('đổi nhắc trong ô sửa việc; với buổi lặp thì đổi cả chuỗi', () => {
    const t = task({ remindBefore: 15 });
    const draft = draftFromTask(t);
    expect(draft.remind).toBe('15');
    expect(evaluateDraft(t, { ...draft, remind: '' }).patch).toMatchObject({ remindBefore: undefined });
    expect(evaluateDraft(t, { ...draft, remind: '60' }).patch).toMatchObject({ remindBefore: 60 });
    const s = series({ id: 'hop', firstDate: '2026-12-07' });
    const data = extendRepeatingTasks(createSeries(emptyData(), s), '2026-12-07', '2026-12-21');
    const next = setSeriesRemind(data, 'hop', 5);
    expect(next.taskSeries![0].remindBefore).toBe(5);
    expect(next.tasks.every((x) => !('remindBefore' in x))).toBe(true);
  });
});

describe('gõ nhanh', () => {
  const ctx = { today: '2026-12-01', labels: CORE_LABELS };
  const p = (s: string) => parseQuickAdd(s, ctx);

  it('hiểu cách tuần, N tuần một lần, hằng tháng và nhắc trước', () => {
    expect(p('họp nhóm cách tuần thứ 2 9h')).toMatchObject({ title: 'Họp nhóm', date: '2026-12-07', start: 540, repeat: { cadence: 'weekly', weekdays: [0], interval: 2 } });
    expect(p('dọn kho 3 tuần một lần thứ 5 8h')).toMatchObject({ date: '2026-12-03', repeat: { cadence: 'weekly', weekdays: [3], interval: 3 } });
    expect(p('đóng tiền nhà hằng tháng ngày 5 9h')).toMatchObject({ title: 'Đóng tiền nhà', date: '2026-12-05', repeat: { cadence: 'weekly', monthDay: 5 } });
    expect(p('gọi mẹ 20h nhắc trước 15 phút')).toMatchObject({ title: 'Gọi mẹ', start: 1200, remindBefore: 15 });
    expect(p('họp 9h nhắc đúng giờ').remindBefore).toBe(0);
    expect(p('ôn thi trong 2 tuần').repeat).toBeUndefined();
  });
});

describe('Trợ lý đề xuất chuỗi và nhắc riêng', () => {
  it('áp đề xuất chuỗi cách tuần có nhắc riêng', () => {
    const add = op({ type: 'add_series', args: { title: 'Họp nhóm', first_date: '2026-11-26', weekdays: [3], every_weeks: 2, start: 900, duration: 60, remind_before: 30 } });
    const { data, results } = applyOps(emptyData(), [add], TODAY, id);
    expect(results[0]).toMatchObject({ ok: true });
    const [s] = data.taskSeries!;
    expect(s).toMatchObject({ cadence: 'weekly', weekdays: [3], interval: 2, remindBefore: 30, until: '2027-05-12' });
    expect(repeatDates(s, '2026-11-23', '2026-12-31')).toEqual(['2026-11-26', '2026-12-10', '2026-12-24']);
  });

  it('áp đề xuất chuỗi hằng tháng ngày 31', () => {
    const add = op({ type: 'add_series', args: { title: 'Đóng tiền', first_date: '2027-01-31', monthly: true, month_day: 31, weekdays: [6], start: 540, duration: 30 } });
    const { data, results } = applyOps(emptyData(), [add], TODAY, id);
    expect(results[0]).toMatchObject({ ok: true });
    const [s] = data.taskSeries!;
    expect(s).toMatchObject({ monthDay: 31, until: '2028-01-30' });
    expect(s).not.toHaveProperty('interval');
    expect(repeatDates(s, '2027-01-01', '2027-04-30')).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  });

  it('áp nhắc riêng khi thêm và sửa việc; -1 bỏ nhắc riêng', () => {
    const add = op({ type: 'add_task', args: { title: 'Gọi mẹ', duration: 15, date: '2026-11-23', start: 1200, remind_before: 5 } });
    const first = applyOps(emptyData(), [add], TODAY, id);
    expect(first.results[0]).toMatchObject({ ok: true });
    const t = first.data.tasks.find((x) => x.title === 'Gọi mẹ')!;
    expect(t.remindBefore).toBe(5);
    const clear = op({ type: 'update_task', args: { task_id: t.id, remind_before: -1 } });
    const second = applyOps(first.data, [clear], TODAY, id);
    expect(second.results[0]).toMatchObject({ ok: true });
    expect(second.data.tasks.find((x) => x.id === t.id)).not.toHaveProperty('remindBefore');
    const bad = op({ type: 'add_task', args: { title: 'X', duration: 15, date: '2026-11-23', start: 1200, remind_before: 5000 } });
    expect(applyOps(emptyData(), [bad], TODAY, id).results[0]).toMatchObject({ ok: false });
  });

  it('từ chối đề xuất của máy chủ cũ trên chuỗi cách tuần (thiếu source_every_weeks)', () => {
    const s = series({ id: 'hop', interval: 2, firstDate: '2026-11-23', until: '2027-01-31' });
    const data = { ...emptyData(), taskSeries: [s] };
    const resched = op({
      type: 'reschedule_series',
      args: {
        series_id: 'hop', from_date: TODAY, first_date: '2026-11-23', weekdays: [2], start: 900, until: s.until,
        source_weekdays: [0], source_start: 900, source_first_date: s.firstDate, source_until: s.until, source_cadence: 'weekly', source_duration: 60,
      },
    });
    expect(applyOps(data, [resched], TODAY, id).results[0]).toMatchObject({ ok: false, reason: 'chuỗi đã thay đổi từ lúc Trợ lý đọc' });
    const ok = applyOps(data, [{ ...resched, id: 'again', args: { ...resched.args, every_weeks: 2, source_every_weeks: 2 } }], TODAY, id);
    expect(ok.results[0]).toMatchObject({ ok: true });
    expect(ok.data.taskSeries!.find((x) => x.id !== 'hop')).toMatchObject({ interval: 2, weekdays: [2] });
  });
});

describe('thẻ đề xuất', () => {
  it('ghi mẫu lặp và nhắc riêng gọn trên dòng đề xuất', () => {
    const a = (args: Record<string, unknown>) => op({ type: 'add_series', args: { first_date: '2026-11-26', weekdays: [3], ...args } });
    expect(seriesRuleText(a({}))).toBe('T5');
    expect(seriesRuleText(a({ every_weeks: 2 }))).toBe('Cách tuần · T5');
    expect(seriesRuleText(a({ monthly: true, month_day: 31, first_date: '2027-01-31', weekdays: [6] }))).toBe('Ngày 31 hằng tháng');
    expect(remindText(a({ remind_before: 10 }))).toBe(' · nhắc 10′');
    expect(remindText(a({ remind_before: 0 }))).toBe(' · nhắc đúng giờ');
    expect(remindText(a({}))).toBe('');
  });
});
