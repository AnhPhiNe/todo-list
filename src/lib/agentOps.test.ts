import { emptyData, seedData } from '../store/seed';
import type { AgentOp } from './agentClient';
import { readSse } from './agentClient';
import { applyOps } from './agentOps';

const TODAY = '2026-11-22';
let n = 0;
const id = () => `new${++n}`;
const op = (o: Partial<AgentOp> & Pick<AgentOp, 'type' | 'args'>): AgentOp => ({ id: `op${++n}`, preview: 'x', risk: 'low', ...o });

describe('áp đề xuất của Trợ lý', () => {
  it('bỏ giờ giữ ngày và chặn đề xuất cũ sau khi việc đã đổi giờ', () => {
    const data = seedData(TODAY);
    const task = data.tasks.find((item) => item.id === 't20')!;
    const suggestion = op({
      type: 'update_task',
      args: { task_id: task.id, clear_time: true, original: { date: task.date, start: task.start } },
    });
    const result = applyOps(data, [suggestion], TODAY, id);
    const changed = result.data.tasks.find((item) => item.id === task.id);
    expect(result.results[0].ok).toBe(true);
    expect(changed).toEqual({ ...task, start: undefined });
    const updated = { ...data, tasks: data.tasks.map((item) => item.id === task.id ? { ...item, start: task.start! + 15 } : item) };
    expect(applyOps(updated, [suggestion], TODAY, id).results[0].ok).toBe(false);
  });

  it('chỉ xóa một việc thường trong cùng lượt duyệt', () => {
    const data = seedData(TODAY);
    const proposals = ['t20', 't21'].map((taskId) => {
      const task = data.tasks.find((item) => item.id === taskId)!;
      return op({ type: 'update_task', args: {
        task_id: taskId, discard: 'task', original: { date: task.date, start: task.start },
      } });
    });
    const result = applyOps(data, proposals, TODAY, id);
    expect(result.results.map((item) => item.ok)).toEqual([true, false]);
    expect(result.data.tasks.some((item) => item.id === 't20')).toBe(false);
    expect(result.data.tasks.some((item) => item.id === 't21')).toBe(true);
  });

  it('kiểm lại giờ bận mới đọc từ Google trước khi áp đề xuất cũ', () => {
    const d = seedData(TODAY);
    const date = '2026-11-27';
    const suggestion = op({ type: 'add_task', args: { title: 'Ôn đề', duration: 30, date, start: 540 } });
    const { data, results } = applyOps(d, [suggestion], TODAY, id, [{ date, start: 555, duration: 30 }]);
    expect(results[0]).toMatchObject({ ok: false, reason: expect.stringContaining('Google Calendar') });
    expect(data.tasks).toEqual(d.tasks);
  });

  it('xếp, thêm, đánh dấu xong trong một lần', () => {
    const d = seedData(TODAY);
    const { data, results } = applyOps(
      d,
      [
        op({ type: 'schedule', args: { task_id: 't1', date: '2026-11-23', start: 540, after_due: TODAY } }),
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

  it('ghi nhớ, thay điều cũ và quên', () => {
    const d = seedData(TODAY);
    const rule = { type: 'no_after', end: 1260 };
    const first = applyOps(d, [op({ type: 'remember', args: { text: 'Không xếp việc sau 21:00', kind: 'rule', rule } })], TODAY, id);
    expect(first.results[0].ok).toBe(true);
    const m = first.data.memories[0];
    expect(m).toMatchObject({ kind: 'rule', rule, createdAt: TODAY });
    // trùng thì không thêm; thay điều cũ thì điều cũ mất
    const again = applyOps(first.data, [op({ type: 'remember', args: { text: 'không xếp việc sau 21:00' } })], TODAY, id);
    expect(again.results[0]).toMatchObject({ ok: false, reason: 'đã nhớ điều này rồi' });
    const replaced = applyOps(
      first.data,
      [op({ type: 'remember', args: { text: 'Không xếp việc sau 20:00', rule: { type: 'no_after', end: 1200 }, replaces: m.id } })],
      TODAY,
      id,
    );
    expect(replaced.data.memories.map((x) => x.text)).toEqual(['Không xếp việc sau 20:00']);
    const gone = applyOps(replaced.data, [op({ type: 'forget', args: { memory_id: replaced.data.memories[0].id } })], TODAY, id);
    expect(gone.data.memories).toEqual([]);
    expect(applyOps(gone.data, [op({ type: 'forget', args: { memory_id: 'zz' } })], TODAY, id).results[0].ok).toBe(false);
  });

  it('luật hỏng hoặc trí nhớ đầy thì không ghi', () => {
    const d = seedData(TODAY);
    const bad = applyOps(d, [op({ type: 'remember', args: { text: 'x', rule: { type: 'ngu', end: 'a' } } })], TODAY, id);
    expect(bad.results[0].ok).toBe(false);
    const full = { ...d, memories: Array.from({ length: 30 }, (_, i) => ({ id: `f${i}`, text: `Điều ${i}`, kind: 'pref' as const, createdAt: TODAY })) };
    const r = applyOps(full, [op({ type: 'remember', args: { text: 'Thêm nữa' } })], TODAY, id);
    expect(r.results[0].ok).toBe(false);
    expect(r.data.memories).toHaveLength(30);
  });

  it('điều cũ đã bị xóa trước khi duyệt thì vẫn ghi điều mới', () => {
    const d = seedData(TODAY);
    const r = applyOps(d, [op({ type: 'remember', args: { text: 'Không xếp việc sau 20:00', replaces: 'da-xoa' } })], TODAY, id);
    expect(r.results[0].ok).toBe(true);
    expect(r.data.memories.map((m) => m.text)).toEqual(['Không xếp việc sau 20:00']);
  });

  it('từ chối số thập phân, ngày không có thật, add_task quá khứ và loại đề xuất lạ', () => {
    const d = seedData(TODAY);
    const { results } = applyOps(
      d,
      [
        op({ type: 'schedule', args: { task_id: 't1', date: '2026-11-23', start: 540.5 } }),
        op({ type: 'add_task', args: { title: 'Test lẻ', duration: 30.5 } }),
        op({ type: 'schedule', args: { task_id: 't2', date: '2026-02-31', start: 600 } }),
        op({ type: 'add_task', args: { title: 'Việc hôm qua', date: '2026-11-21', duration: 30 } }),
        op({ type: 'la_lam' as AgentOp['type'], args: { task_id: 't1' } }),
      ],
      TODAY,
      id,
    );
    expect(results.map((r) => r.ok)).toEqual([false, false, false, false, false]);
    expect(results[3].reason).toBe('ngày đã qua');
    expect(results[4].reason).toBe('loại đề xuất không hợp lệ');
  });

  it('thêm hai việc cùng tên cùng ngày khác giờ là hai việc; trùng cả giờ thì bỏ bản sau', () => {
    const d = seedData(TODAY);
    const pill = (start: number) => op({ type: 'add_task', args: { title: 'Uống thuốc', duration: 5, date: '2026-11-23', start } });
    const { results, data } = applyOps(d, [pill(480), pill(1200), pill(1200)], TODAY, id);
    expect(results.map((r) => r.ok)).toEqual([true, true, false]);
    expect(data.tasks.filter((t) => t.title === 'Uống thuốc').map((t) => t.start).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([480, 1200]);
  });

  it('readSse xử lý đúng CRLF cắt ngang chunk và khối cuối không có dòng trống kết thúc', async () => {
    const parts = ['event: token\r\ndata: {"text":"A"}\r', '\n\r\nevent: final\r\ndata: {"text":"B"}'];
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        parts.forEach((p) => c.enqueue(new TextEncoder().encode(p)));
        c.close();
      },
    });
    const out = [];
    for await (const e of readSse(body)) out.push(e);
    expect(out).toEqual([
      { event: 'token', data: '{"text":"A"}' },
      { event: 'final', data: '{"text":"B"}' },
    ]);
  });

  it('update_task sửa thời lượng, hạn chót, nhãn, gấp, bỏ hạn, chuyển Để sau và kiểm trùng giờ', () => {
    const d = seedData(TODAY);
    const { data, results } = applyOps(
      d,
      [
        op({
          type: 'update_task',
          args: { task_id: 't1', duration: 90, due: '2026-11-29', label_id: 'hoc', urgent: false, title: '  Sửa   lỗi app  ' },
        }),
        op({ type: 'update_task', args: { task_id: 't21', status: 'later' } }),
        op({ type: 'update_task', args: { task_id: 't20', duration: 60 } }), // t20: 14:00->15:00, t21 đã chuyển Để sau nên không còn đè
      ],
      TODAY,
      id,
    );
    expect(results.map((r) => r.ok)).toEqual([true, true, true]);
    expect(data.tasks.find((t) => t.id === 't1')).toMatchObject({
      title: 'Sửa lỗi app',
      duration: 90,
      due: '2026-11-29',
      labelId: 'hoc',
    });
    expect(data.tasks.find((t) => t.id === 't1')?.urgent).toBeUndefined();
    const t21 = data.tasks.find((t) => t.id === 't21');
    expect(t21?.status).toBe('later');
    expect(t21?.date).toBeUndefined();
    expect(t21?.start).toBeUndefined();

    // Bỏ hạn chót bằng ""
    const cleared = applyOps(data, [op({ type: 'update_task', args: { task_id: 't1', due: '' } })], TODAY, id);
    expect(cleared.results[0].ok).toBe(true);
    expect(cleared.data.tasks.find((t) => t.id === 't1')?.due).toBeUndefined();

    // Tăng thời lượng gây trùng giờ trên lịch gốc (t20 đụng t21 lúc 15:15) hoặc nhãn lạ -> từ chối
    const bad = applyOps(
      d,
      [
        op({ type: 'update_task', args: { task_id: 't20', duration: 90 } }),
        op({ type: 'update_task', args: { task_id: 't2', label_id: 'la-lam' } }),
      ],
      TODAY,
      id,
    );
    expect(bad.results.map((r) => r.ok)).toEqual([false, false]);
    expect(bad.results[0].reason).toContain('trùng giờ');
    expect(bad.results[1].reason).toContain('nhãn');
  });
});

describe('đề xuất trên buổi lặp chưa có bản ghi', () => {
  const series = { id: 'toeic', title: 'Ôn TOEIC', labelId: 'hoc', start: 1140, duration: 60, firstDate: '2026-11-30', weekdays: [1, 3], cadence: 'weekly' as const, skipped: [] };
  const virtual = () => ({ ...emptyData(), taskSeries: [series] });

  it('bỏ đúng một buổi và giữ các buổi khác trong chuỗi', () => {
    const date = '2026-12-01';
    const discard = (action: string) => op({
      type: 'update_task',
      args: { task_id: `toeic:${date}`, discard: action, source_series_id: series.id, source_date: date, original: { date, start: 1140 } },
    });
    expect(applyOps(virtual(), [discard('task')], TODAY, id).results[0].ok).toBe(false);
    const skipped = applyOps(virtual(), [discard('occurrence')], TODAY, id);
    expect(skipped.results[0].ok).toBe(true);
    expect(skipped.data.taskSeries).toEqual([{ ...series, skipped: [date] }]);
    const later = op({ type: 'complete', args: { task_id: 'toeic:2026-12-03' } });
    expect(applyOps(skipped.data, [later], TODAY, id).results[0].ok).toBe(true);
  });

  it('đánh dấu xong một buổi lặp ảo', () => {
    const d = virtual();
    const { data, results } = applyOps(d, [op({ type: 'complete', args: { task_id: 'toeic:2026-12-01' } })], TODAY, id);
    expect(results[0]).toMatchObject({ ok: true });
    expect(data.tasks.find((t) => t.id === 'toeic:2026-12-01')).toMatchObject({ status: 'done', repeatSeriesId: 'toeic', repeatOn: '2026-12-01' });
    // không tạo thêm bản ghi cho ngày khác
    expect(data.tasks.every((t) => t.repeatOn === '2026-12-01')).toBe(true);
  });

  it('sửa việc (update_task) trên buổi lặp ảo', () => {
    const { data, results } = applyOps(virtual(), [op({ type: 'update_task', args: { task_id: 'toeic:2026-12-03', duration: 90 } })], TODAY, id);
    expect(results[0]).toMatchObject({ ok: true });
    expect(data.tasks.find((t) => t.id === 'toeic:2026-12-03')).toMatchObject({ duration: 90, date: '2026-12-03' });
  });

  it('xếp lại (schedule) một buổi lặp không có giờ cố định', () => {
    const d = { ...emptyData(), taskSeries: [{ ...series, start: undefined }] };
    const { data, results } = applyOps(d, [op({ type: 'schedule', args: { task_id: 'toeic:2026-12-01', date: '2026-12-02', start: 600 } })], TODAY, id);
    expect(results[0]).toMatchObject({ ok: true });
    expect(data.tasks.find((t) => t.id === 'toeic:2026-12-01')).toMatchObject({ date: '2026-12-02', start: 600, repeatOn: '2026-12-01' });
  });

  it('buổi không tồn tại (ngoài thứ lặp hoặc đã bỏ qua) vẫn báo không còn nữa', () => {
    const d = { ...virtual(), taskSeries: [{ ...series, skipped: ['2026-12-01'] }] };
    const { results } = applyOps(d, [
      op({ type: 'complete', args: { task_id: 'toeic:2026-12-02' } }),
      op({ type: 'complete', args: { task_id: 'toeic:2026-12-01' } }),
      op({ type: 'complete', args: { task_id: 'khac:2026-12-01' } }),
    ], TODAY, id);
    expect(results.map((r) => r.ok)).toEqual([false, false, false]);
    expect(results[0].reason).toContain('không còn');
  });
});

it('chặn bản sao có sẵn ngoài snapshot trừ khi đã yêu cầu tạo thêm', () => {
  const d = seedData(TODAY);
  const task = d.tasks.find(t => t.id === 't3')!;
  const suggestion = op({type:'add_task',args:{title:task.title, duration:30}});
  const blocked = applyOps(d, [suggestion],TODAY,id);
  expect(blocked.results[0].ok).toBe(false);
  expect(blocked.data.tasks).toHaveLength(d.tasks.length);
  const explicit = {...suggestion,args:{...suggestion.args,duplicate_ok:true}};
  expect(applyOps(d,[explicit],TODAY,id).results[0].ok).toBe(true);
});
