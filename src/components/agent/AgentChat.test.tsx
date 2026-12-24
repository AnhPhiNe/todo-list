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
  useAssistant.setState({ msgs: [], busy: false, panelOpen: false, draft: '', prev: null, restoredAt: null });
});

describe('AgentChat & ProposalCard', () => {
  it('đang chạy: nói việc đang làm bằng tiếng Việt, không lộ tên công cụ', () => {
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

    const box = (name: string) => screen.getByRole('checkbox', { name });
    expect(box('Việc hợp lệ 1')).toBeChecked();
    expect(box('Việc vừa trễ hạn vừa trái luật')).not.toBeChecked();

    expect(screen.getByText('Sau hạn chót CN 22/11.')).toBeInTheDocument();
    expect(screen.getByText('Trái điều đã nhớ: Không xếp việc sau 21:00.')).toBeInTheDocument();

    // bỏ tích hai mục rồi chọn cả nhóm: đề xuất rủi ro vẫn phải giữ nguyên chưa tích
    fireEvent.click(box('Việc hợp lệ 1'));
    fireEvent.click(box('Việc hợp lệ 2'));
    expect(box('Việc hợp lệ 1')).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Chọn cả 2 mục' }));
    expect(box('Việc hợp lệ 1')).toBeChecked();
    expect(box('Việc vừa trễ hạn vừa trái luật')).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Duyệt 3 mục' })).toBeEnabled();
  });

  it('xóa cả lịch dạy: mục dừng chuỗi để trống sẵn, một chạm chọn hết', () => {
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
    const rows = () => ops.map((o) => screen.getByRole('checkbox', { name: new RegExp(o.args.source_title as string) }).getAttribute('aria-checked'));
    expect(rows()).toEqual(['false', 'false', 'false', 'false']);
    expect(screen.getByRole('button', { name: 'Tích mục muốn duyệt' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Chọn cả 4 mục' }));
    expect(rows()).toEqual(['true', 'true', 'true', 'true']);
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
    expect(screen.queryByText(/Lịch đã đổi từ lúc Trợ lý đọc/)).not.toBeInTheDocument();

    act(() => {
      useStore.getState().change('Thêm nhớ', (cur) => ({
        ...cur,
        memories: [{ id: 'mem1', text: 'Ngủ trước 23:00', kind: 'pref', createdAt: '2026-11-22' }, ...cur.memories],
      }));
    });
    expect(screen.getByText(/Lịch đã đổi từ lúc Trợ lý đọc/)).toBeInTheDocument();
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
    const strong = container.querySelector('.tro-say strong');
    expect(strong?.textContent).toBe('Ôn thi');
    expect(container.querySelectorAll('.tro-say ul li')).toHaveLength(2);
    expect(screen.queryByText(/\*\*Ôn thi\*\*/)).not.toBeInTheDocument();
  });
});
