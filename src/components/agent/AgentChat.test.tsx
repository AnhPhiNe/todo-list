import { act, fireEvent, render, screen } from '@testing-library/react';
import { CONSENT_KEY } from '../../lib/agentActions';
import type { AgentOp } from '../../lib/agentClient';
import { snapshotVersion } from '../../lib/agentSnapshot';
import { useAssistant } from '../../store/assistant';
import { useStore } from '../../store/store';
import { AgentChat } from './AgentChat';

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(CONSENT_KEY, '1');
  useStore.getState().resetDemo();
  useAssistant.setState({ msgs: [], busy: false, panelOpen: false, fallback: null });
});

describe('AgentChat & ProposalCard', () => {
  it('hiển thị nhãn tiếng Việt cho bước ghi nhớ và quên điều đã nhớ', () => {
    useAssistant.setState({
      msgs: [
        {
          id: 1,
          role: 'assistant',
          text: 'Mình đề xuất nhé.',
          streaming: true,
          steps: [
            { tool: 'propose_remember', done: true, ok: true },
            { tool: 'propose_forget', done: false },
          ],
        },
      ],
    });
    render(<AgentChat />);
    expect(screen.getByText('Soạn đề xuất ghi nhớ')).toBeInTheDocument();
    expect(screen.getAllByText('Đang soạn đề xuất quên điều đã nhớ…').length).toBeGreaterThan(0);
    expect(screen.queryByText('propose_remember')).not.toBeInTheDocument();
    expect(screen.queryByText('propose_forget')).not.toBeInTheDocument();
  });

  it('ô nhóm theo ngày không tự tích đề xuất rủi ro và hiển thị đủ cả hai cảnh báo', () => {
    const ops: AgentOp[] = [
      { id: 'op1', type: 'schedule', args: { task_id: 't1', date: '2026-11-23', start: 540, duration: 60, title: 'Việc hợp lệ 1' }, preview: 'Xếp Việc hợp lệ 1', risk: 'low' },
      { id: 'op2', type: 'schedule', args: { task_id: 't2', date: '2026-11-23', start: 600, duration: 30, title: 'Việc hợp lệ 2' }, preview: 'Xếp Việc hợp lệ 2', risk: 'low' },
      { id: 'op3', type: 'schedule', args: { task_id: 't3', date: '2026-11-23', start: 660, duration: 30, title: 'Việc hợp lệ 3' }, preview: 'Xếp Việc hợp lệ 3', risk: 'low' },
      {
        id: 'op4',
        type: 'schedule',
        args: {
          task_id: 't4',
          date: '2026-11-23',
          start: 1290,
          duration: 60,
          title: 'Việc vừa trễ hạn vừa trái luật',
          after_due: '2026-11-22',
          breaks_rule: 'Không xếp việc sau 21:00',
        },
        preview: 'Xếp Việc vừa trễ hạn vừa trái luật',
        risk: 'medium',
      },
    ];
    const d = useStore.getState().data;
    useAssistant.setState({
      msgs: [
        {
          id: 2,
          role: 'assistant',
          text: 'Mình đề xuất 4 việc.',
          steps: [],
          proposal: { threadId: 'th1', ops, version: snapshotVersion(d.tasks, d.memories), state: 'pending' },
        },
      ],
    });
    render(<AgentChat />);

    const groupBox = screen.getByLabelText(/Chọn mọi đề xuất/) as HTMLInputElement;
    const safeBox = screen.getByLabelText(/Việc hợp lệ 1/) as HTMLInputElement;
    const riskyBox = screen.getByLabelText(/Việc vừa trễ hạn vừa trái luật/) as HTMLInputElement;

    expect(groupBox.checked).toBe(true);
    expect(safeBox.checked).toBe(true);
    expect(riskyBox.checked).toBe(false);

    // Hiển thị đủ cả 2 nhãn cảnh báo + dòng lý do trái điều đã nhớ cho bàn phím/cảm ứng
    expect(screen.getByText(/sau hạn CN 22\/11/)).toBeInTheDocument();
    expect(screen.getByText('trái điều đã nhớ')).toBeInTheDocument();
    expect(screen.getByText('Trái điều đã nhớ: Không xếp việc sau 21:00')).toBeInTheDocument();

    // Bỏ tích rồi tích lại nhóm ngày: đề xuất rủi ro vẫn phải giữ nguyên chưa tích
    fireEvent.click(groupBox);
    expect(safeBox.checked).toBe(false);
    expect(riskyBox.checked).toBe(false);
    fireEvent.click(groupBox);
    expect(safeBox.checked).toBe(true);
    expect(riskyBox.checked).toBe(false);
  });

  it('xóa cả lịch dạy: mục dừng chuỗi để trống sẵn, một chạm ô nhóm chọn hết, chạm lần nữa bỏ hết', () => {
    const ops: AgentOp[] = ['10A13', '11A15', '10A09', '11A07'].map((title, i) => ({
      id: `s${i}`,
      type: 'update_series',
      args: { series_id: `rp-${i}`, from_date: '2026-12-08', stop: true, source_title: title },
      preview: `Dừng lặp “${title}” từ 8/12`,
      risk: 'medium',
    }));
    const d = useStore.getState().data;
    useAssistant.setState({
      msgs: [{ id: 3, role: 'assistant', text: 'Mình đề xuất dừng 4 chuỗi.', steps: [], proposal: { threadId: 'th2', ops, version: snapshotVersion(d.tasks, d.memories), state: 'pending' } }],
    });
    render(<AgentChat />);
    const rows = () => ops.map((o) => screen.getByLabelText(new RegExp(o.args.source_title as string)) as HTMLInputElement);
    const groupBox = screen.getByLabelText(/Chọn mọi đề xuất/) as HTMLInputElement;
    expect(rows().every((b) => !b.checked)).toBe(true);
    expect(groupBox.disabled).toBe(false);
    fireEvent.click(groupBox);
    expect(rows().every((b) => b.checked)).toBe(true);
    fireEvent.click(groupBox);
    expect(rows().every((b) => !b.checked)).toBe(true);
  });

  it('cảnh báo dữ liệu đã đổi tự bật khi việc hoặc trí nhớ thay đổi', () => {
    const ops: AgentOp[] = [{ id: 'op1', type: 'remember', args: { text: 'Luật mới' }, preview: 'Ghi nhớ “Luật mới”', risk: 'low' }];
    const d = useStore.getState().data;
    useAssistant.setState({
      msgs: [
        {
          id: 3,
          role: 'assistant',
          text: 'Ghi nhớ nhé.',
          steps: [],
          proposal: { threadId: 'th2', ops, version: snapshotVersion(d.tasks, d.memories), state: 'pending' },
        },
      ],
    });
    render(<AgentChat />);
    expect(screen.queryByText(/Dữ liệu đã đổi từ lúc Trợ lý đọc/)).not.toBeInTheDocument();

    act(() => {
      useStore.getState().change('Thêm nhớ', (cur) => ({
        ...cur,
        memories: [{ id: 'mem1', text: 'Ngủ trước 23:00', kind: 'pref', createdAt: '2026-11-22' }, ...cur.memories],
      }));
    });
    expect(screen.getByText(/Dữ liệu đã đổi từ lúc Trợ lý đọc/)).toBeInTheDocument();
  });

  it('hiển thị chữ in đậm và danh sách gạch đầu dòng thay vì xóa dấu sao', () => {
    useAssistant.setState({
      msgs: [
        {
          id: 4,
          role: 'assistant',
          text: 'Hôm nay bạn có:\n- **Ôn thi** vào 09:00\n- Đọc sách 20 trang',
          steps: [],
        },
      ],
    });
    const { container } = render(<AgentChat />);
    const strong = container.querySelector('.tx strong');
    expect(strong?.textContent).toBe('Ôn thi');
    expect(container.querySelectorAll('.tx ul li')).toHaveLength(2);
    expect(screen.queryByText(/\*\*Ôn thi\*\*/)).not.toBeInTheDocument();
  });
});
