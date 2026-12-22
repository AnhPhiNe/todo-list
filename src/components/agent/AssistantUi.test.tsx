import { fireEvent, render, screen, within } from '@testing-library/react';
import { CONSENT_KEY, decideProposal, sendToAgent } from '../../lib/agentActions';
import type { AgentOp } from '../../lib/agentClient';
import { snapshotVersion } from '../../lib/agentSnapshot';
import { addDays, today } from '../../lib/time';
import { MobileAssistantContent } from '../../mobile/MobileAssistant';
import { useAssistant, type Msg } from '../../store/assistant';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';
import { AgentChat } from './AgentChat';
import { buildExample } from './previewExample';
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
  useAssistant.setState({ msgs: [], busy: false, panelOpen: false, fallback: null });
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
    render(<MobileAssistantContent isSheet />);
    const checkbox = screen.getByRole('checkbox', { name: /Bỏ giờ, giữ ngày/ });
    expect(checkbox).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('button', { name: 'Duyệt' })).toBeDisabled();
    fireEvent.click(checkbox);
    expect(checkbox).toHaveAttribute('aria-checked', 'true');
    expect(useStore.getState().data.tasks.find((item) => item.id === task.id)?.start).toBe(task.start);
  });

  it('hiện ngày, tag sau hạn, ghi chú luật, và ô sau hạn để trống', () => {
    const risky = op('b', { after_due: '2026-11-22', breaks_rule: 'Không xếp sau 21:00' }, 'Việc trễ hạn');
    useAssistant.setState({ msgs: [proposalMsg([op('a', {}, 'Việc ổn'), risky])] });
    render(<MobileAssistantContent isSheet />);
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(2);
    expect(boxes[0]).toHaveAttribute('aria-checked', 'true');
    expect(boxes[1]).toHaveAttribute('aria-checked', 'false');
    expect(screen.getAllByText('T2 23/11')).toHaveLength(2);
    expect(screen.getByText('sau hạn CN 22/11')).toBeInTheDocument();
    expect(screen.getByText('trái điều đã nhớ')).toBeInTheDocument();
    expect(screen.getByText('Trái điều đã nhớ: Không xếp sau 21:00')).toBeInTheDocument();
    // chưa chọn gì thì giữ nhãn Duyệt (tắt) và gợi ý nhỏ
    fireEvent.click(boxes[0]);
    expect(screen.getByRole('button', { name: 'Duyệt' })).toBeDisabled();
    expect(screen.getByText('Chọn ít nhất một đề xuất')).toBeInTheDocument();
  });

  it('từ 4 đề xuất thì gộp theo ngày và báo kết quả từng dòng sau khi áp', () => {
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
    render(<MobileAssistantContent isSheet />);
    expect(screen.getByRole('checkbox', { name: 'Chọn mọi đề xuất T2 23/11' })).toBeInTheDocument();
    // nhóm chỉ một mục: có tên nhóm nhưng không có ô "chọn mọi" trùng với ô của chính mục đó
    expect(screen.getByText('T3 24/11')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Chọn mọi đề xuất T3 24/11' })).not.toBeInTheDocument();
    expect(screen.getByText('Đã áp 3/4')).toBeInTheDocument();
    expect(screen.getByText('Không áp: việc không còn nữa')).toBeInTheDocument();
  });

  it('thẻ cũ chưa duyệt ghi chú có đề xuất mới, vẫn duyệt được; mục trùng thẻ đã áp không áp lần hai', () => {
    const add = (id: string, title: string, start: number): AgentOp => ({
      id, type: 'add_task', args: { title, date: addDays(today(), 1), start, duration: 30 }, preview: `Thêm ${title}`, risk: 'low',
    });
    const oldCard = proposalMsg([add('o1', 'Soạn bài', 420)], { id: 10 });
    const newCard = proposalMsg([add('n1', 'Soạn bài', 420), add('n2', 'Đá banh', 1260)], { id: 12 });
    useAssistant.setState({ msgs: [oldCard, newCard] });
    render(<MobileAssistantContent isSheet />);
    expect(screen.getAllByText('Có đề xuất mới bên dưới')).toHaveLength(1);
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

  it('ẩn nút Mới khi chưa có hội thoại và hiện thẻ gợi ý ở màn chào', () => {
    render(<MobileAssistantContent isSheet={false} />);
    expect(screen.queryByRole('button', { name: 'Mới' })).not.toBeInTheDocument();
    expect(screen.getByText('Chuẩn bị cho ngày mai')).toBeInTheDocument();
    expect(screen.queryByText(/Chạm một gợi ý/)).not.toBeInTheDocument();
  });

  it('thẻ nhập lịch điền câu mở đầu vào ô nhập chứ không gửi; thẻ thường gửi ngay', () => {
    render(<MobileAssistantContent isSheet={false} />);
    fireEvent.click(screen.getByText('Nhập thời khóa biểu, lịch ca'));
    expect(sendToAgent).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText(/Nhắn Nhịp/)).toHaveValue('Thêm lịch lặp hằng tuần từ tuần sau, nhắc trước 10 phút: ');
    fireEvent.click(screen.getByText('Chuẩn bị cho ngày mai'));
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
    ['mobile', () => render(<MobileAssistantContent isSheet />)],
  ])('%s: hiện câu thân thiện và Thử lại gửi lại đúng câu cũ', (_n, mount) => {
    useAssistant.setState({ msgs: failed });
    mount();
    expect(screen.getByText('Nhịp đang mất kết nối.')).toBeInTheDocument();
    expect(screen.queryByText(/máy chủ|lượt cũ/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(sendToAgent).toHaveBeenCalledWith('Chuẩn bị cho ngày mai');
    expect(useAssistant.getState().msgs).toHaveLength(0);
  });
});

describe('Màn Bật Trợ lý', () => {
  it('ví dụ trước, cam kết, nút bật, dữ liệu thu gọn trong details', () => {
    localStorage.removeItem(CONSENT_KEY);
    const { container } = render(<AgentChat />);
    expect(screen.getByText(/Ví dụ với dữ liệu của bạn|Ví dụ minh họa/)).toBeInTheDocument();
    expect(screen.getByText('Bạn duyệt trước khi có gì thay đổi, và luôn hoàn tác được.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bật Trợ lý' })).toBeInTheDocument();
    const details = container.querySelector('details.ai-why') as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(within(details).getByText('Dữ liệu nào được gửi?')).toBeInTheDocument();
  });
});

describe('buildExample', () => {
  const task = (id: string, duration: number, extra: Partial<Task> = {}): Task => ({ id, title: `Việc ${id}`, labelId: 'x', duration, status: 'inbox', createdAt: '2026-11-23', ...extra });

  it('xếp việc Hộp việc vào khung trống chiều nay', () => {
    const ex = buildExample([task('a', 30), task('b', 60)], '2026-11-23', 600);
    expect(ex.real).toBe(true);
    expect(ex.headline).toBe('Mình có thể xếp 2 việc vào 14:00–15:30 chiều nay');
    expect(ex.rows).toHaveLength(2);
  });

  it('né việc đã xếp', () => {
    const tasks = [task('a', 60), task('z', 120, { status: 'scheduled', date: '2026-11-23', start: 840 })];
    const ex = buildExample(tasks, '2026-11-23', 600);
    expect(ex.rows[0].time).toBe('16:00–17:00');
  });

  it('chiều nay đã qua thì dùng chiều mai; không có việc thì ví dụ tĩnh', () => {
    expect(buildExample([task('a', 30)], '2026-11-23', 1100).headline).toContain('chiều mai');
    const none = buildExample([], '2026-11-23', 600);
    expect(none.real).toBe(false);
    expect(none.rows).toHaveLength(0);
  });
});

describe('Câu dài', () => {
  it.each([
    ['máy tính', () => <AgentChat />],
    ['điện thoại', () => <MobileAssistantContent isSheet />],
  ])('trên %s: nhận đủ 4.000 ký tự nhiều dòng; dài hơn thì báo rõ và không gửi', (_name, ui) => {
    render(ui());
    const box = screen.getByRole('textbox', { name: 'Câu hỏi cho Trợ lý' }) as HTMLTextAreaElement;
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
