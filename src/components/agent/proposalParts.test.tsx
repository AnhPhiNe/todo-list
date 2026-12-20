import { render, screen } from '@testing-library/react';
import { CompactLine, RuleNote, ProposalTags, elapsedLabel, AFTER_DUE_NOTE, hasNewerProposal, groupPickable, initialChoice, needsOptIn, proposalHeading, opLabelColor } from './proposalParts';
import type { AgentOp } from '../../lib/agentClient';

const op = (args: Record<string, unknown>): AgentOp => ({ id: 'a', type: 'schedule', preview: 'x', args }) as AgentOp;

describe('proposalParts', () => {
  it('ẩn thời gian khi dưới 1 giây', () => {
    expect(elapsedLabel(400)).toBe('');
    expect(elapsedLabel(2400)).toBe(' · 2,4 giây');
  });
  it('đề xuất sau hạn có tag coral và câu giải thích', () => {
    const { container } = render(
      <>
        <ProposalTags o={op({ after_due: '2026-12-04' })} />
        <RuleNote o={op({ after_due: '2026-12-04' })} />
      </>,
    );
    expect(container.querySelector('em.late')).not.toBeNull();
    expect(screen.getByText(AFTER_DUE_NOTE)).toBeInTheDocument();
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
    const { container } = render(<RuleNote o={op({})} />);
    expect(container.textContent).toBe('');
  });
  it('trùng giờ hoặc giờ muộn tự xếp cần tự tích; quá tải và dài chỉ cảnh báo', () => {
    const clash = op({ conflicts: [{ title: 'Họp nhóm', time: '10:00–11:00' }], user_specified: true });
    expect(needsOptIn(clash)).toBe(true);
    const { container } = render(
      <>
        <ProposalTags o={clash} />
        <RuleNote o={clash} />
      </>,
    );
    expect(container.querySelector('em.late')?.textContent).toBe('trùng giờ');
    expect(screen.getByText(/Trùng giờ với Họp nhóm 10:00–11:00/)).toBeInTheDocument();
    const warn = op({ over_capacity: 660, long_duration: 540, off_hours: 'muộn' });
    expect(needsOptIn(warn)).toBe(true);
    expect(needsOptIn(op({ off_hours: 'muộn', user_specified:true }))).toBe(false);
    expect(needsOptIn(op({ over_capacity: 660, long_duration: 540 }))).toBe(false);
    render(<ProposalTags o={warn} />);
    expect(screen.getByText('dài 9 giờ')).toBeInTheDocument();
    expect(screen.getByText('khá muộn')).toBeInTheDocument();
    expect(screen.getByText('ngày quá tải')).toBeInTheDocument();
  });
  it('chuỗi trùng vài buổi liệt kê ngày; mục bị thay không tích sẵn và không tính là chờ duyệt', () => {
    const series = { id: 's', type: 'add_series', preview: 'x', risk: 'low', args: { conflicts: [{ date: '2026-11-26', title: 'Marketing', time: '14:00–15:30' }] } } as AgentOp;
    render(<RuleNote o={series} />);
    expect(screen.getByText(/Trùng 1 buổi: T5 26\/11 Marketing/)).toBeInTheDocument();
    const plain = op({});
    const p = { threadId: 't', ops: [plain, { ...plain, id: 'b' }], version: 'v', state: 'pending' as const, superseded: { a: 'đã thay' } };
    expect([...initialChoice(p)]).toEqual(['b']);
    expect(proposalHeading(p)).toBe('1 đề xuất chờ bạn duyệt');
    expect(proposalHeading({ ...p, superseded: { a: 'x', b: 'y' } })).toBe('Không còn đề xuất chờ duyệt');
  });
  it('dòng gọn ghi ngày giờ gốc của việc được chọn (Trợ lý tự chọn khi nhiều việc trùng tên)', () => {
    const line = (o: AgentOp) => render(<CompactLine o={o} inGroup />).container.textContent;
    const dated = { id: 's', type: 'schedule', risk: 'low', preview: 'Xếp “Tập gym” (Thứ 4 25/11, chưa có giờ) vào Thứ 4 25/11 07:00–08:00',
      args: { task_id: 'g', title: 'Tập gym', date: '2026-11-25', start: 420, duration: 60, original_date: '2026-11-25' } } as AgentOp;
    expect(line(dated)).toBe('07:00–08:00Tập gym (T4 25/11, chưa có giờ)');
    expect(line({ ...dated, args: { ...dated.args, original_date: undefined } })).toBe('07:00–08:00Tập gym');
    const done = { id: 'c', type: 'complete', risk: 'low', preview: 'Đánh dấu xong “Tập gym” (Thứ 3 24/11 09:00)', args: { task_id: 'g', title: 'Tập gym' } } as AgentOp;
    expect(line(done)).toBe('—Đánh dấu xong “Tập gym” (Thứ 3 24/11 09:00)');
    const move = { id: 'm', type: 'move', risk: 'medium', preview: 'Dời “Tập gym” (Thứ 3 24/11 09:00) sang Thứ 6 27/11 18:00',
      args: { task_id: 'g', title: 'Tập gym', date: '2026-11-27', start: 1080, duration: 60, original_date: '2026-11-24', original_start: 540 } } as AgentOp;
    expect(line(move)).toBe('18:00–19:00Dời “Tập gym” (Thứ 3 24/11 09:00) sang Thứ 6 27/11 18:00');
  });
  it('dòng ghi nhớ là nguyên câu luật máy chủ viết (loại, thứ, giờ, nhãn, thời hạn)', () => {
    const preview = 'Ghi nhớ: “Bận trưa thứ 2 và thứ 4” — luật: bận thứ 2, thứ 4, 11:45–13:15 · từ ngày mai 23/11 · đến hết ngày 29/11 (Chủ nhật)';
    const remember = { id: 'r', type: 'remember', risk: 'low', preview, args: { text: 'Bận trưa thứ 2 và thứ 4', rule: { type: 'busy', days: ['t2', 't4'], start: 705, end: 795 } } } as AgentOp;
    expect(render(<CompactLine o={remember} inGroup />).container.textContent).toBe(preview);
  });
});

