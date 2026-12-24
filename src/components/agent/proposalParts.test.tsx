import { approveLabel, cardHeading, changedOf, clashText, dayLabel, groupPickable, hasNewerProposal, initialChoice, keepLabel, needsOptIn, reasonsOf, resultSummary, rowText } from './proposalParts';
import { addDays, today } from '../../lib/time';
import type { AgentOp } from '../../lib/agentClient';

const op = (args: Record<string, unknown>): AgentOp => ({ id: 'a', type: 'schedule', preview: 'x', args }) as AgentOp;

describe('proposalParts', () => {
  it('tên ngày dễ đọc', () => {
    expect(dayLabel(today())).toBe('Hôm nay');
    expect(dayLabel(addDays(today(), 1))).toBe('Ngày mai');
    expect(dayLabel('2026-11-23')).toBe('Thứ 2, 23/11');
    expect(dayLabel('2026-11-22')).toBe('Chủ nhật, 22/11');
  });
  it('đề xuất sau hạn chót nói rõ hạn', () => {
    expect(reasonsOf(op({ after_due: '2026-12-04', deadline_minute: 1020 }))).toEqual(['Sau hạn chót T6 4/12 17:00.']);
    expect(needsOptIn(op({ after_due: '2026-12-04' }))).toBe(true);
  });
  it('thẻ còn chờ duyệt biết có thẻ đề xuất mới bên dưới', () => {
    const proposal = (state: 'pending' | 'applied') => ({ threadId: 't', ops: [], version: 'v', state });
    const oldCard = { id: 2, role: 'assistant' as const, text: 'a', steps: [], proposal: proposal('pending') };
    const plain = { id: 4, role: 'assistant' as const, text: 'b', steps: [] };
    const newCard = { id: 6, role: 'assistant' as const, text: 'c', steps: [], proposal: proposal('pending') };
    expect(hasNewerProposal([oldCard, plain], oldCard)).toBe(false);
    expect(hasNewerProposal([oldCard, plain, newCard], oldCard)).toBe(true);
    expect(hasNewerProposal([oldCard, newCard], newCard)).toBe(false);
    expect(hasNewerProposal([{ ...oldCard, proposal: proposal('applied') }, newCard], { ...oldCard, proposal: proposal('applied') })).toBe(false);
  });
  it('đề xuất thường không có câu giải thích', () => {
    expect(reasonsOf(op({}))).toEqual([]);
  });
  it('trùng giờ hoặc giờ muộn tự xếp cần tự tích; quá tải và dài chỉ cảnh báo', () => {
    const clash = op({ conflicts: [{ title: 'Họp nhóm', time: '10:00–11:00' }], user_specified: true });
    expect(needsOptIn(clash)).toBe(true);
    expect(reasonsOf(clash)[0]).toContain('Trùng giờ với Họp nhóm 10:00–11:00');
    const warn = op({ over_capacity: 660, long_duration: 540, off_hours: 'muộn' });
    expect(needsOptIn(warn)).toBe(true);
    expect(needsOptIn(op({ off_hours: 'muộn', user_specified: true }))).toBe(false);
    expect(needsOptIn(op({ over_capacity: 660, long_duration: 540 }))).toBe(false);
    expect(reasonsOf(warn)).toEqual(['Ngày này sẽ bận khoảng 11 giờ.', 'Giờ này khá muộn.', 'Dài 9 giờ.']);
  });
  it('chuỗi trùng vài buổi liệt kê ngày; mục bị thay không tích sẵn và không tính là chờ duyệt', () => {
    const series = { id: 's', type: 'add_series', preview: 'x', risk: 'low', args: { conflicts: [{ date: '2026-11-26', title: 'Marketing', time: '14:00–15:30' }] } } as AgentOp;
    expect(reasonsOf(series)[0]).toMatch(/Trùng 1 buổi: T5 26\/11 Marketing/);
    const plain = op({});
    const p = { threadId: 't', ops: [plain, { ...plain, id: 'b' }], version: 'v', state: 'pending' as const, superseded: { a: 'đã thay' } };
    expect([...initialChoice(p)]).toEqual(['b']);
    expect(approveLabel(1)).toBe('Duyệt 1 mục');
    expect(approveLabel(0)).toBe('Tích mục muốn duyệt');
  });
  it('mục việc ghi ngày giờ đang có; đánh dấu xong thì nguyên câu của máy chủ', () => {
    const dated = { id: 's', type: 'schedule', risk: 'low', preview: 'Xếp “Tập gym”',
      args: { task_id: 'g', title: 'Tập gym', date: '2026-11-25', start: 420, duration: 60, original_date: '2026-11-25' } } as AgentOp;
    expect(rowText(dated)).toEqual({ title: 'Tập gym', sub: 'đang ở T4 25/11, chưa có giờ' });
    expect(rowText({ ...dated, args: { ...dated.args, original_date: undefined } }).sub).toBe('');
    const done = { id: 'c', type: 'complete', risk: 'low', preview: 'Đánh dấu xong “Tập gym” (Thứ 3 24/11 09:00)', args: { task_id: 'g', title: 'Tập gym' } } as AgentOp;
    expect(rowText(done).title).toBe('Đánh dấu xong “Tập gym” (Thứ 3 24/11 09:00)');
    const move = { id: 'm', type: 'move', risk: 'medium', preview: 'Dời “Tập gym”',
      args: { task_id: 'g', title: 'Tập gym', date: '2026-11-27', start: 1080, duration: 60, original_date: '2026-11-24', original_start: 540 } } as AgentOp;
    expect(rowText(move)).toEqual({ title: 'Tập gym', sub: 'dời từ T3 24/11 09:00' });
  });
  it('dòng ghi nhớ hiện đủ câu và phần luật máy chủ hiểu (loại, thứ, giờ, thời hạn)', () => {
    const preview = 'Ghi nhớ: “Bận trưa thứ 2 và thứ 4” — luật: bận thứ 2, thứ 4, 11:45–13:15 · từ ngày mai 23/11 · đến hết ngày 29/11 (Chủ nhật)';
    const remember = { id: 'r', type: 'remember', risk: 'low', preview, args: { text: 'Bận trưa thứ 2 và thứ 4', rule: { type: 'busy', days: ['t2', 't4'], start: 705, end: 795 } } } as AgentOp;
    expect(rowText(remember)).toEqual({ title: 'Bận trưa thứ 2 và thứ 4', sub: 'luật: bận thứ 2, thứ 4, 11:45–13:15 · từ ngày mai 23/11 · đến hết ngày 29/11 (Chủ nhật)' });
  });
  it('tóm tắt sau khi duyệt: việc đã thêm, điều đã nhớ, mục không thêm', () => {
    const a = { ...op({ title: 'Ôn bài', date: '2026-11-24', start: 540 }), id: 'a' };
    const b = { ...op({ title: 'Đi chợ', date: '2026-11-23', start: 600 }), id: 'b' };
    const r = { id: 'r', type: 'remember', risk: 'low', preview: 'x', args: { text: 'Thích buổi sáng' } } as AgentOp;
    const skip = { ...op({ title: 'Tập gym' }), id: 'k' };
    expect(resultSummary({ threadId: 't', version: 'v', state: 'applied', ops: [a, b, r, skip], results: [a, b, r].map((o) => ({ op: o, ok: true })) }))
      .toEqual({ heading: 'Đã thêm 2 việc vào lịch', lines: ['Đã nhớ thêm 1 điều.', 'Không chọn: “Tập gym”.'], day: '2026-11-23' });
  });
});

