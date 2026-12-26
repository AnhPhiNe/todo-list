import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CONSENT_KEY, decideProposal, sendToAgent } from '../../lib/agentActions';
import type { AgentOp } from '../../lib/agentClient';
import { reviewContext } from '../../lib/agentOps';
import { snapshotVersion } from '../../lib/agentSnapshot';
import { addDays, today } from '../../lib/time';
import { useAssistant, type Msg } from '../../store/assistant';
import { removeTasks } from '../../store/hopViec';
import { emptyData } from '../../store/seed';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';
import { AgentChat } from './AgentChat';
import { friendlyError, isConnectionError } from './agentErrors';

vi.mock('../../lib/agentActions', async (orig) => ({
  ...(await orig<typeof import('../../lib/agentActions')>()),
  sendToAgent: vi.fn(async () => {}),
}));

const op = (id: string, extra: Record<string, unknown>, title: string): AgentOp => ({
  id,
  type: 'schedule',
  args: { task_id: id, date: '2026-11-23', start: 540, duration: 60, title, ...extra },
  preview: `Xếp ${title}`,
  risk: 'low',
});

function proposalMsg(ops: AgentOp[], extra: Partial<Msg> = {}): Msg {
  const d = useStore.getState().data;
  return {
    id: 10,
    role: 'assistant',
    text: 'Mình đề xuất nhé.',
    steps: [],
    proposal: { threadId: 'th', ops, version: snapshotVersion(d.tasks, d.memories), state: 'pending' },
    ...extra,
  };
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(CONSENT_KEY, '1');
  useStore.getState().resetDemo();
  useAssistant.setState({ msgs: [], busy: false, panelOpen: false, draft: '', prev: null, restoredAt: null });
  vi.mocked(sendToAgent).mockClear();
});

