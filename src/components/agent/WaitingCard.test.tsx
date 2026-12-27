import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CONSENT_KEY, decideProposal, outcomeNote } from '../../lib/agentActions';
import { resume, type AgentOp } from '../../lib/agentClient';
import { reviewContext } from '../../lib/agentOps';
import { snapshotVersion } from '../../lib/agentSnapshot';
import { addDays, today } from '../../lib/time';
import { useAssistant, type Msg } from '../../store/assistant';
import { emptyData } from '../../store/seed';
import { useStore } from '../../store/store';
import { AgentChat, type ChatVariant } from './AgentChat';

vi.mock('../../lib/agentClient', async (orig) => ({ ...(await orig<typeof import('../../lib/agentClient')>()), resume: vi.fn(async () => {}), warmAgent: vi.fn() }));

const mai = addDays(today(), 1);
const add = (id: string, title: string, start: number, extra: Record<string, unknown> = {}): AgentOp => ({
  id, type: 'add_task', args: { title, date: mai, start, duration: 30, ...extra }, preview: `Thêm ${title}`, risk: 'low',
});
const the = (id: number, ops: AgentOp[], text = `Lời ${id}.`): Msg => {
  const d = useStore.getState().data;
  return {
    id, role: 'assistant', text, steps: [],
    proposal: { threadId: `t${id}`, ops, version: snapshotVersion(d.tasks, d.memories), state: 'pending', contexts: Object.fromEntries(ops.map((o) => [o.id, reviewContext(d, o)])) },
  };
};
const cau = (id: number, role: 'user' | 'assistant', text: string): Msg => ({ id, role, text, steps: [] });
const hien = (msgs: Msg[], variant: ChatVariant = 'mobile', busy = false) => {
  useAssistant.setState({ msgs, busy });
  return render(<MemoryRouter><AgentChat variant={variant} /></MemoryRouter>);
};
const ten = () => useStore.getState().data.tasks.map((t) => t.title).sort();
const gio = (title: string) => useStore.getState().data.tasks.find((t) => t.title === title)?.start;
const tin = (id: number) => useAssistant.getState().msgs.find((m) => m.id === id);
const o = (name: string) => screen.getByRole('checkbox', { name });
const bam = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

// tin nhắn trong test tự đặt mã: đẩy bộ đếm mã của kho qua hẳn các mã đó
beforeAll(() => {
  for (let i = 0; i < 60; i++) useAssistant.getState().push(cau(0, 'user', ''));
});

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(CONSENT_KEY, '1');
  useStore.setState({ data: emptyData(), history: [], toast: null });
  useAssistant.setState({ msgs: [], busy: false, panelOpen: false, draft: '', prev: null, restoredAt: null });
  vi.mocked(resume).mockClear();
});

const hai = () => [the(1, [add('op1', 'Đi chợ', 480), add('op2', 'Dọn phòng', 600)]), the(2, [add('op1', 'Học bài', 900)])];

