import { render, screen } from '@testing-library/react';
import { RuleNote, ProposalTags, elapsedLabel, AFTER_DUE_NOTE, hasNewerProposal, initialChoice, needsOptIn, proposalHeading, opLabelColor } from './proposalParts';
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