describe('Thẻ đề xuất mobile', () => {
  it('để trống đề xuất bỏ giờ giữ ngày cho tới khi người dùng chọn', () => {
    const task = useStore.getState().data.tasks.find((item) => item.id === 't20')!;
    const proposal: AgentOp = {
      id: 'clear-time',
      type: 'update_task',
      preview: 'Bỏ giờ, giữ ngày',
      risk: 'medium',
      args: { task_id: task.id, clear_time: true, original: { date: task.date, start: task.start } },
    };
    useAssistant.setState({ msgs: [proposalMsg([proposal])] });
    render(<AgentChat variant="sheet" />);
    const checkbox = screen.getByRole('checkbox', { name: /Bỏ giờ, giữ ngày/ });
    expect(checkbox).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('button', { name: 'Tích mục muốn duyệt' })).toBeDisabled();
    fireEvent.click(checkbox);
    expect(checkbox).toHaveAttribute('aria-checked', 'true');
    expect(useStore.getState().data.tasks.find((item) => item.id === task.id)?.start).toBe(task.start);
  });

  it('hiện ngày, lý do sau hạn và trái điều đã nhớ, và ô sau hạn để trống', () => {
    const risky = op('b', { after_due: '2026-11-22', breaks_rule: 'Không xếp sau 21:00' }, 'Việc trễ hạn');
    useAssistant.setState({ msgs: [proposalMsg([op('a', {}, 'Việc ổn'), risky])] });
    render(<AgentChat variant="sheet" />);
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(2);
    expect(boxes[0]).toHaveAttribute('aria-checked', 'true');
    expect(boxes[1]).toHaveAttribute('aria-checked', 'false');
    expect(screen.getAllByText('Thứ 2, 23/11')).toHaveLength(1);
    expect(screen.getByText('Sau hạn chót CN 22/11.')).toBeInTheDocument();
    expect(screen.getByText('Trái điều đã nhớ: Không xếp sau 21:00.')).toBeInTheDocument();
    // chưa chọn gì thì nút tắt và nói rõ lý do
    fireEvent.click(boxes[0]);
    expect(screen.getByRole('button', { name: 'Tích mục muốn duyệt' })).toBeDisabled();
  });

  it('duyệt xong thì thẻ thu gọn: số việc đã thêm và lý do của mục không áp được', () => {
    const ops = [op('a', {}, 'Việc 1'), op('b', { start: 600 }, 'Việc 2'), op('c', { date: '2026-11-24' }, 'Việc 3'), op('d', { start: 660 }, 'Việc 4')];
    const m = proposalMsg(ops);
    m.proposal = {
      ...m.proposal!,
      state: 'applied',
      results: [
        { op: ops[0], ok: true },
        { op: ops[1], ok: false, reason: 'việc không còn nữa' },
        { op: ops[2], ok: true },
        { op: ops[3], ok: true },
      ],
    };
    useAssistant.setState({ msgs: [m] });
    render(<MemoryRouter><AgentChat variant="sheet" /></MemoryRouter>);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByText('Đã thêm 3 việc vào lịch')).toBeInTheDocument();
    expect(screen.getByText('Chưa làm được “Việc 2”: việc không còn nữa.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xem Lịch' })).toBeInTheDocument();
  });

  it('thẻ cũ chưa duyệt ghi chú có đề xuất mới, vẫn duyệt được; mục trùng thẻ đã áp không áp lần hai', () => {
    const add = (id: string, title: string, start: number): AgentOp => ({
      id, type: 'add_task', args: { title, date: addDays(today(), 1), start, duration: 30 }, preview: `Thêm ${title}`, risk: 'low',
    });
    const oldCard = proposalMsg([add('o1', 'Soạn bài', 420)], { id: 10 });
    const newCard = proposalMsg([add('n1', 'Soạn bài', 420), add('n2', 'Đá banh', 1260)], { id: 12 });
    useAssistant.setState({ msgs: [oldCard, newCard] });
    render(<MemoryRouter><AgentChat variant="sheet" /></MemoryRouter>);
    expect(screen.getAllByText('Có đề xuất mới hơn ở bên dưới.')).toHaveLength(1);
    // mỗi thẻ còn chờ có đúng một cặp nút duyệt
    expect(screen.getAllByRole('button', { name: /^Bỏ qua/ })).toHaveLength(2);
    // duyệt thẻ cũ trước, rồi thẻ mới: "Soạn bài" chỉ được tạo một lần
    decideProposal(useAssistant.getState().msgs[0], new Set(['o1']));
    decideProposal(useAssistant.getState().msgs[1], new Set(['n1', 'n2']));
    const titles = useStore.getState().data.tasks.map((t) => t.title);
    expect(titles.filter((t) => t === 'Soạn bài')).toHaveLength(1);
    expect(titles).toContain('Đá banh');
    expect(useAssistant.getState().msgs[1].proposal?.results).toEqual([
      expect.objectContaining({ ok: false, reason: 'đã áp ở đề xuất trước' }),
      expect.objectContaining({ ok: true }),
    ]);
  });

  it('xóa tay rồi quay lại: thẻ đang mở tự ghi là đã xong, hoàn tác thì mục mở lại', () => {
    const d = { ...emptyData(), tasks: ['a', 'b'].map((id): Task => ({ id, title: `Việc ${id}`, labelId: 'canhan', duration: 30, status: 'inbox', createdAt: today() })) };
    useStore.setState({ data: d, history: [] });
    const del = (id: string): AgentOp => ({ id: `op-${id}`, type: 'update_task', preview: `Xóa “Việc ${id}”`, risk: 'medium',
      args: { task_id: id, discard: 'task', original: { title: `Việc ${id}`, date: null, start: null } } });
    const m = proposalMsg([del('a'), del('b')]);
    m.proposal!.contexts = Object.fromEntries(m.proposal!.ops.map((o) => [o.id, reviewContext(d, o)]));
    useAssistant.setState({ msgs: [m] });
    render(<MemoryRouter><AgentChat variant="sheet" /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Xóa 2 việc' })).toBeInTheDocument();
    act(() => removeTasks(['a']));
    expect(screen.getByRole('heading', { name: 'Xóa 1 việc' })).toBeInTheDocument();
    expect(screen.getAllByText('Đã xong rồi, không cần duyệt.')).toHaveLength(1);
    act(() => removeTasks(['b']));
    expect(screen.getByRole('heading', { name: 'Đã xong hết rồi' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(Bỏ qua|Duyệt|Tích mục)/ })).not.toBeInTheDocument();
    act(() => useStore.getState().undo());
    const box = screen.getAllByRole('checkbox').find((x) => !(x as HTMLButtonElement).disabled)!;
    fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: /^Duyệt/ }));
    expect(useStore.getState().data.tasks).toEqual([]);
    expect(screen.getByText('Đã làm 1 thay đổi')).toBeInTheDocument();
    expect(screen.getByText(/^Đã xong từ trước: /)).toBeInTheDocument();
  });

  it('ẩn nút Chat mới khi chưa có hội thoại và hiện thẻ gợi ý ở màn chào', () => {
    render(<AgentChat variant="mobile" />);
    expect(screen.queryByRole('button', { name: 'Chat mới' })).not.toBeInTheDocument();
    expect(screen.getByText('Chuẩn bị ngày mai')).toBeInTheDocument();
  });

  it('Chuẩn bị ngày mai gửi ngay; Trợ lý không có nút Xếp nhanh', () => {
    render(<AgentChat variant="mobile" />);
    expect(screen.queryByRole('button', { name: /Xếp nhanh/ })).toBeNull();
    fireEvent.click(screen.getByText('Chuẩn bị ngày mai'));
    expect(sendToAgent).toHaveBeenCalledWith('Chuẩn bị cho ngày mai');
  });
});