describe('chọn đúng việc và luật cần nhớ', () => {
  const typed = (type: AgentOp['type'], args: Record<string, unknown>, preview = 'x'): AgentOp => ({ id: 'b', type, preview, args, risk: 'medium' }) as AgentOp;

  it('dòng việc có bản cùng tên ghi trường phân biệt từ câu của máy chủ', () => {
    const preview = 'Xếp “Gọi mẹ” (chưa có ngày · 30 phút · Cá nhân) vào ngày mai 10:00–10:30';
    expect(rowText(typed('schedule', { title: 'Gọi mẹ', start: 600, duration: 30, peer_ids: ['gm1'] }, preview)))
      .toEqual({ title: 'Gọi mẹ', sub: 'chưa có ngày · Cá nhân' });
    // nhãn việc lạ, không tách được thì giữ nguyên câu
    expect(rowText(typed('schedule', { title: 'Gọi mẹ', start: 600, duration: 30, peer_ids: ['gm1'] }, 'Xếp việc')).title).toBe('Xếp việc');
    const move = 'Dời “Tập gym” (Thứ 2 21/12 18:30 · 60 phút · Sức khỏe · buổi lặp) sang ngày mai 18:30–19:30';
    expect(rowText(typed('move', { title: 'Tập gym', start: 1110, duration: 60, original_date: '2026-12-21', original_start: 1110, peer_ids: ['g:2026-12-23'] }, move)))
      .toEqual({ title: 'Tập gym', sub: 'dời từ T2 21/12 18:30' });
  });

  it('điều cần nhớ và thao tác trên một trong các việc cùng tên không được tích sẵn', () => {
    const rule = typed('remember', { text: 'Không xếp sau 18:00', rule: { type: 'no_after', end: 1080 } });
    const pref = typed('remember', { text: 'Thích làm buổi sáng' });
    const complete = typed('complete', { task_id: 'gm2', peer_ids: ['gm1'] });
    const lone = typed('complete', { task_id: 't1' });
    const twinMove = typed('move', { task_id: 'gm2', date: '2026-11-23', start: 540, peer_ids: ['gm1'] });
    const groupMove = typed('schedule', { task_id: 'gm2', date: '2026-11-23', start: 540, peer_ids: ['gm1'], group: true });
    const plainMove = typed('move', { task_id: 't1', date: '2026-11-23', start: 540 });
    expect([rule, pref, complete, lone, twinMove, groupMove, plainMove].map(needsOptIn)).toEqual([true, true, true, false, true, false, false]);
    const ids = initialChoice({ threadId: 't', version: 'v', state: 'pending', ops: [{ ...rule, id: 'r' }, { ...pref, id: 'p' }, { ...plainMove, id: 'm' }] });
    expect([...ids]).toEqual(['m']);
    expect(reasonsOf(rule)).toEqual(['Áp cho mọi lần xếp sau.']);
    expect(reasonsOf(twinMove)[0]).toMatch(/Còn 1 việc hoặc buổi khác cùng tên/);
  });

  it('giờ người dùng nói ngoài buổi đã khai: để trống ô chọn và ghi rõ khung', () => {
    const outside = typed('schedule', { task_id: 't3', date: '2026-11-23', start: 420, user_specified: true, outside_window: '13:00–18:00' });
    expect(needsOptIn(outside)).toBe(true);
    const ops = [{ ...outside, id: '0' }];
    expect(groupPickable({ threadId: 't', version: 'v', state: 'pending', ops }, ops)).toEqual([]);
    expect(reasonsOf(outside)).toEqual(['Ngoài khung 13:00–18:00 bạn đã nói.']);
  });

  it('ô chọn cả nhóm bỏ qua giờ Trợ lý tự chọn ngoài khung thường', () => {
    const plain = typed('add_task', { title: 'Họp nhóm', date: '2026-11-23', start: 600, duration: 30 });
    const night = typed('add_task', { title: 'Việc đêm', off_hours: 'sớm' });
    const ops = [plain, night].map((o, i) => ({ ...o, id: String(i) }));
    expect(groupPickable({ threadId: 't', version: 'v', state: 'pending', ops }, ops)).toEqual([ops[0]]);
  });
});

