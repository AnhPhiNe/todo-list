import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { PlanSheet } from './PlanSheet';
import { addDays } from '../lib/time';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import type { Task } from '../store/types';

const TD = '2026-12-15';
const mk = (id: string, title: string, extra: Partial<Task> = {}): Task => ({ id, title, labelId: 'canhan', duration: 30, status: 'inbox', createdAt: TD, ...extra });
const load = (tasks: Task[]) => useStore.setState({ data: { ...emptyData(), tasks }, history: [], toast: null } as never);
const renderIt = (id = 'a') => {
  const onClose = vi.fn();
  render(<PlanSheet task={useStore.getState().data.tasks.find((t) => t.id === id)!} onClose={onClose} />);
  return { onClose, dlg: within(screen.getByRole('dialog', { name: 'Xếp lịch' })) };
};
const get = (id = 'a') => useStore.getState().data.tasks.find((t) => t.id === id)!;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TD}T18:00:00`));
});
afterEach(() => vi.useRealTimers());

describe('Xếp lịch', () => {
  it('mở ra đã điền giờ trống gần nhất; chạm một giờ trống khác thì đổi, nút chính xếp', () => {
    load([mk('a', 'Việc A')]);
    const { dlg } = renderIt();
    expect(dlg.getByRole('button', { name: 'Hôm nay' })).toHaveAttribute('aria-pressed', 'true');
    expect(dlg.getByLabelText('Giờ bắt đầu')).toHaveValue('18:15');
    const trong = within(dlg.getByRole('group', { name: 'Giờ trống' })).getAllByRole('button');
    expect(trong.length).toBeGreaterThan(1);
    fireEvent.click(trong[1]);
    fireEvent.click(dlg.getByRole('button', { name: `Xếp lúc ${trong[1].textContent}` }));
    expect(get()).toMatchObject({ status: 'scheduled', date: TD });
  });

  it('phím 2 xếp ngay giờ trống thứ hai; Chưa cần giờ chỉ đặt ngày', () => {
    load([mk('a', 'Việc A'), mk('b', 'Việc B')]);
    const { dlg } = renderIt();
    const hai = within(dlg.getByRole('group', { name: 'Giờ trống' })).getAllByRole('button')[1].textContent!;
    fireEvent.keyDown(document.body, { key: '2' });
    const [h, m] = hai.split(':').map(Number);
    expect(get().start).toBe(h * 60 + m);
    cleanup();
    const { dlg: d2 } = renderIt('b');
    fireEvent.click(d2.getByRole('button', { name: 'Ngày mai' }));
    fireEvent.click(d2.getByRole('button', { name: 'Chưa cần giờ' }));
    expect(get('b')).toMatchObject({ status: 'scheduled', date: addDays(TD, 1) });
    expect(get('b').start).toBeUndefined();
  });

  it('tự chọn giờ: Ngày mai + 09:30, sửa giờ kết thúc đổi thời lượng', () => {
    load([mk('a', 'Việc A')]);
    const { dlg, onClose } = renderIt();
    fireEvent.click(dlg.getByRole('button', { name: 'Ngày mai' }));
    expect(dlg.getByLabelText('Giờ bắt đầu')).toHaveValue('08:00');
    fireEvent.change(dlg.getByLabelText('Giờ bắt đầu'), { target: { value: '9h30' } });
    expect(dlg.getByLabelText('Giờ kết thúc')).toHaveValue('10:00');
    fireEvent.change(dlg.getByLabelText('Giờ kết thúc'), { target: { value: '11:00' } });
    fireEvent.click(dlg.getByRole('button', { name: /^Xếp lúc/ }));
    expect(get()).toMatchObject({ status: 'scheduled', date: addDays(TD, 1), start: 570, duration: 90 });
    expect(onClose).toHaveBeenCalled();
  });

  it('Chọn ngày xa bằng lịch tháng; giờ sai thì nút khóa', () => {
    load([mk('a', 'Việc A')]);
    const { dlg } = renderIt();
    fireEvent.click(dlg.getByRole('button', { name: 'Chọn ngày' }));
    fireEvent.click(dlg.getByText('24', { selector: '.tf-thang button' }));
    const go = dlg.getByRole('button', { name: /^Xếp lúc/ });
    fireEvent.change(dlg.getByLabelText('Giờ bắt đầu'), { target: { value: '29:00' } });
    expect(go).toBeDisabled();
    fireEvent.change(dlg.getByLabelText('Giờ bắt đầu'), { target: { value: '8:00' } });
    expect(go).toBeEnabled();
    fireEvent.click(go);
    expect(get()).toMatchObject({ date: '2026-12-24', start: 480 });
  });

  it('cảnh báo đè lên việc khác nhưng vẫn xếp được', () => {
    load([mk('a', 'Việc A'), mk('b', 'Họp nhóm', { status: 'scheduled', date: addDays(TD, 1), start: 540, duration: 60 })]);
    const { dlg } = renderIt();
    fireEvent.click(dlg.getByRole('button', { name: 'Ngày mai' }));
    expect(dlg.queryByText(/Đè lên/)).toBeNull();
    fireEvent.change(dlg.getByLabelText('Giờ bắt đầu'), { target: { value: '09:15' } });
    expect(dlg.getByText(/Đè lên “Họp nhóm”/)).toBeInTheDocument();
    fireEvent.click(dlg.getByRole('button', { name: /^Xếp lúc/ }));
    expect(get()).toMatchObject({ date: addDays(TD, 1), start: 555 });
  });
});
