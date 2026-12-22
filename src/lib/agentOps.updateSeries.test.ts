import { act } from '@testing-library/react';
import { entityKeys, applyOps } from './agentOps';
import type { AgentOp } from './agentClient';
import { buildSnapshot } from './agentSnapshot';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import { occurrence } from '../store/repeat';
import type { AppData, TaskSeries } from '../store/types';

/* update_series: Trợ lý sửa hay dừng cả chuỗi. Tham số khớp propose_update_series ở agent/app/tools/series.py. */

const TODAY = '2026-11-22'; // Chủ nhật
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
const others: TaskSeries[] = [
  { id: 'rp-run', title: 'Chạy bộ', labelId: 'canhan', duration: 40, start: 360, firstDate: '2026-11-02', cadence: 'weekly', weekdays: [1, 5], skipped: [] },
  { id: 'rp-meet', title: 'Họp tổ', labelId: 'viec', duration: 60, start: 1020, firstDate: '2026-11-04', cadence: 'weekly', weekdays: [2], skipped: [] },
];
const data = (): AppData => ({
  ...emptyData(),
  taskSeries: [...teaching, ...others],
  tasks: [occurrence(teaching[0], '2026-11-23'), occurrence(others[0], '2026-11-17'), { ...occurrence(others[0], '2026-11-03'), status: 'done' }],
});

/** Đề xuất như máy chủ dựng: thay đổi + điều kiện tiên quyết source_*. */
const update = (s: TaskSeries, args: Record<string, unknown>): AgentOp => ({
  id: `op${++n}`, type: 'update_series', preview: 'x', risk: 'low',
  args: {
    series_id: s.id, from_date: s.firstDate > TODAY ? s.firstDate : TODAY,
    source_title: s.title, source_duration: s.duration, source_label_id: s.labelId, source_first_date: s.firstDate,
    source_until: s.until ?? null, source_start: s.start ?? null, source_weekdays: s.weekdays ?? null, source_remind_before: null,
    ...args,
  },
});

describe('update_series: xóa toàn bộ lịch dạy', () => {
  it('13 chuỗi nhập hôm nay bị xóa hẳn, 2 chuỗi khác giữ nguyên, một lần hoàn tác khôi phục đủ', () => {
    const before = data();
    useStore.setState({ data: before, history: [], toast: null });
    const ops = teaching.map((s) => update(s, { stop: true }));
    const { data: after, results } = applyOps(before, ops, TODAY, id);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(after.taskSeries!.map((s) => s.id)).toEqual(['rp-run', 'rp-meet']);
    expect(after.tasks.some((t) => t.repeatSeriesId?.startsWith('rp-tkb'))).toBe(false);
    expect(after.tasks.filter((t) => t.repeatSeriesId === 'rp-run')).toHaveLength(2);
    // agentActions áp cả thẻ trong một lần change
    act(() => useStore.getState().change('Trợ lý đã áp 13 đề xuất', () => after));
    act(() => useStore.getState().undo());
    expect(useStore.getState().data).toEqual(before);
  });

  it('dừng chuỗi đã có buổi qua thì chỉ kết thúc chuỗi, giữ lịch sử', () => {
    const { data: after, results } = applyOps(data(), [update(others[0], { stop: true })], TODAY, id);
    expect(results[0].ok).toBe(true);
    expect(after.taskSeries!.find((s) => s.id === 'rp-run')).toMatchObject({ until: '2026-11-21' });
    expect(after.tasks.filter((t) => t.repeatSeriesId === 'rp-run').map((t) => t.repeatOn)).toEqual(['2026-11-17', '2026-11-03']);
  });

  it('dừng kèm sửa trường khác bị từ chối', () => {
    const { results } = applyOps(data(), [update(teaching[0], { stop: true, duration: 50 })], TODAY, id);
    expect(results[0]).toMatchObject({ ok: false, reason: 'đề xuất gộp nhiều thao tác' });
  });
});

