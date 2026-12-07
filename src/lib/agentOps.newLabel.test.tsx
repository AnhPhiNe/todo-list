import { act, render, screen } from '@testing-library/react';
import { applyOps } from './agentOps';
import type { AgentOp } from './agentClient';
import { buildSnapshot } from './agentSnapshot';
import { CompactLine, SERIES_GROUP, groupTitle, opLabelColor } from '../components/agent/proposalParts';
import { LABEL_SWATCHES, nextLabelColor } from '../store/labelColors';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import type { AppData } from '../store/types';

/* new_label: Trợ lý đề xuất tạo nhãn mới cho cả nhóm việc / chuỗi; app tạo MỘT nhãn khi áp, trong cùng một lần hoàn tác. */

const TODAY = '2026-11-22';
let n = 0;
const id = () => `x${++n}`;
const series = (title: string, weekdays: number[], start: number, args: Record<string, unknown> = {}): AgentOp => ({
  id: `op${++n}`, type: 'add_series', preview: 'Tạo chuỗi', risk: 'low',
  args: { title, first_date: '2026-11-23', until: '2027-02-14', weekdays, start, duration: 45, ...args },
});
const task = (title: string, args: Record<string, unknown> = {}): AgentOp => ({
  id: `op${++n}`, type: 'add_task', preview: 'Thêm', risk: 'low', args: { title, duration: 30, ...args },
});

describe('nhãn mới khi áp đề xuất', () => {
  it('nhiều đề xuất cùng tên nhãn mới (khác dấu, hoa thường) chỉ tạo một nhãn, màu gợi ý chưa dùng; một lần hoàn tác', () => {
    const before: AppData = emptyData();
    useStore.setState({ data: before, history: [], toast: null });
    const ops = [
      series('10A13', [0, 2], 825, { new_label: 'Lịch dạy' }),
      series('11A05', [3], 535, { new_label: 'lich  DAY' }),
      task('Họp phụ huynh', { new_label: 'LỊCH DẠY' }),
    ];
    const { data: after, results } = applyOps(before, ops, TODAY, id);
    expect(results.every((r) => r.ok)).toBe(true);
    const added = after.labels.filter((l) => !before.labels.some((b) => b.id === l.id));
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ name: 'Lịch dạy', color: nextLabelColor(before.labels) });
    expect(after.taskSeries!.every((s) => s.labelId === added[0].id)).toBe(true);
    expect(after.tasks.find((t) => t.title === 'Họp phụ huynh')!.labelId).toBe(added[0].id);
    act(() => useStore.getState().change('Trợ lý đã áp 3 đề xuất', () => after));
    act(() => useStore.getState().undo());
    expect(useStore.getState().data).toEqual(before);
  });

  it('trùng tên nhãn có sẵn thì dùng lại, không tạo nhãn', () => {
    const d: AppData = { ...emptyData(), labels: [...emptyData().labels, { id: 'ld', name: 'Lịch Dạy', color: '#6FD3E0' }] };
    const { data: after } = applyOps(d, [series('10A13', [0], 825, { new_label: 'lịch dạy' }), task('Chấm bài', { new_label: 'Lich day' })], TODAY, id);
    expect(after.labels).toEqual(d.labels);
    expect(after.taskSeries![0].labelId).toBe('ld');
    expect(after.tasks[0].labelId).toBe('ld');
  });

  it('đề xuất hỏng không để lại nhãn; tên nhãn sai bị từ chối', () => {
    const d = emptyData();
    const { data: after, results } = applyOps(d, [series('X', [0], 3, { new_label: 'Nhóm' }), task('Y', { new_label: 'x'.repeat(31) })], TODAY, id);
    expect(results.map((r) => r.ok)).toEqual([false, false]);
    expect(results[1].reason).toBe('tên nhãn mới không hợp lệ');
    expect(after.labels).toEqual(d.labels);
  });

  it('dùng hết màu gợi ý thì xoay vòng', () => {
    const full = LABEL_SWATCHES.map((color, i) => ({ id: `c${i}`, name: `N${i}`, color }));
    expect(nextLabelColor(full)).toBe(LABEL_SWATCHES[full.length % LABEL_SWATCHES.length]);
    expect(nextLabelColor([{ color: LABEL_SWATCHES[0].toLowerCase() }])).toBe(LABEL_SWATCHES[1]);
  });

  it('ảnh chụp báo app tạo được nhãn mới', () => {
    expect(buildSnapshot(emptyData(), TODAY, 600).supportsNewLabel).toBe(true);
  });
});

describe('thẻ đề xuất hiện tên nhãn mới', () => {
  it('nhóm chuỗi ghi nhãn mới một lần ở tiêu đề; dòng lẻ và việc mới ghi ở dòng', () => {
    const ops = [series('a', [0], 420, { new_label: 'Lịch dạy' }), series('b', [1], 480, { new_label: 'Lịch dạy' })];
    // năm chỉ hiện khi khác năm hiện tại
    expect(groupTitle(SERIES_GROUP, ops)).toMatch(/^Lịch lặp · đến 14\/2(\/2027)? · nhãn mới “Lịch dạy”$/);
    render(<><CompactLine o={ops[0]} /><CompactLine o={task('Họp', { new_label: 'Lịch dạy', date: '2026-11-28', start: 600 })} /></>);
    expect(screen.getAllByText(/nhãn mới “Lịch dạy”/)).toHaveLength(2);
  });

  it('vạch màu: màu nhãn cùng tên nếu có, không thì màu app sẽ chọn', () => {
    const labels = emptyData().labels;
    expect(opLabelColor(task('Họp', { new_label: 'Lịch dạy' }), [], labels)).toBe(nextLabelColor(labels));
    expect(opLabelColor(task('Họp', { new_label: labels[1].name.toUpperCase() }), [], labels)).toBe(labels[1].color);
  });
});
