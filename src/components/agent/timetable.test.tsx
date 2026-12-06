import { render, screen } from '@testing-library/react';
import type { AgentOp } from '../../lib/agentClient';
import { applyOps, entityKeys } from '../../lib/agentOps';
import { emptyData } from '../../store/seed';
import { groupSteps } from './AgentChat';
import { CompactLine, SERIES_GROUP, conflictText, groupByDay, groupTitle } from './proposalParts';

let n = 0;
const series = (title: string, weekdays: number[], start: number, extra: Record<string, unknown> = {}): AgentOp => ({
  id: `s${++n}`,
  type: 'add_series',
  preview: 'Tạo chuỗi · …',
  risk: 'low',
  args: { title, first_date: '2026-11-23', until: '2027-02-28', weekdays, start, duration: 45, ...extra },
});

describe('thời khóa biểu (nhiều chuỗi lặp)', () => {
  it('nhóm riêng "Lịch lặp hằng tuần", xếp theo thứ rồi theo giờ', () => {
    const ops = [series('Dạy 11A05', [4], 465), series('Dạy 10A13', [0, 2], 825), series('Dạy 11A07', [3, 4], 420), series('Dạy 11A15', [0], 890)];
    const [[key, rows]] = groupByDay(ops);
    expect(key).toBe(SERIES_GROUP);
    expect(rows.map((o) => o.args.title)).toEqual(['Dạy 10A13', 'Dạy 11A15', 'Dạy 11A07', 'Dạy 11A05']);
  });

  it('mỗi chuỗi một dòng gọn: giờ, tên, các thứ và ngày kết thúc', () => {
    render(<CompactLine o={series('Dạy 11A07', [3, 4], 420)} />);
    expect(screen.getByText('07:00')).toBeInTheDocument();
    expect(screen.getByText(/T5, T6 · đến 28\/2/)).toBeInTheDocument();
    expect(screen.queryByText(/Tạo chuỗi/)).not.toBeInTheDocument();
    // trong nhóm, ngày kết thúc chung chỉ ghi một lần ở tiêu đề
    expect(groupTitle(SERIES_GROUP, [series('a', [0], 420), series('b', [1], 480)])).toBe('Lịch lặp hằng tuần · đến 28/2');
  });

  it('nhiều buổi trùng cùng một việc thì gom theo tên', () => {
    const clash = Array.from({ length: 24 }, (_, i) => ({ date: `2026-12-${String(10 + (i % 18)).padStart(2, '0')}`, title: 'Thức dậy', time: '07:00–07:15' }));
    expect(conflictText(clash)).toBe('Trùng giờ với Thức dậy (24 buổi). Tích nếu bạn vẫn muốn tạo chuỗi.');
  });

  it('giờ tiết học lẻ 5 phút (8:55) áp được', () => {
    const { results } = applyOps(emptyData(), [series('Dạy 11A05', [3], 535)], '2026-11-22', () => `id${++n}`);
    expect(results[0].ok).toBe(true);
  });

  it('cùng lớp khác thứ là hai chuỗi riêng, không thay nhau', () => {
    const a = entityKeys(series('Dạy 11A15', [0], 890));
    const b = entityKeys(series('Dạy 11A15', [4], 780));
    expect(a.some((k) => b.includes(k))).toBe(false);
    expect(entityKeys(series('Dạy 11A15', [0], 900))).toEqual(a);
  });

  it('gom các bước cùng công cụ thành một chip có đếm', () => {
    const steps = [
      { tool: 'get_calendar', done: true, ok: true },
      ...Array.from({ length: 15 }, (_, i) => ({ tool: 'propose_add_series', done: i < 4, ok: i === 2 ? false : true, error: i === 2 ? 'trùng tên' : undefined })),
    ];
    const g = groupSteps(steps);
    expect(g).toHaveLength(2);
    expect(g[1]).toMatchObject({ total: 15, done: 4, bad: 1, errors: ['trùng tên'] });
  });
});
