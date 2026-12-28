import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CONSENT_KEY, sendToAgent } from '../../lib/agentActions';
import type { AgentOp } from '../../lib/agentClient';
import { flushChat, loadChat, useAssistant } from '../../store/assistant';
import { useStore } from '../../store/store';
import { AgentChat } from './AgentChat';
import { LAU_MS } from './BanNhap';

const op = (id: string, title: string, start: number): AgentOp => ({ id, type: 'add_task', args: { title, date: '2026-12-28', start, duration: 30 }, preview: `Thêm “${title}”`, risk: 'low' });

/** Máy chủ giả: gửi từng sự kiện khi test gọi. */
function mayChu() {
  let c!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (x) => void (c = x) });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    init?.signal?.addEventListener('abort', () => c.error(new DOMException('Aborted', 'AbortError')));
    return new Response(body, { status: 200 });
  });
  const gui = (event: string, data: unknown) => act(async () => {
    c.enqueue(new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
    await new Promise((r) => setTimeout(r, 30));
  });
  return { gui, dong: () => c.close() };
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(CONSENT_KEY, '1');
  useStore.getState().resetDemo();
  useAssistant.setState({ msgs: [], busy: false, panelOpen: false, draft: '' });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function hoi() {
  const mc = mayChu();
  render(<MemoryRouter><AgentChat variant="mobile" /></MemoryRouter>);
  await act(async () => {
    void sendToAgent('xếp giúp mình');
    await new Promise((r) => setTimeout(r, 30));
  });
  return mc;
}

describe('Bản nháp hiện dần trong lúc chờ Trợ lý', () => {
  it('hiện việc đã soạn, nói rõ chưa lưu, chưa duyệt được; xong thì thành thẻ duyệt', async () => {
    const mc = await hoi();
    await mc.gui('draft', { ops: [op('1', 'Gọi khách', 570)] });
    const nhap = screen.getByRole('region', { name: 'Bản nháp, chưa lưu vào lịch' });
    expect(nhap).toHaveTextContent('Chưa lưu vào lịch');
    expect(nhap).toHaveTextContent('Gọi khách');
    expect(screen.getByText('Đã soạn 1 việc')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /Duyệt/ })).toBeNull();

    await mc.gui('draft', { ops: [op('1', 'Gọi khách', 600), op('2', 'Họp nhóm', 660)] });
    expect(nhap).toHaveTextContent('Họp nhóm');
    expect(nhap.querySelectorAll('.tro-time.doi')).toHaveLength(1); // chỉ việc vừa đổi giờ

    await mc.gui('token', { text: 'Mình xếp hai việc.' });
    expect(screen.queryByText('Đã soạn 2 việc')).toBeNull(); // chữ trả lời thế chỗ dòng trạng thái

    await mc.gui('proposal', { thread_id: 't', ops: [op('1', 'Gọi khách', 600), op('2', 'Họp nhóm', 660)] });
    await mc.gui('final', { text: 'Mình xếp hai việc.', thread_id: 't', tokens: 1, ms: 1, pending: true });
    expect(screen.queryByRole('region', { name: /Bản nháp/ })).toBeNull();
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    expect(useAssistant.getState().msgs.at(-1)?.draft).toBeUndefined();
  });

  it('bấm Dừng: bỏ bản nháp, báo chưa lưu, trả câu về ô nhắn, lịch không đổi', async () => {
    const mc = await hoi();
    const truoc = useStore.getState().data.tasks;
    await mc.gui('draft', { ops: [op('1', 'Gọi khách', 570)] });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dừng' }));
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(screen.queryByRole('region', { name: /Bản nháp/ })).toBeNull();
    expect(useStore.getState().toast?.message).toBe('Đã dừng. Chưa lưu gì vào lịch.');
    expect(useAssistant.getState().draft).toBe('xếp giúp mình');
    expect(useStore.getState().data.tasks).toBe(truoc);
  });

  it('chạm Gửi hai lần liền: lần thừa rơi vào nút Dừng nhưng không hủy câu vừa gửi; đợi một chút thì Dừng vẫn chạy', async () => {
    mayChu();
    render(<MemoryRouter><AgentChat variant="mobile" /></MemoryRouter>);
    fireEvent.change(screen.getByRole('textbox', { name: 'Nhắn Trợ lý' }), { target: { value: 'Mai rảnh không?' } });
    const cho = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }));
    await cho(30);
    fireEvent.click(screen.getByRole('button', { name: 'Dừng' }));
    await cho(30);
    expect(useAssistant.getState().busy).toBe(true);
    expect(screen.getByText('Mai rảnh không?')).toBeInTheDocument();
    await cho(700);
    fireEvent.click(screen.getByRole('button', { name: 'Dừng' }));
    await cho(30);
    expect(useAssistant.getState().busy).toBe(false);
    expect(useAssistant.getState().draft).toBe('Mai rảnh không?');
  });

  it('lỗi giữa chừng hoặc lượt không còn đề xuất: bản nháp biến mất', async () => {
    const mc = await hoi();
    await mc.gui('draft', { ops: [op('1', 'Gọi khách', 570)] });
    await mc.gui('error', { message: 'Trợ lý gặp trục trặc.' });
    expect(screen.queryByRole('region', { name: /Bản nháp/ })).toBeNull();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('tải lại trang giữa chừng không mở lại bản nháp', () => {
    useAssistant.setState({ msgs: [{ id: 1, role: 'assistant', text: '', steps: [], streaming: true, draft: [op('1', 'Gọi khách', 570)] }] });
    flushChat();
    loadChat();
    expect(useAssistant.getState().msgs[0]?.draft).toBeUndefined();
    expect(useAssistant.getState().msgs[0]?.error).toBeTruthy();
  });

  it('chờ lâu mới báo câu nhiều việc có thể mất gần một phút', () => {
    vi.useFakeTimers();
    useAssistant.setState({ msgs: [{ id: 1, role: 'assistant', text: '', steps: [{ tool: 'get_calendar', done: true, ok: true }], streaming: true }], busy: true });
    render(<MemoryRouter><AgentChat variant="mobile" /></MemoryRouter>);
    expect(screen.getByText('Đã xem lịch, đang suy nghĩ…')).toBeInTheDocument();
    expect(screen.queryByText(/gần một phút/)).toBeNull();
    act(() => void vi.advanceTimersByTime(LAU_MS + 10));
    expect(screen.getByText(/gần một phút/)).toBeInTheDocument();
  });
});
