import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { AgentOp } from '../../lib/agentClient';
import * as notify from '../../lib/notify';
import { useAssistant, type Msg } from '../../store/assistant';
import { tinXong, useBaoTroLy, useNhanTroLy } from '../../store/baoTroLy';
import { useStore } from '../../store/store';
import { BaoTroLy, THE_MS } from './BaoTroLy';

const op = (id: string): AgentOp => ({ id, type: 'add_task', args: { title: `Việc ${id}`, date: '2026-12-29', start: 540, duration: 30 }, preview: '', risk: 'low' });
const the: Msg = { id: 2, role: 'assistant', text: 'Mình xếp xong.', steps: [], proposal: { threadId: 't', ops: [op('1'), op('2')], version: 'v', state: 'pending' } };
const hoi: Msg = { id: 1, role: 'user', text: 'xếp giúp mình', steps: [] };

const Noi = () => <i data-testid="noi">{useLocation().pathname}</i>;
const Nhan = () => <i data-testid="nhan">{useNhanTroLy().chu}</i>;
const mo = (path = '/lich') => render(<MemoryRouter initialEntries={[path]}><BaoTroLy /><Noi /><Nhan /></MemoryRouter>);
const chay = (msg?: Msg) => {
  act(() => useAssistant.setState({ busy: true, msgs: [hoi, { id: 2, role: 'assistant', text: '', steps: [{ tool: 'find_free_slots', done: false }], streaming: true }] }));
  expect(screen.getByTestId('nhan').textContent).toBe('Đang xếp');
  act(() => useAssistant.setState({ msgs: msg ? [hoi, msg] : [] }));
  act(() => useAssistant.setState({ busy: false }));
};

beforeEach(() => {
  localStorage.clear();
  useStore.getState().resetDemo();
  useAssistant.setState({ msgs: [], busy: false, panelOpen: false });
  useBaoTroLy.setState({ xong: null, hien: false });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Báo Trợ lý làm xong', () => {
  it('đang ở trang khác: hiện thẻ, bấm Xem thì tới Trợ lý và thẻ biến mất', () => {
    mo();
    chay(the);
    expect(screen.getByRole('status')).toHaveTextContent('Đã xếp xong 2 việcChưa lưu, chờ bạn duyệt');
    fireEvent.click(screen.getByRole('button', { name: 'Xem' }));
    expect(screen.getByTestId('noi').textContent).toBe('/tro-ly');
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByTestId('nhan').textContent).toBe('');
  });

  it('thẻ tự thu lại nhưng nút Trợ lý vẫn ghi Chờ duyệt', () => {
    vi.useFakeTimers();
    mo();
    chay(the);
    act(() => void vi.advanceTimersByTime(THE_MS + 10));
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByTestId('nhan').textContent).toBe('Chờ duyệt');
  });

  it('đang xem chat hoặc đã bấm Dừng thì không báo', () => {
    const { unmount } = mo('/tro-ly');
    chay(the);
    expect(screen.queryByRole('status')).toBeNull();
    unmount();
    mo();
    chay();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('đã rời app: gửi thông báo của máy, dẫn tới chỗ duyệt; tắt nhắc thì thôi', () => {
    const gui = vi.spyOn(notify, 'showLocalNotification').mockResolvedValue(true);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const bat = (enabled: boolean) => useStore.setState((s) => ({ data: { ...s.data, settings: { ...s.data.settings, notify: { ...(s.data.settings.notify as object), enabled } as never } } }));
    bat(true);
    mo('/tro-ly');
    chay(the);
    expect(gui).toHaveBeenCalledWith(expect.objectContaining({ title: 'Đã xếp xong 2 việc', url: '/tro-ly', nut: 'Xem và duyệt' }));
    bat(false);
    chay(the);
    expect(gui).toHaveBeenCalledTimes(1);
  });

  it('lỗi hay câu trả lời thường nói đúng điều đã xảy ra', () => {
    expect(tinXong({ ...the, proposal: undefined, error: 'x' })?.tieu).toBe('Trợ lý chưa làm xong');
    expect(tinXong({ ...the, proposal: undefined, text: '**Mai** bạn rảnh.' })).toEqual({ tieu: 'Trợ lý đã trả lời', phu: 'Mai bạn rảnh.', duyet: false });
  });
});