describe('Mục chưa duyệt từ trước nằm chung thẻ mới', () => {
  it.each(['mobile', 'page'] as const)('để trống sẵn; chọn cả hai rồi duyệt một lần, hoàn tác một lần (%s)', (variant) => {
    hien(hai(), variant);
    expect(screen.getByText('Đi chợ và Dọn phòng đang chờ ở thẻ bên dưới.')).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox').map((x) => x.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    expect(screen.getAllByRole('button', { name: /^Duyệt/ })).toHaveLength(1);
    bam('Chọn cả 2 việc');
    bam('Duyệt 3 việc');
    expect(ten()).toEqual(['Dọn phòng', 'Học bài', 'Đi chợ']);
    expect(useStore.getState().history).toHaveLength(1);
    expect(useStore.getState().toast).toBeNull();
    expect(screen.getByRole('heading', { name: 'Đã thêm 3 việc vào lịch' })).toBeInTheDocument();
    expect(screen.getByText('08:00 – 08:30')).toBeInTheDocument();
    expect(screen.getByText('Đi chợ và Dọn phòng đã được duyệt ở thẻ bên dưới.')).toBeInTheDocument();
    bam('Hoàn tác');
    expect(ten()).toEqual([]);
    // mở lại thì mỗi mục về đúng thẻ gốc, lại chờ như cũ
    bam('Xem lại');
    expect(tin(1)!.proposal!.superseded).toEqual({});
    expect(tin(2)!.proposal!.ops.map((x) => x.id)).toEqual(['op1']);
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
  });

  it('chỉ duyệt việc mới thì việc cũ vẫn chờ, tích sẵn; duyệt nốt thì kết quả nằm ở cuối', () => {
    hien(hai());
    bam('Duyệt 1 việc');
    expect(ten()).toEqual(['Học bài']);
    expect(screen.getByRole('status')).toHaveTextContent('Đã thêm “Học bài”Ngày mai, 15:00 – 15:30');
    expect(screen.getAllByRole('checkbox').map((x) => x.getAttribute('aria-checked'))).toEqual(['true', 'true']);
    fireEvent.click(o('Dọn phòng'));
    bam('Duyệt 1 việc');
    expect(ten()).toEqual(['Học bài', 'Đi chợ']);
    // mục không chọn không mất
    expect(o('Dọn phòng')).toBeInTheDocument();
    expect(screen.getByText('Dọn phòng đang chờ ở thẻ bên dưới.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Đã thêm “Đi chợ”');
  });

  it('bỏ qua tất cả rồi Xem lại thì đủ các mục trở lại', () => {
    hien(hai());
    bam('Bỏ qua tất cả');
    expect(ten()).toEqual([]);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByText('Đã bỏ qua 3 đề xuất.')).toBeInTheDocument();
    bam('Xem lại');
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
  });

  it('hỏi thêm câu khác thì thẻ chờ xuống cuối; duyệt ở đó, kết quả cũng ở đó', () => {
    const { container } = hien([the(1, [add('op1', 'Đi chợ', 480)]), cau(2, 'user', 'Mai mấy giờ rảnh?'), cau(3, 'assistant', 'Chiều bạn rảnh.')]);
    const thu = () => [...container.querySelectorAll('.tro-say,.tro-me,.tro-card')].map((x) => x.className.split(' ')[0]);
    expect(thu()).toEqual(['tro-say', 'tro-me', 'tro-say', 'tro-card']);
    bam('Duyệt');
    expect(ten()).toEqual(['Đi chợ']);
    expect(thu()).toEqual(['tro-say', 'tro-me', 'tro-say', 'tro-card']);
    expect(screen.getByRole('heading', { name: 'Đã thêm “Đi chợ”' })).toBeInTheDocument();
  });

  it('đang trả lời câu mới: thẻ đứng yên trên câu vừa hỏi, thẻ cũ không duyệt giữa chừng', () => {
    const { container } = hien([the(1, [add('op1', 'Đi chợ', 480)]), cau(2, 'user', 'a'), cau(3, 'assistant', 'b'), cau(4, 'user', 'c'), { ...cau(5, 'assistant', ''), streaming: true }], 'mobile', true);
    const card = container.querySelector('.tro-card')!;
    expect(card.compareDocumentPosition(screen.getByText('c')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Duyệt' })).toBeDisabled();
  });

  it('thẻ cũ quá 10 tin thì đứng nguyên chỗ, vẫn duyệt được tại đó', () => {
    const chat = Array.from({ length: 10 }, (_, i) => cau(10 + i, 'user', `câu ${i}`));
    hien([the(1, [add('op1', 'Đi chợ', 480)]), ...chat, the(30, [add('op1', 'Học bài', 900)])]);
    expect(screen.queryByText('Chưa duyệt từ trước')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Duyệt' })).toHaveLength(2);
    fireEvent.click(screen.getAllByRole('button', { name: 'Duyệt' })[0]!);
    expect(ten()).toEqual(['Đi chợ']);
  });

  it('nhiều việc từ trước thì thu gọn, mở ra xem hết', () => {
    hien([the(1, Array.from({ length: 7 }, (_, i) => add(`op${i}`, `Việc ${i}`, 420 + i * 60))), the(2, [add('op1', 'Học bài', 900)])]);
    expect(screen.getAllByRole('checkbox')).toHaveLength(5);
    bam('Xem 3 việc còn lại');
    expect(screen.getAllByRole('checkbox')).toHaveLength(8);
  });
});

describe('Việc cũ đụng giờ việc khác', () => {
  it('việc cũ trùng giờ việc mới đang chọn: hỏi giờ ngay trên thẻ, chọn giờ trống là duyệt được cả hai', () => {
    hien([the(1, [add('op1', 'Đi chợ', 900)]), the(2, [add('op1', 'Học bài', 900)])]);
    const nhom = within(screen.getByRole('group', { name: 'Chọn giờ cho Đi chợ' }));
    expect(nhom.getAllByRole('button')[1]).toHaveTextContent('15:00 – 15:30Trùng Học bài');
    expect(screen.getByRole('button', { name: 'Duyệt 1 việc' })).toBeEnabled();
    fireEvent.click(nhom.getAllByRole('button')[0]!);
    bam('Duyệt 2 việc');
    expect(gio('Học bài')).toBe(900);
    expect(gio('Đi chợ')).toBe(930);
  });

  it('vẫn chọn giờ đang trùng thì thêm đúng giờ đó', () => {
    hien([the(1, [add('op1', 'Đi chợ', 900)]), the(2, [add('op1', 'Học bài', 900)])]);
    bam(/^15:00 – 15:30Trùng Học bài/);
    bam('Duyệt 2 việc');
    expect([gio('Đi chợ'), gio('Học bài')]).toEqual([900, 900]);
  });

  it('hai thẻ cũ giành cùng một giờ: thẻ sau phải chọn giờ, không bị từ chối sau khi bấm duyệt', () => {
    hien([the(1, [add('op1', 'Đi chợ', 480)]), the(2, [add('op1', 'Dọn phòng', 480)]), cau(3, 'user', 'a'), cau(4, 'assistant', 'b')]);
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    bam('Duyệt 1 việc');
    expect(ten()).toEqual(['Đi chợ']);
    expect(screen.getByRole('group', { name: 'Chọn giờ cho Dọn phòng' })).toBeInTheDocument();
  });
});

describe('Hai ô giờ của việc trùng', () => {
  const hop = () => useStore.setState({ data: { ...emptyData(), tasks: [{ id: 'hop', title: 'Họp nhóm', labelId: 'viec', date: mai, start: 840, duration: 60, status: 'scheduled', createdAt: today() }] } });
  const trung = () => [the(1, [add('op1', 'Làm báo cáo', 840, { duration: 60, user_specified: true, conflicts: [{ title: 'Họp nhóm' }] }), add('op2', 'Đá bóng', 990)])];
  const nut = (re: RegExp) => screen.getByRole('button', { name: re });

  it('chạm chọn, chạm lại bỏ chọn, đổi qua đổi lại được', () => {
    hop();
    hien(trung());
    expect(screen.getByRole('heading', { name: 'Chọn giờ cho ngày mai' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Duyệt 1 việc' })).toBeInTheDocument();
    fireEvent.click(nut(/^15:00 – 16:00/));
    expect(nut(/^15:00 – 16:00/)).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(nut(/^14:00 – 15:00/));
    expect(nut(/^14:00 – 15:00/)).toHaveAttribute('aria-pressed', 'true');
    expect(nut(/^15:00 – 16:00/)).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(nut(/^14:00 – 15:00/));
    expect(screen.getByRole('button', { name: 'Duyệt 1 việc' })).toBeInTheDocument();
    fireEvent.click(nut(/^15:00 – 16:00/));
    bam('Duyệt 2 việc');
    expect(gio('Làm báo cáo')).toBe(900);
  });

  it('mở phần đổi giờ không vỡ trang khi scrollIntoView trả Promise như trình duyệt mới', () => {
    const cu = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = (() => Promise.resolve()) as unknown as typeof cu;
    try {
      hien([the(1, [add('op1', 'Đi chợ', 480)])]);
      bam(/^Đổi giờ Đi chợ/);
      fireEvent.change(screen.getByRole('textbox', { name: 'Bắt đầu' }), { target: { value: '9:00' } });
      bam('Xong');
      expect(screen.getByRole('button', { name: /^Đổi giờ Đi chợ, đang là 09:00 – 09:30/ })).toBeInTheDocument();
    } finally {
      Element.prototype.scrollIntoView = cu;
    }
  });

  it('Giờ khác: giờ trống thì chọn luôn, giờ vẫn trùng thì hỏi lại', () => {
    hop();
    hien(trung());
    const nhap = (gio: string) => {
      bam('Giờ khác cho Làm báo cáo');
      fireEvent.change(screen.getByRole('textbox', { name: 'Bắt đầu' }), { target: { value: gio } });
      bam('Xong');
    };
    nhap('14:30');
    expect(nut(/^14:30 – 15:30Trùng Họp nhóm/)).toHaveAttribute('aria-pressed', 'false');
    nhap('19:00');
    expect(nut(/^19:00 – 20:00Giờ bạn chọn/)).toHaveAttribute('aria-pressed', 'true');
    bam('Duyệt 2 việc');
    expect(gio('Làm báo cáo')).toBe(1140);
  });
});

describe('Báo lại cho Trợ lý', () => {
  it('ghi chú từng lượt nói đúng mục nào đã áp, mục nào còn chờ; mục gộp không bị kể hai lần', () => {
    hien(hai());
    fireEvent.click(o('Đi chợ'));
    bam('Duyệt 2 việc');
    const cu = outcomeNote(tin(1)!);
    expect(cu).toContain('[Kết quả: người dùng chưa duyệt các đề xuất của lượt này: 1.op2: Thêm Dọn phòng]');
    expect(cu).toContain('[Kết quả: đã áp 1/1. Thêm Đi chợ — đã áp]');
    expect(outcomeNote(tin(2)!)).toBe('\n\n[Kết quả: đã áp 1/1. Thêm Học bài — đã áp]');
    // máy chủ chỉ nhận mã mục của chính lượt đó
    expect(vi.mocked(resume).mock.calls.map(([id, d]) => [id, d])).toEqual([['t2', [{ op_id: 'op1', accept: true, applied: true }]]]);
    act(() => decideProposal(tin(1)!, new Set()));
  });

  it('thẻ cũ hết mục chờ thì báo kết quả của lượt đó', () => {
    hien(hai());
    bam('Chọn cả 2 việc');
    bam('Duyệt 3 việc');
    expect(vi.mocked(resume).mock.calls.map(([id]) => id)).toEqual(['t2', 't1']);
  });
});
