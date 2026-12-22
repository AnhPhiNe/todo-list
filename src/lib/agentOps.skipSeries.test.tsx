import { act, render, screen } from '@testing-library/react';
import { applyOps, entityKeys } from './agentOps';
import type { AgentOp } from './agentClient';
import { buildSnapshot } from './agentSnapshot';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import { occurrence, skipSeriesDates } from '../store/repeat';
import type { AppData, Task, TaskSeries } from '../store/types';
import { ProposalTags, initialChoice, needsOptIn } from '../components/agent/proposalParts';
import type { Proposal } from '../store/assistant';

/* update_series với skip_dates: nghỉ mọi buổi của chuỗi trong các ngày người dùng nói. Khớp _propose_skip ở agent/app/tools/series.py. */

const TODAY = '2026-11-22'; // Chủ nhật
const BREAK = '2026-12-21/2027-01-03'; // T2 21/12 – CN 3/1
let n = 0;
const id = () => `new${++n}`;

const TIMETABLE: Array<[string, number[], number]> = [
  ['10A13', [0, 2], 825], ['11A15', [0], 890], ['11A15', [4], 780], ['10A15', [2, 3], 780], ['10A09', [2, 4], 935],
  ['11A14', [2], 990], ['11A14', [3], 890], ['11A07', [3, 4], 420], ['11A05', [3], 535], ['11A05', [4], 465],
  ['11A09', [3], 935], ['11A09', [4], 825], ['10A11', [3], 990],
];
const teaching: TaskSeries[] = TIMETABLE.map(([title, weekdays, start], i) => ({
  id: `rp-tkb-${i}`, title, labelId: 'viec', duration: 45, start, firstDate: '2026-11-23', until: '2027-02-14',
  cadence: 'weekly', weekdays, skipped: [],
}));
const run: TaskSeries = { id: 'rp-run', title: 'Chạy bộ', labelId: 'canhan', duration: 40, start: 360, firstDate: '2026-11-02', cadence: 'weekly', weekdays: [1, 5], skipped: [] };
const [s0] = teaching;
const data = (tasks: Task[] = []): AppData => ({ ...emptyData(), taskSeries: [...teaching, run], tasks });

const skip = (s: TaskSeries, dates: string[], args: Record<string, unknown> = {}): AgentOp => ({
  id: `op${++n}`, type: 'update_series', preview: `Nghỉ “${s.title}”`, risk: 'medium',
  args: {
    series_id: s.id, skip_dates: dates,
    source_title: s.title, source_duration: s.duration, source_label_id: s.labelId, source_first_date: s.firstDate,
    source_until: s.until ?? null, source_start: s.start ?? null, source_weekdays: s.weekdays ?? null, source_remind_before: null,
    ...(s.interval && s.interval > 1 ? { source_every_weeks: s.interval } : {}),
    ...(s.monthDay !== undefined ? { source_month_day: s.monthDay } : {}),
    ...args,
  },
});
const seriesOf = (d: AppData, sid: string) => d.taskSeries!.find((s) => s.id === sid)!;
const laterOf = ({ date: _date, start: _start, ...rest }: Task): Task => ({ ...rest, status: 'later' });
const onDays = (d: AppData, sid: string) => d.tasks.filter((t) => t.repeatSeriesId === sid).map((t) => t.repeatOn).sort();

