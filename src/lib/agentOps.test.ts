import { seedData } from '../store/seed';
import type { AgentOp } from './agentClient';
import { readSse } from './agentClient';
import { applyOps } from './agentOps';

const TODAY = '2026-11-22';
let n = 0;
const id = () => `new${++n}`;
const op = (o: Partial<AgentOp> & Pick<AgentOp, 'type' | 'args'>): AgentOp => ({ id: `op${++n}`, preview: 'x', risk: 'low', ...o });

describe('áp đề xuất của Trợ lý', () => {
  it('xếp, thêm, đánh dấu xong trong một lần', () => {
    const d = seedData(TODAY);
    const { data, results } = applyOps(
      d,
      [
        op({ type: 'schedule', args: { task_id: 't1', date: '2026-11-23', start: 540 } }),
        op({ type: 'add_task', args: { title: 'Gọi nha sĩ', duration: 30, label_id: 'khong-co', date: '2026-11-27', start: 540 } }),
        op({ type: 'complete', args: { task_id: 't20' } }),
      ],
      TODAY,
      id,
    );
    expect(results.every((r) => r.ok)).toBe(true);
    expect(data.tasks.find((t) => t.id === 't1')).toMatchObject({ status: 'scheduled', date: '2026-11-23', start: 540 });
    expect(data.tasks.find((t) => t.title === 'Gọi nha sĩ')).toMatchObject({ labelId: 'canhan', status: 'scheduled' });
    expect(data.tasks.find((t) => t.id === 't20')?.status).toBe('done');
    expect(d.tasks.find((t) => t.id === 't1')?.start).toBeUndefined(); // không đổi dữ liệu gốc
  });

  it('dữ liệu đã đổi thì bỏ đề xuất không còn hợp lệ, vẫn áp phần còn lại', () => {
    const d = seedData(TODAY);
    const { results } = applyOps(
      d,
      [
        op({ type: 'schedule', args: { task_id: 't1', date: TODAY, start: 840 } }), // trùng việc 14:00
        op({ type: 'schedule', args: { task_id: 'mat-roi', date: TODAY, start: 1200 } }),
        op({ type: 'move', args: { task_id: 't22', date: TODAY, start: 1200 } }), // đã xong
        op({ type: 'schedule', args: { task_id: 't2', date: '2026-11-21', start: 600 } }), // ngày đã qua
        op({ type: 'schedule', args: { task_id: 't3', date: '2026-11-23', start: 600 } }),
        op({ type: 'schedule', args: { task_id: 't4', date: '2026-11-23', start: 630 } }), // trùng đề xuất ngay trước
      ],
      TODAY,
      id,
    );
    expect(results.map((r) => r.ok)).toEqual([false, false, false, false, true, false]);
    expect(results[0].reason).toContain('trùng giờ');
    expect(results[1].reason).toContain('không còn');
  });

  it('đọc luồng SSE bị cắt giữa chừng', async () => {
    const parts = ['event: token\ndata: {"text":"Ch', 'ào"}\n\nevent: final\r\n', 'data: {"text":"x"}\r\n\r\n'];
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        parts.forEach((p) => c.enqueue(new TextEncoder().encode(p)));
        c.close();
      },
    });
    const out = [];
    for await (const e of readSse(body)) out.push(e);
    expect(out).toEqual([
      { event: 'token', data: '{"text":"Chào"}' },
      { event: 'final', data: '{"text":"x"}' },
    ]);
  });
});
