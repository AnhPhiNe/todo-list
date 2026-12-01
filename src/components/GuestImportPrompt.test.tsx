import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describeGuest, guestSummary } from '../lib/guestImport';
import { useAuth } from '../store/auth';
import { emptyData, seedData } from '../store/seed';
import { useStore } from '../store/store';
import type { AppData, Task } from '../store/types';
import { GuestImportPrompt } from './GuestImportPrompt';

const sync = vi.hoisted(() => ({ imported: 0, ok: true }));

// canImportGuestData thật cần phiên đồng bộ đang chạy; ở đây thay bằng đúng điều kiện nhìn thấy được
vi.mock('../lib/cloudSync', () => {
  const hasContent = (d: { tasks: unknown[]; habits: unknown[] }) => d.tasks.length > 0 || d.habits.length > 0;
  return {
    hasContent,
    canImportGuestData: (d: { tasks: unknown[]; habits: unknown[] }) => useAuthRef().syncState === 'synced' && !hasContent(d),
    importGuestData: () => {
      sync.imported++;
      return sync.ok;
    },
  };
});
const useAuthRef = () => useAuth.getState();

const TODAY = '2026-12-01';
const myTask: Task = { id: 'tmabc123xyz', title: 'Việc riêng của khách', labelId: 'viec', duration: 30, status: 'inbox', createdAt: TODAY };
const withMine = (): AppData => ({ ...emptyData(), tasks: [myTask] });

function saveGuest(data: AppData) {
  localStorage.setItem('nhip-v2', JSON.stringify({ state: { data }, version: 1 }));
}
function signIn(syncState: 'syncing' | 'synced' = 'synced') {
  useAuth.setState({ user: { id: 'u1' } as never, syncState });
}

beforeEach(() => {
  localStorage.clear();
  sync.imported = 0;
  sync.ok = true;
  useAuth.setState({ user: null, syncState: 'idle' });
  useStore.setState({ data: emptyData(), toast: null });
});

describe('guestSummary', () => {
  it('không mời khi dữ liệu khách trống hoặc chỉ là dữ liệu mẫu, kể cả mẫu dựng ngày khác', () => {
    expect(guestSummary(emptyData(), TODAY)).toBeNull();
    for (const built of ['2026-11-20', '2026-11-29', TODAY]) expect(guestSummary(seedData(built), TODAY)).toBeNull();
  });

  it('đếm dữ liệu khách tự tạo, không lấy tên hay nội dung', () => {
    expect(guestSummary(withMine(), TODAY)).toEqual({ tasks: 1, habits: 0, goals: 0, journal: 0, includesSample: false });
  });

  it('thêm việc vào bản xem thử thì mời, và báo là có kèm dữ liệu mẫu', () => {
    const sample = seedData(TODAY);
    const mixed = { ...sample, tasks: [myTask, ...sample.tasks] };
    expect(guestSummary(mixed, TODAY)).toMatchObject({ tasks: sample.tasks.length + 1, includesSample: true });
  });

  it('chỉ viết Nhật ký hoặc chỉ tập trung cũng tính là dữ liệu của mình', () => {
    expect(guestSummary({ ...emptyData(), journal: [{ date: TODAY, mood: 3, answers: ['của tôi', '', ''] }] }, TODAY)?.journal).toBe(1);
    const focus = [{ id: 'fmabc999', date: TODAY, start: 600, minutes: 25, title: '', labelId: 'viec' }];
    expect(guestSummary({ ...emptyData(), focus }, TODAY)).not.toBeNull();
  });

  it('mô tả bằng số đếm', () => {
    expect(describeGuest({ tasks: 3, habits: 1, goals: 0, journal: 2, includesSample: false })).toBe('3 việc, 1 thói quen, 2 trang Nhật ký');
    expect(describeGuest({ tasks: 0, habits: 0, goals: 0, journal: 0, includesSample: false })).toBe('một số dữ liệu khác');
  });
});

describe('GuestImportPrompt', () => {
  it('chờ đồng bộ xong mới mời, và không hiện tên việc của khách', () => {
    saveGuest(withMine());
    signIn('syncing');
    render(<GuestImportPrompt />);
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => useAuth.setState({ syncState: 'synced' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('1 việc');
    expect(screen.getByRole('dialog')).not.toHaveTextContent('Việc riêng của khách');
    expect(sync.imported).toBe(0);
  });

  it('không mời người chưa đăng nhập, dữ liệu mẫu, hay tài khoản đã có dữ liệu', () => {
    saveGuest(withMine());
    const { unmount } = render(<GuestImportPrompt />);
    expect(screen.queryByRole('dialog')).toBeNull();
    unmount();

    useStore.setState({ data: withMine() });
    signIn();
    const second = render(<GuestImportPrompt />);
    expect(screen.queryByRole('dialog')).toBeNull();
    second.unmount();

    saveGuest(seedData(TODAY));
    useStore.setState({ data: emptyData() });
    render(<GuestImportPrompt />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('chỉ nhập khi người dùng bấm', async () => {
    saveGuest(withMine());
    signIn();
    render(<GuestImportPrompt />);
    await userEvent.click(screen.getByRole('button', { name: 'Nhập vào tài khoản' }));
    expect(sync.imported).toBe(1);
  });

  it('đồng bộ chạy lại ở nền thì giữ hộp thoại nhưng khóa nút nhập', () => {
    saveGuest(withMine());
    signIn();
    render(<GuestImportPrompt />);
    act(() => useAuth.setState({ syncState: 'syncing' }));
    expect(screen.getByRole('button', { name: 'Nhập vào tài khoản' })).toBeDisabled();
  });

  it('dữ liệu từ thiết bị khác về làm tài khoản hết trống thì hộp thoại tự đóng', () => {
    saveGuest(withMine());
    signIn();
    render(<GuestImportPrompt />);
    act(() => useStore.setState({ data: withMine() }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('không bật lại giữa phiên khi tài khoản trống trở lại (Hoàn tác sau khi nhập)', () => {
    saveGuest(withMine());
    signIn();
    render(<GuestImportPrompt />);
    act(() => useStore.setState({ data: withMine() }));
    act(() => useStore.setState({ data: emptyData() }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('người đã có dữ liệu xóa hết giữa phiên thì không bị mời', () => {
    saveGuest(withMine());
    useStore.setState({ data: withMine() });
    signIn();
    render(<GuestImportPrompt />);
    act(() => useStore.setState({ data: emptyData() }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('trình duyệt không lưu được thì Để sau vẫn đóng, không bật lại ngay', async () => {
    saveGuest(withMine());
    signIn();
    render(<GuestImportPrompt />);
    const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    await userEvent.click(screen.getByRole('button', { name: 'Để sau' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    blocked.mockRestore();
  });

  it('chọn Để sau (hoặc Esc) thì đóng, nhớ theo tài khoản và chỉ chỗ nhập lại', async () => {
    saveGuest(withMine());
    signIn();
    const first = render(<GuestImportPrompt />);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(useStore.getState().toast?.message).toContain('Cài đặt');
    expect(localStorage.getItem('nhip-guest-import-later:account:u1')).toBe('1');
    expect(sync.imported).toBe(0);
    first.unmount();

    render(<GuestImportPrompt />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