describe('update_series: nghỉ các buổi trong khoảng ngày', () => {
  it('cả thời khóa biểu nghỉ hai tuần trong một thẻ; một lần hoàn tác khôi phục đủ', () => {
    // buổi đã dựng sẵn trước, trong và sau kỳ nghỉ
    const before = data(['2026-12-16', '2026-12-21', '2026-12-30', '2027-01-04'].map((d) => occurrence(s0, d)));
    useStore.setState({ data: before, history: [], toast: null });
    const { data: after, results } = applyOps(before, teaching.map((s) => skip(s, [BREAK])), TODAY, id);
    expect(results.filter((r) => !r.ok)).toEqual([]);
    expect(seriesOf(after, 'rp-tkb-0').skipped).toEqual(['2026-12-21', '2026-12-23', '2026-12-28', '2026-12-30']);
    expect(seriesOf(after, 'rp-tkb-1').skipped).toEqual(['2026-12-21', '2026-12-28']); // chỉ ngày chuỗi có buổi
    expect(onDays(after, 'rp-tkb-0')).toEqual(['2026-12-16', '2027-01-04']);
    // chuỗi vẫn lặp tiếp sau kỳ nghỉ, chuỗi khác không đổi
    expect(seriesOf(after, 'rp-tkb-0')).toMatchObject({ until: '2027-02-14', firstDate: '2026-11-23' });
    expect(seriesOf(after, 'rp-run')).toEqual(run);
    act(() => useStore.getState().change('Trợ lý đã áp 13 đề xuất', () => after));
    act(() => useStore.getState().undo());
    expect(useStore.getState().data).toEqual(before);
  });

  it('buổi đã sửa riêng trong kỳ nghỉ cũng nghỉ; buổi đã xong, đã dời ra ngoài hay đã gỡ khỏi lịch giữ nguyên', () => {
    const tasks: Task[] = [
      { ...occurrence(s0, '2026-12-21'), status: 'done' },
      { ...occurrence(s0, '2026-12-23'), date: '2026-12-18' }, // dời ra trước kỳ nghỉ
      { ...occurrence(s0, '2026-12-28'), start: 600 }, // đổi giờ, vẫn trong kỳ nghỉ
      laterOf(occurrence(s0, '2026-12-30')), // đã chuyển sang Để sau
    ];
    const { data: after, results } = applyOps(data(tasks), [skip(s0, [BREAK])], TODAY, id);
    expect(results[0].ok).toBe(true);
    expect(onDays(after, 'rp-tkb-0')).toEqual(['2026-12-21', '2026-12-23', '2026-12-30']);
    expect(seriesOf(after, 'rp-tkb-0').skipped).toEqual(['2026-12-28']);
  });

  it('chỉ thêm ngày chuỗi thật sự có buổi: cách tuần và hằng tháng', () => {
    const biweekly: TaskSeries = { id: 'rp-2w', title: 'Họp phụ huynh', labelId: 'viec', duration: 60, start: 1140, firstDate: '2026-11-24', cadence: 'weekly', weekdays: [1], interval: 2, skipped: [] };
    const monthly: TaskSeries = { id: 'rp-m', title: 'Học phí', labelId: 'canhan', duration: 15, start: 1200, firstDate: '2026-12-15', cadence: 'weekly', weekdays: [1], monthDay: 15, skipped: [] };
    const d = { ...data(), taskSeries: [biweekly, monthly] };
    const { data: after, results } = applyOps(d, [skip(biweekly, ['2026-12-14/2026-12-27']), skip(monthly, ['2027-01-01/2027-01-31'])], TODAY, id);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(seriesOf(after, 'rp-2w').skipped).toEqual(['2026-12-22']);
    expect(seriesOf(after, 'rp-m').skipped).toEqual(['2027-01-15']);
    const none = applyOps(d, [skip(biweekly, ['2026-12-28/2027-01-03'])], TODAY, id);
    expect(none.results[0]).toMatchObject({ ok: false, reason: 'chuỗi không còn buổi nào trong những ngày nghỉ' });
    expect(none.data).toEqual(d);
  });

  it('nhiều ngày lẻ, và thẻ duyệt muộn: phần đã qua giữ nguyên', () => {
    const { data: after } = applyOps(data(), [skip(teaching[3], ['2026-12-24', '2026-12-31'])], TODAY, id);
    expect(seriesOf(after, 'rp-tkb-3').skipped).toEqual(['2026-12-24', '2026-12-31']);
    // đề xuất soạn hôm 22/11 cho 23/11–29/11, duyệt hôm 26/11: chỉ nghỉ từ 26/11
    const late = applyOps(data([occurrence(s0, '2026-11-23'), occurrence(s0, '2026-11-25')]), [skip(s0, ['2026-11-23/2026-11-29'])], '2026-11-26', id);
    expect(late.results[0]).toMatchObject({ ok: false, reason: 'chuỗi không còn buổi nào trong những ngày nghỉ' });
    const past = applyOps(data(), [skip(s0, ['2026-11-01/2026-11-20'])], TODAY, id);
    expect(past.results[0].reason).toBe('những ngày nghỉ đã qua');
  });

  it('kiểm lại điều kiện tiên quyết và giá trị', () => {
    const d = data();
    const changed = { ...d, taskSeries: d.taskSeries!.map((s) => (s.id === s0.id ? { ...s, until: '2027-01-31' } : s)) };
    expect(applyOps(changed, [skip(s0, [BREAK])], TODAY, id).results[0].reason).toBe('chuỗi đã thay đổi từ lúc Trợ lý đọc');
    const reason = (dates: unknown, args: Record<string, unknown> = {}) =>
      applyOps(d, [skip(s0, dates as string[], args)], TODAY, id).results[0].reason;
    expect(reason([BREAK], { stop: true })).toBe('đề xuất gộp nhiều thao tác');
    expect(reason([BREAK], { duration: 50 })).toBe('đề xuất gộp nhiều thao tác');
    expect(reason(['21/12'])).toBe('ngày nghỉ không hợp lệ');
    expect(reason(['2027-01-03/2026-12-21'])).toBe('ngày nghỉ không hợp lệ');
    expect(reason([])).toBe('ngày nghỉ không hợp lệ');
    expect(reason('2026-12-21')).toBe('ngày nghỉ không hợp lệ');
    expect(reason(Array.from({ length: 9 }, (_, i) => `2026-12-0${i + 1}`))).toBe('ngày nghỉ không hợp lệ');
    expect(reason(['2026-12-01/2027-04-30'])).toBe('khoảng nghỉ quá dài');
  });

  it('không vượt trần ngày bỏ qua của một chuỗi', () => {
    const daily: TaskSeries = {
      id: 'rp-day', title: 'Uống thuốc', labelId: 'canhan', duration: 5, start: 420, firstDate: '2025-01-01', cadence: 'daily',
      skipped: Array.from({ length: 500 }, (_, i) => new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10)),
    };
    const d = { ...data(), taskSeries: [daily] };
    expect(applyOps(d, [skip(daily, ['2026-12-01/2026-12-20'])], TODAY, id).results[0].reason).toBe('chuỗi đã bỏ quá nhiều buổi');
  });

  it('skipSeriesDates không đổi gì khi không có buổi', () => {
    const d = data();
    expect(skipSeriesDates(d, 'rp-tkb-0', [['2026-12-26', '2026-12-27']])).toBe(d);
    expect(skipSeriesDates(d, 'khong-co', [['2026-12-21', '2027-01-03']])).toBe(d);
  });

  it('thẻ: dòng nghỉ có thẻ "nghỉ" và phải tự tích như mọi đề xuất xóa; khóa thực thể theo chuỗi', () => {
    const ops = [skip(s0, [BREAK]), skip(teaching[1], [BREAK])];
    render(<ProposalTags o={ops[0]} />);
    expect(screen.getByText('nghỉ')).toBeInTheDocument();
    expect(ops.every(needsOptIn)).toBe(true);
    expect([...initialChoice({ ops, state: 'pending' } as unknown as Proposal)]).toEqual([]);
    expect(entityKeys(ops[0])).toEqual(['series:rp-tkb-0']);
  });
});

it('ảnh chụp báo app áp được nghỉ khoảng ngày', () => {
  expect(buildSnapshot(data(), TODAY, 600).supportsSeriesSkip).toBe(true);
});