describe('Lỗi mất kết nối', () => {
  const failed: Msg[] = [
    { id: 1, role: 'user', text: 'Chuẩn bị cho ngày mai', steps: [] },
    { id: 2, role: 'assistant', text: '', steps: [], error: 'Chưa kết nối được máy chủ Trợ lý. Gửi lại cùng câu để Nhịp kiểm tra lượt cũ.' },
  ];

  it('nhận diện lỗi kết nối và bỏ từ kỹ thuật ở lỗi khác', () => {
    expect(isConnectionError(failed[1].error!)).toBe(true);
    expect(isConnectionError('Mất kết nối với Trợ lý giữa chừng. Bạn thử lại nhé.')).toBe(true);
    expect(isConnectionError('Hôm nay bạn đã hết lượt')).toBe(false);
    expect(friendlyError('Máy chủ Trợ lý đang bận. Gửi lại cùng câu để Nhịp kiểm tra lượt cũ.')).toBe('Trợ lý đang bận.');
  });

  it.each([
    ['desktop', () => render(<AgentChat />)],
    ['mobile', () => render(<AgentChat variant="sheet" />)],
  ])('%s: hiện câu thân thiện và Thử lại gửi lại đúng câu cũ', (_n, mount) => {
    useAssistant.setState({ msgs: failed });
    mount();
    expect(screen.getByText(/Chưa kết nối được với Trợ lý/)).toBeInTheDocument();
    expect(screen.queryByText(/máy chủ|lượt cũ/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xếp nhanh/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(sendToAgent).toHaveBeenCalledWith('Chuẩn bị cho ngày mai');
    expect(useAssistant.getState().msgs).toHaveLength(0);
  });
});

describe('Màn Bật Trợ lý', () => {
  it('giới thiệu ba điều kèm ví dụ, chạm vào mục nào hiện ví dụ mục đó; dữ liệu thu gọn trong details', () => {
    localStorage.removeItem(CONSENT_KEY);
    const { container } = render(<AgentChat />);
    expect(container.querySelector('.tro-me')).toHaveTextContent('Mai 9h nộp hồ sơ, tối học guitar 1 tiếng');
    fireEvent.click(screen.getByRole('button', { name: 'Ghi nhớ' }));
    expect(container.querySelector('.tro-me')).toHaveTextContent('Từ giờ đừng xếp việc sau 21h');
    expect(screen.getByText(/Bạn đồng ý thì lịch mới đổi/)).toBeInTheDocument();
    expect(screen.getByText(/Miễn phí 3 lượt mỗi ngày/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bật Trợ lý' })).toBeInTheDocument();
    const details = container.querySelector('details') as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(within(details).getByText('Dữ liệu nào được gửi cho AI?')).toBeInTheDocument();
  });
});

describe('Màn mở đầu', () => {
  it('còn việc chưa có giờ: nút chính nhờ Trợ lý xếp', () => {
    render(<AgentChat variant="mobile" />);
    fireEvent.click(screen.getByRole('button', { name: /^Nhờ Nhịp xếp \d+ việc chưa có giờ$/ }));
    expect(sendToAgent).toHaveBeenCalledWith('Xếp giúp mình các việc chưa có giờ');
  });

  it('người mới chưa có việc nào: mời kể việc, không nhắc đi xếp việc', () => {
    useStore.setState((s) => ({ data: { ...s.data, tasks: [] } }));
    render(<AgentChat variant="mobile" />);
    expect(screen.queryByRole('button', { name: /^Nhờ Nhịp xếp/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Kể việc cần làm' }));
    expect(screen.getByRole('textbox', { name: 'Nhắn Trợ lý' })).toHaveAttribute('placeholder', 'Ví dụ: ôn thi 2 tiếng, mua quà');
    expect(sendToAgent).not.toHaveBeenCalled();
  });

  it('Cách nhắn hiệu quả: xem từng mẹo, dùng thử thì điền câu vào ô nhắn chứ không gửi', () => {
    Element.prototype.scrollTo = (() => Promise.resolve()) as unknown as typeof Element.prototype.scrollTo;
    render(<AgentChat />);
    fireEvent.click(screen.getByRole('button', { name: 'Cách nhắn hiệu quả' }));
    const dlg = screen.getByRole('dialog', { name: 'Cách nhắn hiệu quả' });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Mẹo tiếp' }));
    expect(within(dlg).getByText('Nói rõ làm bao lâu')).toBeInTheDocument();
    // scrollTo trả Promise như trình duyệt mới: xem hết các mẹo không được vỡ trang
    fireEvent.click(within(dlg).getByRole('button', { name: 'Mẹo tiếp' }));
    fireEvent.click(within(dlg).getByRole('button', { name: 'Mẹo tiếp' }));
    fireEvent.click(within(dlg).getByRole('button', { name: 'Mẹo trước' }));
    fireEvent.click(within(dlg).getByRole('button', { name: 'Mẹo trước' }));
    fireEvent.click(within(dlg).getByRole('button', { name: 'Dùng thử câu này' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Nhắn Trợ lý' })).toHaveValue('Mai ôn thi từ 14h đến 16h');
    expect(sendToAgent).not.toHaveBeenCalled();
  });
});

describe('Độ dài trên thẻ đề xuất', () => {
  it('giờ hiện từ mấy giờ đến mấy giờ; bấm 2 giờ thì giờ kết thúc tự đổi', () => {
    const d = addDays(today(), 1);
    const add: AgentOp = { id: 'g', type: 'add_task', args: { title: 'Học guitar', date: d, start: 1140, duration: 60 }, preview: 'Thêm Học guitar', risk: 'low' };
    useAssistant.setState({ msgs: [proposalMsg([add])] });
    render(<AgentChat variant="mobile" />);
    expect(screen.getByText('20:00')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Đổi giờ Học guitar/ }));
    expect(screen.getByRole('button', { name: '1 giờ' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: '2 giờ' }));
    expect(screen.getByRole('textbox', { name: 'Kết thúc' })).toHaveValue('21:00');
    fireEvent.click(screen.getByRole('button', { name: 'Xong' }));
    expect(useAssistant.getState().msgs[0].proposal!.ops[0].args.duration).toBe(120);
  });
});

describe('Thẻ trùng giờ', () => {
  const day = addDays(today(), 1);
  const clash = (id: string, title: string, start: number): AgentOp => ({
    id, type: 'add_task', risk: 'medium', preview: 'Thêm',
    args: { title, date: day, start, duration: 30, user_specified: true, conflicts: [{ title: 'Họp nhóm', time: '10:00–11:00' }] },
  });
  const plain: AgentOp = { id: 'ok', type: 'add_task', args: { title: 'Nộp học phí', date: day, start: 540, duration: 20 }, preview: 'Thêm', risk: 'low' };
  const saved = (title: string) => useStore.getState().data.tasks.find((t) => t.title === title);
  const show = (ops: AgentOp[], variant: 'mobile' | 'page' = 'mobile') => {
    act(() => useStore.getState().change('Họp', (d) => ({ ...d, tasks: [{ ...d.tasks[0]!, id: 'hop', title: 'Họp nhóm', date: day, start: 600, duration: 60, status: 'scheduled' as const }] })));
    useAssistant.setState({ msgs: [proposalMsg(ops)] });
    render(<MemoryRouter><AgentChat variant={variant} /></MemoryRouter>);
  };

  it('một việc trùng: hỏi một câu, chạm một nút là thêm đúng giờ đó, không có nút duyệt', () => {
    show([clash('a', 'Gọi mẹ', 615)]);
    expect(screen.getByRole('heading', { name: 'Gọi mẹ trùng giờ với Họp nhóm' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Duyệt|Tích mục|Bỏ qua/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Thêm lúc / }));
    const at = saved('Gọi mẹ')!.start!;
    expect(at + 30 <= 600 || at >= 660).toBe(true);
    expect(screen.getByRole('heading', { name: 'Đã thêm “Gọi mẹ”' })).toBeInTheDocument();
  });

  it('một việc trùng: vẫn thêm thì giữ giờ đã nói; không thêm thì không áp gì', () => {
    show([clash('a', 'Gọi mẹ', 615)]);
    fireEvent.click(screen.getByRole('button', { name: /^Vẫn thêm lúc 10:15/ }));
    expect(saved('Gọi mẹ')!.start).toBe(615);
    act(() => useAssistant.setState({ msgs: [proposalMsg([clash('b', 'Đọc sách', 615)])] }));
    fireEvent.click(screen.getByRole('button', { name: 'Không thêm' }));
    expect(saved('Đọc sách')).toBeUndefined();
    expect(useAssistant.getState().msgs[0].proposal!.state).not.toBe('pending');
  });

  it('nhiều việc: chọn ngay dưới việc trùng rồi duyệt; việc kia không bị chặn', () => {
    show([plain, clash('a', 'Gọi mẹ', 615)]);
    expect(screen.getByRole('heading', { name: 'Thêm 2 việc' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Duyệt 1 việc' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Vẫn để 10:15' }));
    fireEvent.click(screen.getByRole('button', { name: 'Duyệt 2 việc' }));
    expect(saved('Gọi mẹ')!.start).toBe(615);
    expect(saved('Nộp học phí')!.start).toBe(540);
  });

  const pickOther = (from: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'Chọn giờ khác' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Bắt đầu' }), { target: { value: from } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm' }));
  };

  it('cảnh báo về giờ nằm ở ô giờ đang trùng, không đứng chung cho cả giờ gợi ý', () => {
    const o = clash('a', 'Gọi mẹ', 615);
    show([{ ...o, args: { ...o.args, outside_window: '14:00–17:00' } }]);
    expect(screen.getByRole('button', { name: /^Vẫn thêm lúc 10:15/ })).toHaveTextContent('Ngoài khung 14:00–17:00');
    expect(screen.getAllByText(/Ngoài khung/)).toHaveLength(1);
  });

  it('chọn giờ khác: giờ trống thì thêm luôn', () => {
    show([clash('a', 'Gọi mẹ', 615)]);
    pickOther('14:00');
    expect(saved('Gọi mẹ')!.start).toBe(840);
  });

  it('chọn giờ khác mà vẫn trùng thì chưa thêm, thẻ hỏi lại với giờ mới', () => {
    show([clash('a', 'Gọi mẹ', 615)]);
    pickOther('10:20');
    expect(saved('Gọi mẹ')).toBeUndefined();
    expect(screen.getByRole('button', { name: /^Vẫn thêm lúc 10:20/ })).toBeInTheDocument();
  });

  it('thẻ dài: việc trùng lên đầu, phần còn lại thu gọn nhưng vẫn được duyệt đủ', () => {
    const many = Array.from({ length: 11 }, (_, i): AgentOp => ({ ...plain, id: `v${i}`, args: { title: `Việc ${i}`, date: addDays(day, 1 + Math.floor(i / 3)), start: 540 + (i % 3) * 60, duration: 30 } }));
    show([...many, clash('a', 'Gọi mẹ', 615)], 'page');
    expect(screen.getAllByRole('checkbox').map((x) => x.getAttribute('aria-label'))).toEqual(['Gọi mẹ', 'Việc 0', 'Việc 1', 'Việc 2']);
    expect(screen.getByRole('button', { name: 'Duyệt 11 việc' }).closest('.tro-card')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Vẫn để 10:15' }));
    expect(screen.getAllByRole('checkbox')[0]).toHaveAccessibleName('Gọi mẹ'); // đã chọn xong vẫn đứng yên chỗ cũ
    fireEvent.click(screen.getByRole('button', { name: /^Xem 8 việc còn lại, tới / }));
    expect(screen.getAllByRole('checkbox')).toHaveLength(12);
    fireEvent.click(screen.getByRole('button', { name: 'Thu gọn' }));
    fireEvent.click(screen.getByRole('button', { name: 'Duyệt 12 việc' }));
    expect(useStore.getState().data.tasks).toHaveLength(13);
  });

  it('thẻ dài: việc bị cảnh báo không bao giờ nằm trong phần thu gọn', () => {
    const many = Array.from({ length: 9 }, (_, i): AgentOp => ({ ...plain, id: `v${i}`, args: { title: `Việc ${i}`, date: addDays(day, i), start: 540, duration: 30, ...(i === 8 && { long_duration: 300 }) } }));
    show(many);
    expect(screen.getAllByRole('checkbox')[0]).toHaveAccessibleName('Việc 8');
    expect(screen.getByText('Dài 5 giờ.')).toBeInTheDocument();
  });
});

describe('Câu dài', () => {
  it.each([
    ['máy tính', () => <AgentChat />],
    ['điện thoại', () => <AgentChat variant="sheet" />],
  ])('trên %s: nhận đủ 4.000 ký tự nhiều dòng; dài hơn thì báo rõ và không gửi', (_name, ui) => {
    render(ui());
    const box = screen.getByRole('textbox', { name: 'Nhắn Trợ lý' }) as HTMLTextAreaElement;
    const send = screen.getByRole('button', { name: 'Gửi' });
    fireEvent.change(box, { target: { value: 'x'.repeat(4001) } });
    expect(box.value).toHaveLength(4001); // không lặng lẽ cắt phần cuối
    expect(screen.getByRole('alert')).toHaveTextContent('4.001 ký tự');
    expect(send).toBeDisabled();
    fireEvent.submit(box.closest('form')!);
    expect(sendToAgent).not.toHaveBeenCalled();

    const timetable = `Thứ 2: Toán 7h\n${'y'.repeat(3900)}`;
    fireEvent.change(box, { target: { value: timetable } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.submit(box.closest('form')!);
    expect(sendToAgent).toHaveBeenCalledWith(timetable);
  });
});