describe('update_series: sửa cả chuỗi', () => {
  it('đổi thời lượng mọi tiết trong một thẻ', () => {
    const { data: after, results } = applyOps(data(), teaching.map((s) => update(s, { duration: 40 })), TODAY, id);
    expect(results.filter((r) => !r.ok)).toEqual([]);
    expect(after.taskSeries!.filter((s) => s.id.startsWith('rp-tkb')).every((s) => s.duration === 40)).toBe(true);
    expect(after.tasks.find((t) => t.id === 'rp-tkb-0:2026-11-23')).toMatchObject({ duration: 40 });
  });

  it('kéo dài: chỗ trùng máy chủ đã báo được chấp nhận', () => {
    // 10A15 (13:00, thứ 4) kéo dài trùng 10A13 13:45 mọi thứ 4: máy chủ gắn cờ, người dùng tự tích
    const conflicts = Array.from({ length: 12 }, (_, w) => ({ date: addWeeks('2026-11-25', w), title: '10A13', time: '13:45–14:30' }));
    const { data: after, results } = applyOps(data(), [update(teaching[3], { duration: 50, conflicts })], TODAY, id);
    expect(results[0].ok).toBe(true);
    expect(after.taskSeries!.find((s) => s.id === 'rp-tkb-3')!.duration).toBe(50);
  });

  it('kéo dài trùng giờ chưa được báo thì từ chối, không đổi dữ liệu', () => {
    const d = data();
    const { data: after, results } = applyOps(d, [update(teaching[3], { duration: 50 })], TODAY, id);
    expect(results[0]).toMatchObject({ ok: false, reason: 'buổi 2026-11-25 trùng giờ với “10A13”' });
    expect(after.taskSeries).toEqual(d.taskSeries);
  });

  it('chuỗi đã có buổi qua thì tách: phần trước hôm nay giữ thời lượng cũ', () => {
    const { data: after } = applyOps(data(), [update(others[0], { duration: 30, title: 'Chạy bộ ở hồ', until: '2027-01-31', label_id: 'hoc' })], TODAY, id);
    const [closed, branch] = after.taskSeries!.filter((s) => s.title.startsWith('Chạy bộ'));
    expect(closed).toMatchObject({ id: 'rp-run', duration: 40, until: '2026-11-21' });
    expect(branch).toMatchObject({ title: 'Chạy bộ ở hồ', duration: 30, until: '2027-01-31', firstDate: TODAY, weekdays: [1, 5] });
    expect(branch.labelId).toBe('hoc');
  });

  it('kiểm lại điều kiện tiên quyết và giá trị', () => {
    const d = data();
    const changed = { ...d, taskSeries: d.taskSeries!.map((s) => (s.id === 'rp-tkb-0' ? { ...s, duration: 60 } : s)) };
    expect(applyOps(changed, [update(teaching[0], { duration: 50 })], TODAY, id).results[0].reason).toBe('chuỗi đã thay đổi từ lúc Trợ lý đọc');
    const bad = (args: Record<string, unknown>) => applyOps(d, [update(teaching[0], args)], TODAY, id).results[0].reason;
    expect(bad({ duration: 2000 })).toBe('thời lượng không hợp lệ');
    expect(bad({ label_id: 'xyz' })).toBe('nhãn không hợp lệ');
    expect(bad({ until: '2026-11-01' })).toBe('ngày kết thúc không hợp lệ');
    expect(bad({ from_date: '2026-11-01', duration: 50 })).toBe('ngày áp dụng không hợp lệ');
    expect(bad({ duration: 45 })).toBe('chưa có thay đổi nào');
    expect(bad({ remind_before: 5000 })).toBe('số phút nhắc trước không hợp lệ');
  });

  it('bỏ ngày kết thúc và đặt nhắc riêng cho cả chuỗi', () => {
    const { data: after, results } = applyOps(data(), [update(teaching[1], { until: '', remind_before: 10 })], TODAY, id);
    expect(results[0].ok).toBe(true);
    const s = after.taskSeries!.find((x) => x.id === 'rp-tkb-1')!;
    expect(s).not.toHaveProperty('until');
    expect(s.remindBefore).toBe(10);
  });

  it('khóa thực thể theo chuỗi để thẻ mới thay mục cũ cùng chuỗi', () => {
    expect(entityKeys(update(teaching[0], { stop: true }))).toEqual(['series:rp-tkb-0']);
  });
});

it('ảnh chụp báo app áp được update_series', () => {
  expect(buildSnapshot(data(), TODAY, 600).supportsSeriesUpdate).toBe(true);
});

function addWeeks(iso: string, w: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + 7 * w);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