describe('câu chữ trên thẻ khớp với việc sẽ làm', () => {
  const day = (i: number) => `2027-03-${String(i + 1).padStart(2, '0')}`;
  const op = (type: AgentOp['type'], args: Record<string, unknown>, preview = 'x'): AgentOp => ({ id: 'o', type, risk: 'low', preview, args });
  const hits = (n: number, title = 'Đi ngủ') => Array.from({ length: n }, (_, i) => ({ date: day(i), title, time: '22:30–22:45' }));
  const read = { title: 'Đọc sách', first_date: day(0), until: day(27), weekdays: [0, 1, 2, 3, 4, 5, 6], start: 1345, duration: 30 };

  it('chuỗi trùng giờ nói đủ số buổi, kể cả khi danh sách bị cắt', () => {
    expect(clashText(op('add_series', { ...read, conflicts: hits(28) }))).toBe('Trùng với Đi ngủ (22:30) ở mọi buổi.');
    expect(clashText(op('add_series', { ...read, conflicts: hits(5) }))).toBe('Trùng với Đi ngủ (22:30) ở 5 trong 28 buổi.');
    const two = { conflicts: [...hits(5), ...hits(5, 'Uống thuốc')], conflicts_all: true };
    expect(clashText(op('add_series', { ...read, ...two, conflict_counts: [{ title: 'Đi ngủ', count: 68 }, { title: 'Uống thuốc', count: 68 }] })))
      .toBe('Trùng giờ với Đi ngủ (68 buổi), Uống thuốc (68 buổi).');
    // máy chủ chưa quét hết: không nói số chắc chắn
    expect(clashText(op('add_series', { ...read, ...two }))).toBe('Trùng giờ với Đi ngủ (ít nhất 5 buổi), Uống thuốc (ít nhất 5 buổi).');
  });

  it('nút giữ dùng đúng động từ; nút duyệt nói cần làm gì', () => {
    expect(keepLabel(op('add_series', read))).toBe('Vẫn để 22:25');
    expect(keepLabel(op('move_series', { start: 600 }))).toBe('Vẫn để 10:00');
    expect(keepLabel(op('reschedule_series', { start: 600 }))).toBe('Vẫn để 10:00');
    expect(keepLabel(op('update_task', { duration: 120 }))).toBe('Vẫn đổi');
    expect(keepLabel(op('add_task', { start: 600 }))).toBe('Vẫn để 10:00');
    expect(approveLabel(1, 1)).toBe('Duyệt');
    expect(approveLabel(1, 2)).toBe('Duyệt 1 mục');
  });

  it('dời và sửa việc: mỗi thay đổi một dòng cũ → mới; đọc không ra thì giữ câu của máy chủ', () => {
    const move = op('move', { title: 'Nộp báo cáo', original_date: day(4), original_start: 780, date: day(4), start: 960, duration: 60, set_duration: 90 });
    expect(changedOf(move)!.changes).toEqual([{ old: '13:00', now: '16:00' }, { old: '1 giờ', now: '1 giờ 30' }]);
    const original = { title: 'Nộp báo cáo', duration: 60, label_id: 'hoc' };
    const edit = op('update_task', { title: 'Nộp báo cáo quý', due: '', urgent: true, original: { ...original, due: day(8) } });
    expect(changedOf(edit)!.changes.map((c) => [c.label, c.now])).toEqual([['Tên mới', 'Nộp báo cáo quý'], ['Hạn', 'Bỏ hạn'], ['Gấp', 'Có']]);
    expect(changedOf(op('update_task', { label_id: 'la', original }))).toBeNull();
    expect(changedOf(op('update_task', { discard: 'task', original }))).toBeNull();
  });

  it('tiêu đề thẻ nói sẽ làm gì', () => {
    expect(cardHeading([op('add_task', {}), op('schedule', {})])).toBe('Thêm 2 việc');
    expect(cardHeading([op('move', {})])).toBe('Dời 1 việc');
    expect(cardHeading([op('move', {}), op('complete', {})])).toBe('2 thay đổi');
    expect(cardHeading([])).toBe('Không còn đề xuất chờ duyệt');
  });

  it('đổi lịch cả chuỗi: một dòng ngắn, ngày kiểu Việt Nam', () => {
    const o = op('reschedule_series', { title: 'Yoga', from_date: day(0), until: day(27), weekdays: [1, 3], start: 1140, duration: 60, source_weekdays: [0, 2], source_start: 1080 }, 'Đổi lịch chuỗi từ 2027-03-01 …');
    const { title, sub } = rowText(o);
    expect(title).toBe('Đổi lịch “Yoga”');
    expect(sub).toMatch(/^T3, T5 · từ 1\/3.* · trước là T2, T4 18:00 · đến 28\/3/);
    expect(sub).not.toMatch(/\d{4}-\d{2}/);
  });
});

it('việc mới: thẻ ghi hạn chót và việc chưa có giờ; câu báo nói là đã thêm', () => {
  const add = (id: string, args: Record<string, unknown>): AgentOp => ({ id, type: 'add_task', risk: 'low', preview: 'Thêm', args: { duration: 30, ...args } });
  const fee = add('a', { title: 'Nộp học phí', date: '2027-03-05', start: 960, due: '2027-03-08', remind_before: 30 });
  expect(rowText(fee).sub).toMatch(/^hạn .*8\/3.* · nhắc 30′$/);
  const gift = add('b', { title: 'Mua quà', date: '2027-03-05' });
  expect(rowText(gift).sub).toBe('30 phút · chưa có giờ');
  const bike = add('c', { title: 'Sửa xe' });
  expect(rowText(bike).sub).toBe('30 phút');
  const ops = [fee, gift, bike];
  expect(resultSummary({ threadId: 't', version: 'v', state: 'applied', ops, results: ops.map((op) => ({ op, ok: true })) }).heading).toBe('Đã thêm 3 việc');
});
