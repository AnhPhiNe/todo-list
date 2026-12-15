import { fireEvent, render, screen, within } from '@testing-library/react';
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
  it('chỉ gợi ý tối đa 3 khung, một tap xếp ngay', () => {
    load([mk('a', 'Việc A')]);
    const { dlg } = renderIt();
    const sug = dlg.getAllByRole('button', { name: /^(Tối nay|Hôm nay|Mai|T\d|CN)\b.*\d\d:\d\d–\d\d:\d\d$/ });
    expect(sug).toHaveLength(3);
    expect(sug[0]).toHaveAccessibleName('Tối nay 18:15–18:45');
    expect(sug[1]).toHaveAccessibleName('Mai 08:00–08:30');
    fireEvent.click(sug[1]);
    expect(get()).toMatchObject({ status: 'scheduled', date: addDays(TD, 1), start: 480 });
  });

  it('tự chọn giờ: Ngày mai + 09:30, sửa giờ kết thúc đổi thời lượng', () => {
    load([mk('a', 'Việc A')]);
    const { dlg, onClose } = renderIt();
    fireEvent.click(dlg.getByRole('button', { name: 'Ngày mai' }));
    expect(dlg.getByLabelText('Giờ bắt đầu')).toHaveValue('08:00');
    fireEvent.change(dlg.getByLabelText('Giờ bắt đầu'), { target: { value: '9h30' } });
    expect(dlg.getByLabelText('Giờ kết thúc')).toHaveValue('10:00');
    fireEvent.change(dlg.getByLabelText('Giờ kết thúc'), { target: { value: '11:00' } });
    fireEvent.click(dlg.getByRole('button', { name: 'Xếp vào giờ này' }));
    expect(get()).toMatchObject({ status: 'scheduled', date: addDays(TD, 1), start: 570, duration: 90 });
    expect(onClose).toHaveBeenCalled();
  });

  it('Chọn ngày: nhập dd/mm/yyyy; sai ngày thì nút khóa', () => {
    load([mk('a', 'Việc A')]);
    const { dlg } = renderIt();
    fireEvent.click(dlg.getByRole('button', { name: 'Chọn ngày' }));
    const go = dlg.getByRole('button', { name: 'Xếp vào giờ này' });
    fireEvent.change(dlg.getByLabelText(/^Ngày làm \(/), { target: { value: '31/02/2026' } });
    expect(go).toBeDisabled();
    fireEvent.change(dlg.getByLabelText(/^Ngày làm \(/), { target: { value: '20/12/2026' } });
    expect(go).toBeEnabled();
    fireEvent.click(go);
    expect(get()).toMatchObject({ date: '2026-12-20', start: 480 });
  });

  it('cảnh báo đè lên việc khác nhưng vẫn xếp được', () => {
    load([mk('a', 'Việc A'), mk('b', 'Họp nhóm', { status: 'scheduled', date: addDays(TD, 1), start: 540, duration: 60 })]);
    const { dlg } = renderIt();
    fireEvent.click(dlg.getByRole('button', { name: 'Ngày mai' }));
    expect(dlg.queryByText(/Đè lên/)).toBeNull();
    fireEvent.change(dlg.getByLabelText('Giờ bắt đầu'), { target: { value: '09:15' } });
    expect(dlg.getByText(/Đè lên “Họp nhóm”/)).toBeInTheDocument();
    fireEvent.click(dlg.getByRole('button', { name: 'Xếp vào giờ này' }));
    expect(get()).toMatchObject({ date: addDays(TD, 1), start: 555 });
  });
});