describe('opLabelColor', () => {
  const labels = [
    { id: 'hoc', color: '#7CE3B0' },
    { id: 'canhan', color: '#FF9AC6' },
  ];
  const tasks = [{ id: 't1', labelId: 'hoc' }];
  const mk = (type: AgentOp['type'], args: Record<string, unknown>): AgentOp => ({ id: 'x', type, args, preview: '', risk: 'low' });
  it('lấy nhãn ghi trong đề xuất, rồi nhãn của việc có sẵn', () => {
    expect(opLabelColor(mk('add_task', { label_id: 'hoc' }), tasks, labels)).toBe('#7CE3B0');
    expect(opLabelColor(mk('schedule', { task_id: 't1' }), tasks, labels)).toBe('#7CE3B0');
  });
  it('việc mới không ghi nhãn tô màu Cá nhân như khi lưu; ghi nhớ không có màu', () => {
    expect(opLabelColor(mk('add_task', { title: 'Gọi mẹ' }), tasks, labels)).toBe('#FF9AC6');
    expect(opLabelColor(mk('add_task', { title: 'Gọi mẹ', label_id: 'khong-co' }), tasks, labels)).toBe('#FF9AC6');
    expect(opLabelColor(mk('remember', {}), tasks, labels)).toBeNull();
    expect(opLabelColor(mk('schedule', { task_id: 'khong-co' }), tasks, labels)).toBeNull();
  });
});

describe('chọn đúng việc và luật cần nhớ', () => {
  const typed = (type: AgentOp['type'], args: Record<string, unknown>, preview = 'x'): AgentOp => ({ id: 'b', type, preview, args, risk: 'medium' }) as AgentOp;

  it('dòng việc có bản cùng tên ghi trường phân biệt từ câu của máy chủ', () => {
    const preview = 'Xếp “Gọi mẹ” (chưa có ngày · 30 phút · Cá nhân) vào ngày mai 10:00–10:30';
    render(<CompactLine o={typed('schedule', { title: 'Gọi mẹ', start: 600, duration: 30, peer_ids: ['gm1'] }, preview)} />);
    expect(screen.getByText(preview)).toBeInTheDocument();
  });

  it('điều cần nhớ và thao tác trên một trong các việc cùng tên không được tích sẵn', () => {
    const rule = typed('remember', { text: 'Không xếp sau 18:00', rule: { type: 'no_after', end: 1080 } });
    const pref = typed('remember', { text: 'Thích làm buổi sáng' });
    const complete = typed('complete', { task_id: 'gm2', peer_ids: ['gm1'] });
    const lone = typed('complete', { task_id: 't1' });
    const pickedMove = typed('move', { task_id: 'gm2', date: '2026-11-23', start: 540, peer_ids: ['gm1'], pick_unconfirmed: true });
    const checkedMove = typed('move', { task_id: 'gm2', date: '2026-11-23', start: 540, peer_ids: ['gm1'] });
    const plainMove = typed('move', { task_id: 't1', date: '2026-11-23', start: 540 });
    expect([rule, pref, complete, lone, pickedMove, checkedMove, plainMove].map(needsOptIn)).toEqual([true, true, true, false, true, false, false]);
    const ids = initialChoice({ threadId: 't', version: 'v', state: 'pending', ops: [{ ...rule, id: 'r' }, { ...pref, id: 'p' }, { ...plainMove, id: 'm' }] });
    expect([...ids]).toEqual(['m']);
    render(
      <>
        <RuleNote o={rule} />
        <RuleNote o={pref} />
        <RuleNote o={pickedMove} />
      </>,
    );
    expect(screen.getByText(/tự áp cho mọi lần xếp sau/)).toBeInTheDocument();
    expect(screen.getByText(/Trợ lý sẽ nhớ điều này/)).toBeInTheDocument();
    expect(screen.getByText(/Có việc cùng tên/)).toBeInTheDocument();
  });

  it('giờ người dùng nói ngoài buổi đã khai: để trống ô chọn và ghi rõ khung', () => {
    const outside = typed('schedule', { task_id: 't3', date: '2026-11-23', start: 420, user_specified: true, outside_window: '13:00–18:00' });
    expect(needsOptIn(outside)).toBe(true);
    const ops = [{ ...outside, id: '0' }];
    expect(groupPickable({ threadId: 't', version: 'v', state: 'pending', ops }, ops)).toEqual([]);
    render(
      <>
        <ProposalTags o={outside} />
        <RuleNote o={outside} />
      </>,
    );
    expect(screen.getByText('ngoài buổi đã nói')).toBeInTheDocument();
    expect(screen.getByText(/nằm ngoài 13:00–18:00 bạn đã nói/)).toBeInTheDocument();
  });

  it('ô chọn cả nhóm bỏ qua giờ Trợ lý tự chọn ngoài khung thường', () => {
    const plain = typed('add_task', { title: 'Họp nhóm', date: '2026-11-23', start: 600, duration: 30 });
    const night = typed('add_task', { title: 'Việc đêm', off_hours: 'sớm' });
    const ops = [plain, night].map((o, i) => ({ ...o, id: String(i) }));
    expect(groupPickable({ threadId: 't', version: 'v', state: 'pending', ops }, ops)).toEqual([ops[0]]);
  });
});
