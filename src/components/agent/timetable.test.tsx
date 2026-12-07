import { render, screen } from '@testing-library/react';
import type { AgentOp } from '../../lib/agentClient';
import { applyOps, entityKeys } from '../../lib/agentOps';
import { emptyData } from '../../store/seed';
import { groupSteps } from './AgentChat';
import { CompactLine, ProposalTags, SERIES_GROUP, conflictText, groupByDay, groupTitle, initialChoice, needsOptIn } from './proposalParts';
import type { Proposal } from '../../store/assistant';

let n = 0;
const series = (title: string, weekdays: number[], start: number, extra: Record<string, unknown> = {}): AgentOp => ({
  id: `s${++n}`,
  type: 'add_series',
  preview: 'Tạo chuỗi · …',
  risk: 'low',
  args: { title, first_date: '2026-11-23', until: '2027-02-28', weekdays, start, duration: 45, ...extra },
});

describe('thời khóa biểu (nhiều chuỗi lặp)', () => {
  it('nhóm riêng "Lịch lặp", xếp theo thứ rồi theo giờ', () => {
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
    expect(groupTitle(SERIES_GROUP, [series('a', [0], 420), series('b', [1], 480)])).toMatch(/^Lịch lặp · đến 28\/2(\/2027)?$/);
  });

  it('nhiều buổi trùng cùng một việc thì gom theo tên', () => {
    const clash = Array.from({ length: 24 }, (_, i) => ({ date: `2026-12-${String(10 + (i % 18)).padStart(2, '0')}`, title: 'Thức dậy', time: '07:00–07:15' }));
    expect(conflictText(clash)).toBe('Trùng giờ với Thức dậy (24 buổi). Tích nếu bạn vẫn muốn.');
  });

  it('giờ tiết học lẻ 5 phút (8:55) áp được', () => {
    const { results } = applyOps(emptyData(), [series('Dạy 11A05', [3], 535)], '2026-11-22', () => `id${++n}`);
    expect(results[0].ok).toBe(true);
  });

  it('thẻ mới thay chuỗi cùng tên ở thẻ cũ, kể cả khác thứ (Trợ lý đề xuất lại mọi mục còn muốn)', () => {
    expect(entityKeys(series('Dạy 11A15', [0], 890))).toEqual(entityKeys(series('Dạy 11A15', [1], 890)));
  });

  it('đề xuất dời hay đổi lịch chuỗi cũng vào nhóm lịch lặp, không vào Hộp việc', () => {
    const move: AgentOp = { id: 'm', type: 'reschedule_series', preview: 'Đổi lịch', risk: 'low', args: { series_id: 'x', from_date: '2026-11-23', weekdays: [1], start: 600 } };
    const keys = groupByDay([move, series('a', [0], 420), series('b', [1], 480), series('c', [2], 540)]).map(([k]) => k);
    expect(keys).toEqual([SERIES_GROUP]);
  });

  it('sửa hay xóa cả chuỗi: nhóm lịch lặp, một dòng ngắn, dòng xóa có thẻ và phải tự tích như mọi đề xuất xóa', () => {
    const upd = (sid: string, preview: string, args: Record<string, unknown>): AgentOp => ({
      id: sid, type: 'update_series', preview, risk: 'low', args: { series_id: sid, from_date: '2026-12-08', ...args },
    });
    const ops = [
      upd('a', 'Cả chuỗi “10A13” từ 8/12: 45′ → 50′', { duration: 50 }),
      upd('b', 'Xóa chuỗi “11A05”', { stop: true }),
      upd('c', 'Dừng lặp “11A07” từ 8/12', { stop: true }),
      upd('d', 'Cả chuỗi “10A09” từ 8/12: 45′ → 50′', { duration: 50 }),
    ];
    const groups = groupByDay(ops);
    expect(groups.map(([k]) => k)).toEqual([SERIES_GROUP]);
    expect(groupTitle(SERIES_GROUP, ops)).toBe(SERIES_GROUP);
    render(<><CompactLine o={ops[0]} inGroup /><ProposalTags o={ops[1]} /></>);
    expect(screen.getByText('Cả chuỗi “10A13” từ 8/12: 45′ → 50′')).toBeInTheDocument();
    expect(screen.getByText('dừng lặp')).toBeInTheDocument();
    const p = { ops, state: 'pending' } as unknown as Proposal;
    expect([...initialChoice(p)]).toEqual(['a', 'd']);
    expect(needsOptIn(ops[1])).toBe(true);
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
