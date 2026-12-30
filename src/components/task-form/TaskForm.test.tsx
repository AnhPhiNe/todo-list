import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useKin } from '../../lib/nhacKin';
import { occurrence } from '../../store/repeat';
import { emptyData } from '../../store/seed';
import { useStore } from '../../store/store';
import type { AppData, Task, TaskSeries } from '../../store/types';
import { InboxPage } from '../../pages/InboxPage';
import { LichPage } from '../../pages/LichPage';
import { TaskForm, clearTaskFormDraft } from './TaskForm';

// Giờ ghim: Chủ nhật 13/12/2026 10:45. Chỉ giả Date để userEvent và timer thật vẫn chạy.
const TODAY = '2026-12-13';

class RO {
  observe() {}
  disconnect() {}
  unobserve() {}
}

const base = (over: Partial<Task> = {}): Task => ({
  id: 't1',
  title: 'Soạn slide',
  labelId: 'hoc',
  duration: 45,
  status: 'scheduled',
  date: '2026-12-02',
  start: 600,
  createdAt: '2026-11-30',
  ...over,
});

const load = (tasks: Task[], extra: Partial<AppData> = {}) =>
  useStore.setState({ data: { ...emptyData(), tasks, ...extra }, history: [], toast: null });
const taskOf = (id = 't1') => useStore.getState().data.tasks.find((t) => t.id === id)!;
/** Nhóm lựa chọn; nếu nằm trong một dòng "Thêm chi tiết" đang gập thì mở dòng đó trước. */
const ROW_OF: Record<string, string> = { 'Hạn chót': 'Hạn chót', Gấp: 'Gấp', 'Để sau': 'Để sau', Nhắc: 'Nhắc', 'Lặp lại': 'Lặp lại' };
const openRow = (label: string) => {
  const row = screen.queryByRole('button', { name: new RegExp(`^${label} · `) });
  if (row?.getAttribute('aria-expanded') === 'false') fireEvent.click(row);
};
const group = (name: string) => {
  if (ROW_OF[name]) openRow(ROW_OF[name]);
  return within(screen.getByRole('group', { name }));
};
const moNhac = () => {
  const them = screen.queryByRole('button', { name: /^Thêm chi tiết/ });
  if (them?.getAttribute('aria-expanded') === 'false') fireEvent.click(them);
  openRow('Nhắc');
};
const save = () => screen.getByRole('button', { name: 'Lưu thay đổi' });
const addBtn = () => screen.getByRole('button', { name: /^Thêm (vào|việc)/ });
const datGio = (v: string) => fireEvent.change(screen.getByLabelText('Giờ bắt đầu'), { target: { value: v } });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal('ResizeObserver', RO);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T10:45:00`));
  load([]);
  clearTaskFormDraft();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('TaskForm: sửa việc', () => {
  it('mở thành hộp thoại có tên Sửa việc, tiêu đề đầy đủ và lưu được', async () => {
    load([base()]);
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<TaskForm taskId="t1" onClose={onClose} />);
    expect(screen.getByRole('dialog', { name: 'Sửa việc' })).toBeInTheDocument();
    const title = screen.getByLabelText('Tên việc');
    expect(title).toHaveFocus();
    await user.type(title, ' nữa');
    await user.click(save());
    expect(taskOf().title).toBe('Soạn slide nữa');
    expect(onClose).toHaveBeenCalled();
  });

  it('lưu tên đã sửa cùng với giờ mới nhận được trong lúc form đang mở', () => {
    load([base()]);
    render(<TaskForm taskId="t1" onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Tên việc'), { target: { value: 'Chuẩn bị slide' } });
    act(() => useStore.getState().updateTask('t1', { start: 660 }));
    expect(screen.getByLabelText('Giờ bắt đầu')).toHaveValue('11:00');
    fireEvent.click(save());
    expect(taskOf()).toMatchObject({ title: 'Chuẩn bị slide', start: 660 });
  });

  it('báo khi cả hai nơi sửa cùng trường, chặn lưu, và chỉ bỏ phần trùng nếu chọn bản mới', () => {
    load([base()]);
    render(<TaskForm taskId="t1" onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Tên việc'), { target: { value: 'Tên tại đây' } });
    fireEvent.change(screen.getByLabelText('Giờ bắt đầu'), { target: { value: '12:00' } });
    act(() => useStore.getState().updateTask('t1', { start: 660 }));
    expect(screen.getByText(/vừa được cập nhật ở nơi khác/)).toBeInTheDocument();
    fireEvent.click(save());
    expect(taskOf()).toMatchObject({ title: 'Soạn slide', start: 660 });
    fireEvent.click(screen.getByRole('button', { name: 'Dùng bản mới' }));
    fireEvent.click(save());
    expect(taskOf()).toMatchObject({ title: 'Tên tại đây', start: 660 });
  });

  it('"Giữ phần đang sửa" ghi đè giá trị mới ở nơi kia', () => {
    load([base()]);
    render(<TaskForm taskId="t1" onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Giờ bắt đầu'), { target: { value: '12:00' } });
    act(() => useStore.getState().updateTask('t1', { start: 660 }));
    fireEvent.click(screen.getByRole('button', { name: 'Giữ phần đang sửa' }));
    fireEvent.click(save());
    expect(taskOf().start).toBe(720);
  });

  it('lưu mọi thay đổi trong một lần hoàn tác', async () => {
    load([base({ due: '2026-12-10' })]);
    const before = taskOf();
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<TaskForm taskId="t1" onClose={onClose} />);

    const title = screen.getByLabelText('Tên việc');
    await user.clear(title);
    await user.type(title, 'Soạn slide mới');
    fireEvent.change(screen.getByLabelText('Ngày làm (ngày/tháng/năm)'), { target: { value: '04/12/2026' } });
    fireEvent.change(screen.getByLabelText('Giờ bắt đầu'), { target: { value: '14:00' } });
    fireEvent.change(screen.getByLabelText('Thời lượng (phút)'), { target: { value: '90' } });
    // việc đã có hạn chót nên phần chi tiết tự mở
    await user.click(group('Gấp').getByRole('button', { name: 'Gấp' }));
    await user.click(save());

    expect(onClose).toHaveBeenCalled();
    expect(useStore.getState().history).toHaveLength(1);
    expect(taskOf()).toMatchObject({ title: 'Soạn slide mới', date: '2026-12-04', start: 840, duration: 90, urgent: true, status: 'scheduled' });
    expect(useStore.getState().toast?.message).toBe('Đã lưu “Soạn slide mới”');

    act(() => {
      useStore.getState().undo();
    });
    expect(taskOf()).toEqual(before);
  });

  it('chưa đổi gì thì Lưu thay đổi chỉ đóng form, không ghi gì', async () => {
    load([base()]);
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<TaskForm taskId="t1" onClose={onClose} />);
    await user.click(save());
    expect(onClose).toHaveBeenCalled();
    expect(useStore.getState().history).toHaveLength(0);
  });

  it('việc đã lên lịch không có Để sau; Gấp, Nhắc, Hạn chót nằm trong Thêm chi tiết', async () => {
    load([base()]);
    const user = userEvent.setup();
    render(<TaskForm taskId="t1" onClose={() => undefined} />);
    const more = screen.getByRole('button', { name: /Thêm chi tiết/ });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await user.click(more);
    expect(group('Gấp').getByRole('button', { name: 'Gấp' })).toBeInTheDocument();
    expect(group('Hạn chót').getAllByRole('button').length).toBeGreaterThan(0);
    expect(group('Nhắc').getAllByRole('button').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /^Để sau · / })).toBeNull();
  });

  it('Gấp và Để sau loại trừ nhau khi sửa việc chưa lên lịch', async () => {
    load([base({ status: 'inbox', date: undefined, start: undefined, urgent: true })]);
    const user = userEvent.setup();
    render(<TaskForm taskId="t1" onClose={() => undefined} />);
    // việc đang Gấp nên chi tiết tự mở
    const urgentBtn = () => group('Gấp').getByRole('button', { name: 'Gấp' });
    const laterBtn = () => group('Để sau').getByRole('button', { name: 'Để sau' });
    expect(urgentBtn()).toHaveAttribute('aria-pressed', 'true');
    expect(laterBtn()).toHaveAttribute('aria-pressed', 'false');

    await user.click(laterBtn());
    expect(laterBtn()).toHaveAttribute('aria-pressed', 'true');
    expect(urgentBtn()).toHaveAttribute('aria-pressed', 'false');

    await user.click(urgentBtn());
    expect(urgentBtn()).toHaveAttribute('aria-pressed', 'true');
    expect(laterBtn()).toHaveAttribute('aria-pressed', 'false');

    await user.click(laterBtn());
    await user.click(save());
    const saved = taskOf();
    expect(saved.status).toBe('later');
    expect(saved.urgent).toBeUndefined();
  });

  it('Bỏ ngày đưa việc về Hộp việc (bỏ ngày và giờ), ẩn giờ', async () => {
    load([base()]);
    const user = userEvent.setup();
    render(<TaskForm taskId="t1" onClose={() => undefined} />);
    await user.click(group('Khi nào').getByRole('button', { name: 'Bỏ ngày' }));
    expect(screen.queryByLabelText('Giờ bắt đầu')).toBeNull();
    await user.click(save());
    const t = taskOf();
    expect(t.status).toBe('inbox');
    expect(t.date).toBeUndefined();
    expect(t.start).toBeUndefined();
  });

  it('Hạn chót: bấm lại mục đang chọn là bỏ hạn; giờ hạn làm tròn 5 phút khi rời ô', async () => {
    load([base({ due: '2026-12-10', dueTime: 900 })]);
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<TaskForm taskId="t1" onClose={onClose} />);

    openRow('Hạn chót');
    const dueTime = screen.getByLabelText('Giờ hạn') as HTMLInputElement;
    expect(dueTime.value).toBe('15:00');
    fireEvent.change(dueTime, { target: { value: '17:42' } });
    fireEvent.blur(dueTime);
    expect(dueTime.value).toBe('17:40');

    await user.click(group('Hạn chót').getByRole('button', { name: 'Chọn ngày' }));
    expect(screen.queryByLabelText('Giờ hạn')).toBeNull();
    expect(group('Hạn chót').getByRole('button', { name: 'Chọn ngày' })).toHaveAttribute('aria-pressed', 'false');

    await user.click(save());
    expect(onClose).toHaveBeenCalled();
    expect(taskOf().due).toBeUndefined();
    expect(taskOf().dueTime).toBeUndefined();
  });

  it('Hạn chót nhanh: Hôm nay và Cuối tuần điền ngày, kèm dòng → thứ ngày', async () => {
    load([base()]);
    const user = userEvent.setup();
    render(<TaskForm taskId="t1" onClose={() => undefined} />);
    await user.click(screen.getByRole('button', { name: /Thêm chi tiết/ }));
    await user.click(group('Hạn chót').getByRole('button', { name: 'Cuối tuần' }));
    expect(screen.getByText('→ T7 19/12')).toBeInTheDocument();
    await user.click(save());
    expect(taskOf().due).toBe('2026-12-19');
  });

  it('Enter ở ô tên lưu form, nhưng Enter khi bộ gõ đang tổ hợp thì không lưu', async () => {
    load([base()]);
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<TaskForm taskId="t1" onClose={onClose} />);

    const title = screen.getByLabelText('Tên việc');
    await user.type(title, ' 2');
    const composing = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true });
    fireEvent(title, composing);
    expect(onClose).not.toHaveBeenCalled();
    expect(taskOf().title).toBe('Soạn slide');

    await user.type(title, '{Enter}');
    expect(onClose).toHaveBeenCalled();
    expect(taskOf().title).toBe('Soạn slide 2');
  });

  it('Enter ở ô số phút (Khác) cũng lưu, giờ kết thúc tự tính theo thời lượng', async () => {
    load([base()]);
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<TaskForm taskId="t1" onClose={onClose} />);
    expect(screen.getByLabelText('Giờ kết thúc')).toHaveValue('10:45');
    const dur = screen.getByLabelText('Thời lượng (phút)');
    await user.clear(dur);
    await user.type(dur, '60');
    await user.keyboard('{Enter}');
    await user.type(dur, '{Enter}');
    expect(onClose).toHaveBeenCalled();
    expect(taskOf()).toMatchObject({ duration: 60 });
  });

  it('Ctrl+Enter trong ô Ghi chú lưu form', async () => {
    load([base({ note: 'Cũ' })]);
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<TaskForm taskId="t1" onClose={onClose} />);
    openRow('Ghi chú');
    const note = screen.getByLabelText('Ghi chú');
    await user.type(note, ' thêm');
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(onClose).toHaveBeenCalled();
    expect(taskOf().note).toBe('Cũ thêm');
  });

  it('đổi taskId khi đang mở không rò bản nháp việc cũ', async () => {
    load([base({ id: 't1', title: 'Việc A' }), base({ id: 't2', title: 'Việc B', duration: 90 })]);
    const user = userEvent.setup();
    const { rerender } = render(<TaskForm taskId="t1" onClose={() => undefined} />);

    const title1 = screen.getByLabelText('Tên việc');
    await user.type(title1, ' đang sửa dở');
    expect((title1 as HTMLInputElement).value).toBe('Việc A đang sửa dở');

    rerender(<TaskForm taskId="t2" onClose={() => undefined} />);
    expect((screen.getByLabelText('Tên việc') as HTMLInputElement).value).toBe('Việc B');
    expect((screen.getByLabelText('Thời lượng (phút)') as HTMLInputElement).value).toBe('90');
    expect(screen.getByLabelText('Giờ kết thúc')).toHaveValue('11:30');
  });

  it('lỗi hợp lệ chặn lưu và không ghi gì', async () => {
    load([base()]);
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<TaskForm taskId="t1" onClose={onClose} />);
    await user.clear(screen.getByLabelText('Tên việc'));
    expect(screen.getByRole('alert')).toHaveTextContent('Hãy đặt tên');
    fireEvent.change(screen.getByLabelText('Thời lượng (phút)'), { target: { value: '3' } });
    expect(screen.getAllByRole('alert').length).toBeGreaterThanOrEqual(2);
    await user.click(screen.getByRole('button', { name: 'Đặt tên trước' }));
    await waitFor(() => expect(screen.getByLabelText('Tên việc')).toHaveFocus());
    expect(onClose).not.toHaveBeenCalled();
    expect(useStore.getState().history).toHaveLength(0);
  });

  it('trùng giờ chỉ cảnh báo (gồm cả buổi lặp chưa mở từ taskSeries), vẫn lưu được', async () => {
    const series: TaskSeries = { id: 'rp-eng', title: 'Luyện nghe', labelId: 'hoc', duration: 60, start: 900, firstDate: '2026-12-01', cadence: 'daily', skipped: [] };
    load([base(), base({ id: 't2', title: 'Họp nhóm', start: 840, duration: 60 })], { taskSeries: [series] });
    const user = userEvent.setup();
    render(<TaskForm taskId="t1" onClose={() => undefined} />);
    fireEvent.change(screen.getByLabelText('Giờ bắt đầu'), { target: { value: '14:15' } });
    expect(screen.getByText(/Trùng Họp nhóm/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Ngày làm (ngày/tháng/năm)'), { target: { value: '15/12/2026' } });
    fireEvent.change(screen.getByLabelText('Giờ bắt đầu'), { target: { value: '15:15' } });
    expect(screen.getByText(/Trùng Luyện nghe/)).toBeInTheDocument();

    await user.click(save());
    expect(taskOf()).toMatchObject({ date: '2026-12-15', start: 915 });
  });

  it('Esc đóng form mà không lưu', async () => {
    load([base()]);
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<TaskForm taskId="t1" onClose={onClose} />);
    await user.type(screen.getByLabelText('Tên việc'), 'x');
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
    expect(taskOf().title).toBe('Soạn slide');
  });

  it('Hủy đóng form mà không lưu', async () => {
    load([base()]);
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<TaskForm taskId="t1" onClose={onClose} />);
    await user.type(screen.getByLabelText('Tên việc'), 'x');
    await user.click(screen.getByRole('button', { name: 'Hủy' }));
    expect(onClose).toHaveBeenCalled();
    expect(taskOf().title).toBe('Soạn slide');
  });

  it('"Lên lịch": đặt sẵn ngày, cần có giờ mới lưu, nút là Lưu vào Lịch, không có Chưa xếp giờ và Xóa', async () => {
    load([base({ status: 'inbox', date: undefined, start: undefined })]);
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<TaskForm taskId="t1" schedule={{ date: '2026-12-14' }} onClose={onClose} />);
    expect(screen.getByRole('dialog', { name: 'Lên lịch' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chưa xếp giờ' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Xóa' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Lưu vào Lịch' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('giờ');
    await user.type(screen.getByLabelText('Giờ bắt đầu'), '09:30');
    await user.click(screen.getByRole('button', { name: 'Lưu vào Lịch' }));
    expect(taskOf()).toMatchObject({ status: 'scheduled', date: '2026-12-14', start: 570 });
    expect(onClose).toHaveBeenCalled();
  });

  it('chi tiết tự mở khi việc đã có bước nhỏ; gập lại thì hiện dòng tóm tắt', async () => {
    load([
      base({
        due: '2026-12-20',
        urgent: true,
        subtasks: [
          { id: 's1', title: 'Một', done: true },
          { id: 's2', title: 'Hai', done: false },
          { id: 's3', title: 'Ba', done: false },
        ],
      }),
    ]);
    const user = userEvent.setup();
    render(<TaskForm taskId="t1" onClose={() => undefined} />);
    const more = screen.getByRole('button', { name: /Thêm chi tiết/ });
    expect(more).toHaveAttribute('aria-expanded', 'true');
    openRow('Các bước nhỏ');
    expect(screen.getByLabelText('Bước 2')).toHaveValue('Hai');
    await user.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(more).toHaveTextContent('Hạn CN 20/12 · Gấp · 3 bước');
  });

  it('chi tiết gập sẵn khi việc chưa có phần phụ, tóm tắt gợi ý các mục', () => {
    load([base()]);
    render(<TaskForm taskId="t1" onClose={() => undefined} />);
    const more = screen.getByRole('button', { name: /Thêm chi tiết/ });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(more).toHaveTextContent('Hạn, nhắc, lặp lại, ghi chú');
  });

  it('bước nhỏ: thêm, tích xong, xóa và lưu cùng một lần', async () => {
    load([base({ subtasks: [{ id: 's1', title: 'Chuẩn bị', done: false }] })]);
    const user = userEvent.setup();
    render(<TaskForm taskId="t1" onClose={() => undefined} />);
    openRow('Các bước nhỏ');
    await user.click(screen.getByRole('button', { name: '+ Thêm bước' }));
    const second = await screen.findByLabelText('Bước 2');
    await user.type(second, 'In tài liệu');
    await user.click(screen.getByRole('checkbox', { name: 'Đánh dấu xong bước Chuẩn bị' }));
    await user.click(save());
    expect(taskOf().subtasks).toMatchObject([
      { id: 's1', title: 'Chuẩn bị', done: true },
      { title: 'In tài liệu', done: false },
    ]);
  });

  it('đường dẫn: gắn link hợp lệ, báo lỗi link sai, tối đa 5', async () => {
    load([base()]);
    const user = userEvent.setup();
    render(<TaskForm taskId="t1" onClose={() => undefined} />);
    await user.click(screen.getByRole('button', { name: /Thêm chi tiết/ }));
    openRow('Đường dẫn');
    const input = screen.getByLabelText('Đường dẫn đính kèm');
    await user.type(input, 'khong-phai-link{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('chưa hợp lệ');
    await user.clear(input);
    await user.type(input, 'meet.google.com/abc-defg-hij{Enter}');
    expect(screen.getByRole('link', { name: /Google Meet/ })).toBeInTheDocument();
    await user.click(save());
    expect(taskOf().links).toHaveLength(1);
  });

  it('nhắc: chọn mức riêng và gợi ý bật Thông báo khi chưa bật', async () => {
    load([base()]);
    const user = userEvent.setup();
    render(<TaskForm taskId="t1" onClose={() => undefined} />);
    await user.click(screen.getByRole('button', { name: /Thêm chi tiết/ }));
    moNhac();
    expect(screen.getByText(/Bật Thông báo trong Cài đặt/)).toBeInTheDocument();
    await user.click(group('Nhắc').getByRole('button', { name: '30 phút' }));
    await user.click(save());
    expect(taskOf().remindBefore).toBe(30);
  });

  it('bật lặp lại cho việc thường: Ngày cố định, chọn thứ, Buổi sắp tới, và lưu thành chuỗi', async () => {
    load([base({ date: '2026-12-14', start: 1200 })]);
    const user = userEvent.setup();
    render(<TaskForm taskId="t1" onClose={() => undefined} />);
    await user.click(screen.getByRole('button', { name: /Thêm chi tiết/ }));
    await user.click(group('Lặp lại').getByRole('button', { name: 'Ngày cố định' }));
    expect(screen.getByText(/Buổi sắp tới · T2 14\/12/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Thứ tư', pressed: false }));
    expect(screen.getByText(/Buổi sắp tới · T2 14\/12 · T4 16\/12/)).toBeInTheDocument();
    await user.click(save());
    const series = useStore.getState().data.taskSeries!;
    expect(series).toHaveLength(1);
    expect(series[0]).toMatchObject({ cadence: 'weekly', weekdays: [0, 2] });
    expect(useStore.getState().history).toHaveLength(1);
  });
});

describe('TaskForm: buổi của việc lặp', () => {
  const series: TaskSeries = { id: 'rp1', title: 'Chạy bộ', labelId: 'sk', duration: 30, start: 420, firstDate: '2026-12-01', cadence: 'daily', skipped: [] };
  const setup = () => {
    const a = occurrence(series, '2026-12-02');
    const b = occurrence(series, '2026-12-03');
    load([a, b], { taskSeries: [series] });
    return { a, b };
  };
  const scopeBox = () => screen.queryByText('Áp tên, thời lượng, nhãn cho');

  it('đổi giờ và ngày chỉ riêng buổi này, kèm chú thích, LẶP LẠI chỉ đọc, không có Chưa xếp giờ', async () => {
    const { a, b } = setup();
    const user = userEvent.setup();
    render(<TaskForm taskId={a.id} onClose={() => undefined} />);
    expect(screen.getByRole('note')).toHaveTextContent('chỉ áp dụng cho buổi này');
    expect(screen.queryByRole('button', { name: 'Chưa xếp giờ' })).toBeNull();
    // việc lặp: chi tiết tự mở, chuỗi chỉ đọc
    expect(screen.getAllByText(/Hằng ngày/)[0]).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Lặp lại' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Giờ bắt đầu'), { target: { value: '18:30' } });
    await user.click(save());
    expect(scopeBox()).toBeNull(); // giờ luôn chỉ cho buổi này

    const data = useStore.getState().data;
    expect(data.tasks.find((t) => t.id === a.id)).toMatchObject({ start: 1110, repeatSeriesId: 'rp1', repeatOn: '2026-12-02' });
    expect(data.tasks.find((t) => t.id === b.id)).toEqual(b);
    expect(data.taskSeries).toEqual([series]);
    expect(useStore.getState().history).toHaveLength(1);
  });

  it('đổi tên, thời lượng, nhãn rồi Lưu thì hỏi phạm vi; mặc định chỉ buổi này', async () => {
    const { a, b } = setup();
    const user = userEvent.setup();
    render(<TaskForm taskId={a.id} onClose={() => undefined} />);
    expect(scopeBox()).toBeNull();
    await user.click(group('Thời lượng').getByRole('button', { name: '1 giờ' }));
    await user.click(save());
    expect(scopeBox()).toBeInTheDocument();
    expect(group('Phạm vi áp dụng').getByRole('button', { name: 'Chỉ buổi này' })).toHaveAttribute('aria-pressed', 'true');
    expect(taskOf(a.id).duration).toBe(30); // chưa ghi
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    const data = useStore.getState().data;
    expect(data.tasks.find((t) => t.id === a.id)).toMatchObject({ duration: 60 });
    expect(data.tasks.find((t) => t.id === b.id)).toEqual(b);
    expect(data.taskSeries).toEqual([series]);
  });

  it('Quay lại từ bảng hỏi phạm vi giữ nguyên phần đang sửa', async () => {
    const { a } = setup();
    const user = userEvent.setup();
    render(<TaskForm taskId={a.id} onClose={() => undefined} />);
    const title = screen.getByLabelText('Tên việc');
    await user.clear(title);
    await user.type(title, 'Chạy bộ ở hồ');
    await user.click(save());
    expect(scopeBox()).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quay lại' }));
    expect(scopeBox()).toBeNull();
    expect(screen.getByLabelText('Tên việc')).toHaveValue('Chạy bộ ở hồ');
    expect(useStore.getState().history).toHaveLength(0);
  });

  it('“Buổi này và các buổi sau” đổi cả chuỗi từ buổi này, buổi trước giữ nguyên, một lần hoàn tác', async () => {
    const { a, b } = setup();
    const before = useStore.getState().data;
    const user = userEvent.setup();
    render(<TaskForm taskId={b.id} onClose={() => undefined} />);
    await user.click(group('Thời lượng').getByRole('button', { name: '1 giờ' }));
    const title = screen.getByLabelText('Tên việc');
    await user.clear(title);
    await user.type(title, 'Chạy bộ ở hồ');
    fireEvent.change(screen.getByLabelText('Giờ bắt đầu'), { target: { value: '07:30' } });
    await user.click(save());
    await user.click(group('Phạm vi áp dụng').getByRole('button', { name: 'Buổi này và các buổi sau' }));
    expect(screen.getByText('Buổi đã sửa riêng hoặc đã xong giữ nguyên.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lưu' }));

    const data = useStore.getState().data;
    const [closed, branch] = data.taskSeries!;
    expect(closed).toEqual({ ...series, until: '2026-12-02' });
    expect(branch).toMatchObject({ firstDate: '2026-12-03', duration: 60, title: 'Chạy bộ ở hồ', start: 420, cadence: 'daily' });
    expect(data.tasks.find((t) => t.id === a.id)).toEqual(a);
    expect(data.tasks.find((t) => t.repeatSeriesId === branch.id && t.repeatOn === '2026-12-03')).toMatchObject({ duration: 60, title: 'Chạy bộ ở hồ', start: 450 });
    expect(data.tasks.find((t) => t.repeatSeriesId === branch.id && t.repeatOn === '2026-12-04')).toMatchObject({ duration: 60, title: 'Chạy bộ ở hồ', start: 420 });
    expect(useStore.getState().toast?.message).toBe('Đã lưu “Chạy bộ ở hồ” cho buổi này và các buổi sau');
    expect(useStore.getState().history).toHaveLength(1);
    act(() => useStore.getState().undo());
    expect(useStore.getState().data).toEqual(before);
  });

  it('buổi sửa riêng nằm sau ngày kết thúc của chuỗi: không hỏi phạm vi vì chuỗi không còn buổi sau', async () => {
    const { b } = setup();
    act(() => useStore.setState((st) => ({ data: { ...st.data, taskSeries: st.data.taskSeries!.map((x) => ({ ...x, until: '2026-12-02' })) } })));
    const user = userEvent.setup();
    render(<TaskForm taskId={b.id} onClose={() => undefined} />);
    await user.click(group('Thời lượng').getByRole('button', { name: '1 giờ' }));
    await user.click(save());
    expect(scopeBox()).toBeNull();
    expect(taskOf(b.id).duration).toBe(60);
  });

  it('Dừng lặp ngay trong form (kể cả việc lặp chưa gán giờ) và hoàn tác được', async () => {
    const untimedSeries: TaskSeries = { ...series, id: 'rp-untimed', start: undefined };
    const occ = occurrence(untimedSeries, '2026-12-02');
    load([occ], { taskSeries: [untimedSeries] });
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<TaskForm taskId={occ.id} onClose={onClose} />);

    openRow('Lặp lại');
    await user.click(screen.getByRole('button', { name: 'Dừng lặp' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(useStore.getState().data.taskSeries).toEqual([]);

    act(() => {
      useStore.getState().undo();
    });
    expect(useStore.getState().data.taskSeries).toEqual([untimedSeries]);
  });

  it('buổi của chuỗi đã Dừng lặp được sửa như việc thường, kể cả bỏ ngày', async () => {
    const stopped = occurrence(series, '2026-12-02');
    load([stopped], { taskSeries: [] });
    const user = userEvent.setup();
    render(<TaskForm taskId={stopped.id} onClose={() => undefined} />);

    expect(screen.queryByRole('note')).toBeNull();
    await user.click(group('Khi nào').getByRole('button', { name: 'Bỏ ngày' }));
    await user.click(save());

    const saved = taskOf(stopped.id);
    expect(saved.status).toBe('inbox');
    expect(saved.date).toBeUndefined();
    expect(saved.start).toBeUndefined();
  });
});

describe('TaskForm: Xóa', () => {
  it('Xóa một việc thường: bỏ ngay, đóng form, hoàn tác được', async () => {
    load([base()]);
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<TaskForm taskId="t1" onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: 'Xóa' }));
    expect(useStore.getState().data.tasks).toHaveLength(0);
    expect(onClose).toHaveBeenCalled();
    act(() => useStore.getState().undo());
    expect(useStore.getState().data.tasks).toHaveLength(1);
  });

  const series: TaskSeries = { id: 'rp1', title: 'Chạy bộ', labelId: 'sk', duration: 30, start: 420, firstDate: '2026-12-01', cadence: 'daily', skipped: [] };

  it('Xóa một buổi lặp hỏi phạm vi; Chỉ buổi này thì bỏ qua kỳ đó', async () => {
    const a = occurrence(series, '2026-12-02');
    const b = occurrence(series, '2026-12-03');
    load([a, b], { taskSeries: [series] });
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<TaskForm taskId={a.id} onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: 'Xóa' }));
    expect(useStore.getState().data.tasks).toHaveLength(2); // chưa xóa
    expect(screen.getByText(/Xóa “Chạy bộ” cho/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quay lại' }));
    expect(screen.queryByText(/Xóa “Chạy bộ” cho/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Xóa' }));
    await user.click(within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Xóa' }).at(-1)!);
    const data = useStore.getState().data;
    expect(data.tasks.map((t) => t.id)).toEqual([b.id]);
    expect(data.taskSeries![0].skipped).toEqual(['2026-12-02']);
    expect(onClose).toHaveBeenCalled();
  });

  it('Xóa Buổi này và các buổi sau dừng chuỗi từ buổi đó', async () => {
    const a = occurrence(series, '2026-12-02');
    const b = occurrence(series, '2026-12-03');
    load([a, b], { taskSeries: [series] });
    const user = userEvent.setup();
    render(<TaskForm taskId={b.id} onClose={() => undefined} />);
    await user.click(screen.getByRole('button', { name: 'Xóa' }));
    await user.click(group('Phạm vi xóa').getByRole('button', { name: 'Buổi này và các buổi sau' }));
    await user.click(within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Xóa' }).at(-1)!);
    const data = useStore.getState().data;
    expect(data.tasks.map((t) => t.id)).toEqual([a.id]);
    expect(data.taskSeries![0].until).toBe('2026-12-02');
  });
});

describe('TaskForm: việc mới', () => {
  it('gõ giờ kết thúc thì thời lượng đổi theo', async () => {
    const user = userEvent.setup();
    render(<TaskForm onClose={() => {}} />);
    await user.type(screen.getByLabelText('Tên việc'), 'Họp');
    await user.click(group('Khi nào').getByRole('button', { name: 'Ngày mai' }));
    datGio('20:00');
    const end = screen.getByLabelText('Giờ kết thúc');
    await user.clear(end);
    await user.type(end, '21:15');
    await user.click(addBtn());
    expect(useStore.getState().data.tasks[0]).toMatchObject({ start: 1200, duration: 75 });
  });
  it('tạo việc có giờ: Ngày mai, 20:00, mặc định 30 phút, giờ kết thúc tự tính', async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    const onClose = vi.fn();
    render(<TaskForm onCreated={onCreated} onClose={onClose} />);
    expect(screen.getByRole('dialog', { name: 'Việc mới' })).toBeInTheDocument();
    expect(screen.getByLabelText('Tên việc')).toHaveFocus();
    await user.type(screen.getByLabelText('Tên việc'), 'Ôn từ vựng');
    await user.click(group('Khi nào').getByRole('button', { name: 'Ngày mai' }));
    expect(group('Khi nào').getByRole('button', { name: 'Ngày mai' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Giờ bắt đầu')).toHaveValue('08:00'); // gợi ý giờ trống đầu tiên
    datGio('20:00');
    expect(screen.getByLabelText('Giờ kết thúc')).toHaveValue('20:30');
    await user.click(addBtn());

    expect(useStore.getState().data.tasks[0]).toMatchObject({ title: 'Ôn từ vựng', date: '2026-12-14', start: 1200, duration: 30, status: 'scheduled', labelId: 'hoc' });
    expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ date: '2026-12-14', start: 1200 }), expect.any(String));
    expect(onClose).toHaveBeenCalled();
    expect(useStore.getState().history).toHaveLength(1);
  });

  it('một câu: đọc ngày, giờ, thời lượng, nhãn; tên chỉ còn phần không hiểu; chọn tay thắng chữ gõ', async () => {
    const user = userEvent.setup();
    render(<TaskForm onClose={() => undefined} />);
    await user.type(screen.getByLabelText('Tên việc'), 'Rà soát biểu đồ mai 9h15 45 phút #học');
    expect(addBtn()).toHaveTextContent('Thêm vào 09:15 mai');
    expect(screen.getByLabelText('Giờ kết thúc')).toHaveValue('10:00');
    await user.click(group('Thời lượng').getByRole('button', { name: '1 giờ' }));
    await user.type(screen.getByLabelText('Tên việc'), ' nhắc trước 15 phút');
    await user.click(addBtn());
    expect(useStore.getState().data.tasks[0]).toMatchObject({ title: 'Rà soát biểu đồ', date: '2026-12-14', start: 555, duration: 60, labelId: 'hoc', remindBefore: 15 });
  });

  it('gõ giờ lẻ thì lưu đúng giờ nút đang ghi, không làm tròn ngầm', async () => {
    const user = userEvent.setup();
    render(<TaskForm onClose={() => undefined} />);
    await user.type(screen.getByLabelText('Tên việc'), 'Đón em mai 13h27');
    expect(addBtn()).toHaveTextContent('Thêm vào 13:27 mai');
    await user.click(addBtn());
    expect(useStore.getState().data.tasks[0].start).toBe(807);
  });

  it('nhắc kín màn hình: chỉ hiện khi máy có, bật sẵn, lưu khi bấm nút chính, bật lại được', async () => {
    const user = userEvent.setup();
    load([base({ date: '2026-12-14', start: 480 })]);
    const { unmount } = render(<TaskForm taskId="t1" onClose={() => undefined} />);
    moNhac();
    expect(screen.queryByRole('switch', { name: 'Nhắc kín màn hình' })).toBeNull();
    act(() => useKin.setState({ co: true }));
    fireEvent.click(group('Nhắc').getByRole('button', { name: 'Đúng giờ' }));
    expect(screen.getByText(/Sẽ nhắc lúc 08:00/)).toBeInTheDocument();
    fireEvent.click(group('Nhắc').getByRole('button', { name: '1 ngày' }));
    expect(screen.getByText(/Sẽ nhắc lúc 08:00 hôm trước/)).toBeInTheDocument();
    fireEvent.click(group('Nhắc').getByRole('button', { name: 'Mặc định' }));
    expect(screen.getByText(/Theo Cài đặt: nhắc lúc 07:50/)).toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'Nhắc kín màn hình', checked: true }));
    expect(useKin.getState().tru).toEqual([]);
    await user.click(save());
    expect(useKin.getState().tru).toEqual(['t1']);
    unmount();
    render(<TaskForm taskId="t1" onClose={() => undefined} />);
    moNhac();
    await user.click(screen.getByRole('switch', { name: 'Nhắc kín màn hình', checked: false }));
    await user.click(save());
    expect(useKin.getState().tru).toEqual([]);
    useKin.setState({ co: false });
  });

  it('giờ: gợi ý giờ trống né việc đã có, − + đổi 15 phút, xóa ô giờ thì việc nằm trong ngày không giờ', async () => {
    load([base({ date: '2026-12-14', start: 480, duration: 60 })]);
    const user = userEvent.setup();
    render(<TaskForm onClose={() => undefined} />);
    await user.type(screen.getByLabelText('Tên việc'), 'Gọi điện');
    await user.click(group('Khi nào').getByRole('button', { name: 'Ngày mai' }));
    expect(screen.getByLabelText('Giờ bắt đầu')).toHaveValue('09:00');
    await user.click(screen.getByRole('button', { name: 'Sớm hơn 15 phút' }));
    expect(screen.getByText(/Trùng Soạn slide/)).toBeInTheDocument();
    await user.click(within(screen.getByRole('group', { name: 'Giờ trống' })).getAllByRole('button')[0]);
    expect(screen.queryByText(/Trùng Soạn slide/)).toBeNull();
    datGio('');
    expect(addBtn()).toHaveTextContent('Thêm vào mai');
    await user.click(addBtn());
    const t = useStore.getState().data.tasks.find((x) => x.title === 'Gọi điện')!;
    expect(t).toMatchObject({ date: '2026-12-14', status: 'scheduled' });
    expect(t.start).toBeUndefined();
  });

  it('dán nhiều dòng: mỗi dòng một việc, một bước hoàn tác', () => {
    render(<TaskForm onClose={() => undefined} />);
    fireEvent.change(screen.getByLabelText('Tên việc'), { target: { value: '- Mua sữa\n- Gọi bảo hành mai 9h' } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm 2 việc' }));
    expect(useStore.getState().data.tasks.map((t) => t.title).sort()).toEqual(['Gọi bảo hành', 'Mua sữa']);
    expect(useStore.getState().history).toHaveLength(1);
  });

  it('không chọn ngày: việc vào Hộp việc', async () => {
    const user = userEvent.setup();
    render(<TaskForm onClose={() => undefined} />);
    expect(group('Khi nào').getByText('Chưa biết thì bỏ qua')).toBeInTheDocument();
    expect(group('Khi nào').queryByRole('button', { pressed: true })).toBeNull();
    expect(screen.getByRole('button', { name: 'Đặt tên trước' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByLabelText('Giờ bắt đầu')).toBeNull();
    await user.type(screen.getByLabelText('Tên việc'), 'Đọc chương 4');
    expect(addBtn()).toHaveTextContent('Thêm vào Hộp việc');
    await user.click(addBtn());
    const t = useStore.getState().data.tasks[0];
    expect(t).toMatchObject({ title: 'Đọc chương 4', status: 'inbox' });
    expect(t.date).toBeUndefined();
    expect(t.start).toBeUndefined();
  });

  it('Chưa xếp giờ kèm Để sau: việc vào mục Để sau', async () => {
    const user = userEvent.setup();
    render(<TaskForm onClose={() => undefined} />);
    await user.type(screen.getByLabelText('Tên việc'), 'Dọn kho ảnh');
    await user.click(screen.getByRole('button', { name: /Thêm chi tiết/ }));
    await user.click(group('Để sau').getByRole('button', { name: 'Để sau' }));
    await user.click(addBtn());
    expect(useStore.getState().data.tasks[0].status).toBe('later');
  });

  it('Khác mở ô số phút; số phút được dùng làm thời lượng', async () => {
    const user = userEvent.setup();
    render(<TaskForm onClose={() => undefined} />);
    expect(screen.queryByLabelText('Thời lượng (phút)')).toBeNull();
    await user.click(group('Thời lượng').getByRole('button', { name: 'Khác…' }));
    const dur = screen.getByLabelText('Thời lượng (phút)');
    await waitFor(() => expect(dur).toHaveFocus());
    await user.clear(dur);
    await user.type(dur, '45');
    await user.type(screen.getByLabelText('Tên việc'), 'Họp dài');
    await user.click(addBtn());
    expect(useStore.getState().data.tasks[0].duration).toBe(45);
  });

  it('gõ đúng một mức có sẵn ở ô Khác thì rời ô sẽ chọn lại nút đó', async () => {
    const user = userEvent.setup();
    render(<TaskForm onClose={() => undefined} />);
    await user.click(group('Thời lượng').getByRole('button', { name: 'Khác…' }));
    const dur = screen.getByLabelText('Thời lượng (phút)');
    await user.clear(dur);
    await user.type(dur, '30');
    await user.click(screen.getByLabelText('Tên việc'));
    expect(screen.queryByLabelText('Thời lượng (phút)')).toBeNull();
    expect(group('Thời lượng').getByRole('button', { name: '30 phút' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('thời lượng có sẵn: 1 giờ và 2 giờ', async () => {
    const user = userEvent.setup();
    render(<TaskForm onClose={() => undefined} />);
    await user.click(group('Thời lượng').getByRole('button', { name: '2 giờ' }));
    expect(group('Thời lượng').getByRole('button', { name: '2 giờ' })).toHaveAttribute('aria-pressed', 'true');
    await user.type(screen.getByLabelText('Tên việc'), 'Học nhóm');
    await user.click(addBtn());
    expect(useStore.getState().data.tasks[0].duration).toBe(120);
  });

  it('"+ Nhãn mới" mở bảng Nhãn mới: gõ tên, Enter, nhãn vừa tạo được chọn luôn và gắn vào việc; Enter không lưu việc', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<TaskForm onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: /Nhãn mới/ }));
    const dlg = screen.getByRole('dialog', { name: 'Nhãn mới' });
    await user.type(within(dlg).getByLabelText('Tên nhãn'), 'Đồ án{Enter}');
    const created = useStore.getState().data.labels.find((l) => l.name === 'Đồ án');
    expect(created).toBeDefined();
    expect(screen.queryByRole('dialog', { name: 'Nhãn mới' })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(useStore.getState().data.tasks).toHaveLength(0);
    expect(screen.getByRole('radio', { name: 'Đồ án' })).toHaveAttribute('aria-checked', 'true');
    await user.type(screen.getByLabelText('Tên việc'), 'Viết chương 1');
    await user.click(addBtn());
    expect(useStore.getState().data.tasks[0].labelId).toBe(created!.id);
  });

  it('bảng Nhãn mới: trùng tên nhãn có sẵn thì báo "Đã có nhãn này." và khóa nút, không tạo thêm', async () => {
    const user = userEvent.setup();
    render(<TaskForm onClose={() => undefined} />);
    const count = useStore.getState().data.labels.length;
    await user.click(screen.getByRole('button', { name: /Nhãn mới/ }));
    const dlg = screen.getByRole('dialog', { name: 'Nhãn mới' });
    await user.type(within(dlg).getByLabelText('Tên nhãn'), 'học tập{Enter}');
    expect(within(dlg).getByRole('alert')).toHaveTextContent('Đã có nhãn này.');
    expect(within(dlg).getByRole('button', { name: 'Đặt tên khác' })).toHaveAttribute('aria-disabled', 'true');
    expect(useStore.getState().data.labels).toHaveLength(count);
    await user.click(within(dlg).getByRole('button', { name: 'Hủy' }));
    expect(screen.queryByRole('dialog', { name: 'Nhãn mới' })).toBeNull();
  });

  it('Enter ở ô tên lưu việc mới; tên trống thì báo lỗi và không lưu', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<TaskForm onClose={onClose} />);
    await user.type(screen.getByLabelText('Tên việc'), '{Enter}');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Hãy đặt tên');
    await user.type(screen.getByLabelText('Tên việc'), 'Gọi điện{Enter}');
    expect(onClose).toHaveBeenCalled();
    expect(useStore.getState().data.tasks[0].title).toBe('Gọi điện');
  });

  it('Chọn ngày: nhập 16/12/2026, hiện thứ, báo lỗi khi ngày sai', async () => {
    const user = userEvent.setup();
    render(<TaskForm onClose={() => undefined} />);
    await user.type(screen.getByLabelText('Tên việc'), 'Họp nhóm');
    await user.click(group('Khi nào').getByRole('button', { name: 'Chọn ngày' }));
    const date = screen.getByLabelText('Ngày làm (ngày/tháng/năm)');
    await waitFor(() => expect(date).toHaveFocus());
    await user.type(date, '31/02/2026');
    await user.click(addBtn());
    expect(screen.getByRole('alert')).toHaveTextContent('Nhập ngày dạng');
    expect(useStore.getState().data.tasks).toHaveLength(0);
    await user.clear(date);
    await user.type(date, '16/12/2026');
    expect(addBtn()).toHaveTextContent('Thêm vào 08:00 T4 16/12');
    datGio('9h30');
    await user.click(addBtn());
    expect(useStore.getState().data.tasks[0]).toMatchObject({ date: '2026-12-16', start: 570, status: 'scheduled' });
  });

  it('tạo việc đủ phần phụ: hạn chót, gấp, nhắc, ghi chú, bước nhỏ, đường dẫn', async () => {
    const user = userEvent.setup();
    render(<TaskForm onClose={() => undefined} />);
    await user.type(screen.getByLabelText('Tên việc'), 'Nộp báo cáo');
    await user.click(screen.getByRole('button', { name: /Thêm chi tiết/ }));
    await user.click(group('Hạn chót').getByRole('button', { name: 'Hôm nay' }));
    await user.type(screen.getByLabelText('Giờ hạn'), '17:00');
    await user.click(group('Gấp').getByRole('button', { name: 'Gấp' }));
    await user.click(group('Nhắc').getByRole('button', { name: '1 giờ' }));
    openRow('Ghi chú');
    await user.type(screen.getByLabelText('Ghi chú'), 'Gửi thầy');
    openRow('Các bước nhỏ');
    await user.click(screen.getByRole('button', { name: '+ Thêm bước' }));
    await user.type(await screen.findByLabelText('Bước 1'), 'Soát lỗi');
    openRow('Đường dẫn');
    await user.type(screen.getByLabelText('Đường dẫn đính kèm'), 'figma.com/file/abc{Enter}');
    await user.click(addBtn());
    expect(useStore.getState().data.tasks[0]).toMatchObject({
      title: 'Nộp báo cáo',
      due: TODAY,
      dueTime: 1020,
      urgent: true,
      remindBefore: 60,
      note: 'Gửi thầy',
      subtasks: [expect.objectContaining({ title: 'Soát lỗi', done: false })],
      links: [expect.objectContaining({ url: expect.stringContaining('figma.com') })],
    });
  });

  it('tạo việc lặp: Mỗi ngày ở một ngày đã chọn tạo chuỗi', async () => {
    const user = userEvent.setup();
    render(<TaskForm onClose={() => undefined} />);
    await user.type(screen.getByLabelText('Tên việc'), 'Chạy bộ');
    await user.click(group('Khi nào').getByRole('button', { name: 'Hôm nay' }));
    datGio('06:00');
    await user.click(screen.getByRole('button', { name: /Thêm chi tiết/ }));
    await user.click(group('Lặp lại').getByRole('button', { name: 'Mỗi ngày' }));
    expect(screen.getByText(/Buổi sắp tới · CN 13\/12 · T2 14\/12/)).toBeInTheDocument();
    await user.click(addBtn());
    expect(useStore.getState().data.taskSeries).toHaveLength(1);
    expect(useStore.getState().data.taskSeries![0]).toMatchObject({ cadence: 'daily', start: 360, title: 'Chạy bộ' });
  });

  it('điền sẵn từ câu đã gõ ở Lịch: tên, nhãn, Gấp, hạn, ngày, giờ, thời lượng', () => {
    render(
      <TaskForm
        slot={{ date: '2026-12-14', start: 600, duration: 45 }}
        initial={{ title: 'Họp nhóm', labelId: 'hoc', urgent: true, due: '2026-12-18' }}
        onClose={() => undefined}
      />,
    );
    expect(screen.getByLabelText('Tên việc')).toHaveValue('Họp nhóm');
    expect(screen.getByRole('radio', { name: 'Học tập' })).toHaveAttribute('aria-checked', 'true');
    expect(group('Khi nào').getByRole('button', { name: 'Ngày mai' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Giờ bắt đầu')).toHaveValue('10:00');
    expect(group('Thời lượng').queryByRole('button', { name: 'Khác…' })).toBeNull(); // ô số phút thay chỗ nút Khác
    expect(screen.getByLabelText('Thời lượng (phút)')).toHaveValue(45);
    expect(screen.getByLabelText('Giờ kết thúc')).toHaveValue('10:45');
    // có Gấp và hạn chót nên chi tiết tự mở
    expect(screen.getByRole('button', { name: /Thêm chi tiết/ })).toHaveAttribute('aria-expanded', 'true');
    expect(group('Gấp').getByRole('button', { name: 'Gấp' })).toHaveAttribute('aria-pressed', 'true');
    openRow('Hạn chót');
    expect(screen.getByLabelText('Hạn chót (ngày/tháng/năm)')).toHaveValue('18/12/2026');
  });

  it('khung giờ trên Lịch: xem trước khung giờ và báo ra ngoài khi giờ không hợp lệ', async () => {
    const user = userEvent.setup();
    const preview = vi.fn();
    render(<TaskForm slot={{ date: '2026-12-14', start: 600, duration: 30 }} onSlotPreview={preview} onClose={() => undefined} />);
    expect(preview).toHaveBeenLastCalledWith({ date: '2026-12-14', start: 600, duration: 30 });
    await user.clear(screen.getByLabelText('Giờ bắt đầu'));
    await user.type(screen.getByLabelText('Giờ bắt đầu'), '11:00');
    expect(preview).toHaveBeenLastCalledWith({ date: '2026-12-14', start: 660, duration: 30 });
    await user.clear(screen.getByLabelText('Giờ bắt đầu'));
    await user.type(screen.getByLabelText('Giờ bắt đầu'), '25:00');
    expect(preview).toHaveBeenLastCalledWith(null);
  });

  it('bản nháp: chạm ra ngoài giữ chữ đã gõ, ✕ thì bỏ', async () => {
    const user = userEvent.setup();
    const first = render(<TaskForm onClose={() => undefined} />);
    await user.type(screen.getByLabelText('Tên việc'), 'Họp nhóm');
    first.unmount();
    const second = render(<TaskForm onClose={() => undefined} />);
    expect(screen.getByLabelText('Tên việc')).toHaveValue('Họp nhóm');
    expect(screen.getByRole('status')).toHaveTextContent('khôi phục');
    await user.click(screen.getByRole('button', { name: 'Đóng' }));
    second.unmount();
    render(<TaskForm onClose={() => undefined} />);
    expect(screen.getByLabelText('Tên việc')).toHaveValue('');
  });

  it('nút ✕ bỏ bản nháp, Esc giữ bản nháp', async () => {
    const user = userEvent.setup();
    const a = render(<TaskForm onClose={() => undefined} />);
    await user.type(screen.getByLabelText('Tên việc'), 'Giữ lại');
    await user.click(screen.getByRole('button', { name: 'Đóng' }));
    a.unmount();
    const b = render(<TaskForm onClose={() => undefined} />);
    expect(screen.getByLabelText('Tên việc')).toHaveValue('');
    await user.type(screen.getByLabelText('Tên việc'), 'Giữ lại');
    await user.keyboard('{Escape}');
    b.unmount();
    render(<TaskForm onClose={() => undefined} />);
    expect(screen.getByLabelText('Tên việc')).toHaveValue('Giữ lại');
  });

  it('Lưu xong thì bản nháp bị bỏ', async () => {
    const user = userEvent.setup();
    const a = render(<TaskForm onClose={() => undefined} />);
    await user.type(screen.getByLabelText('Tên việc'), 'Xong rồi{Enter}');
    a.unmount();
    render(<TaskForm onClose={() => undefined} />);
    expect(screen.getByLabelText('Tên việc')).toHaveValue('');
  });
});

describe('TaskForm: điểm gắn trên Lịch và Hộp việc', () => {
  it('trên Lịch: focus khối việc bằng Tab rồi bấm E mở đúng form sửa việc đó', async () => {
    load([base({ id: 't-cal', title: 'Đọc tài liệu', date: TODAY, start: 600, duration: 60 })]);
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/lich']}>
        <LichPage />
      </MemoryRouter>,
    );
    const ev = screen.getAllByRole('button', { name: /Đọc tài liệu/ }).find((b) => b.closest('.ev'))!;
    ev.focus();
    expect(ev).toHaveFocus();
    await user.keyboard('e');

    const dlg = screen.getByRole('dialog', { name: 'Sửa việc' });
    expect((within(dlg).getByLabelText('Tên việc') as HTMLInputElement).value).toBe('Đọc tài liệu');

    await user.click(within(dlg).getByRole('button', { name: 'Hủy' }));
    // bấm đúp tay nắm đổi thời lượng .rz không mở nhầm form
    const rz = ev.querySelector('.rz') as HTMLElement;
    await user.dblClick(rz);
    expect(screen.queryByRole('dialog', { name: 'Sửa việc' })).toBeNull();
  });

  it('trên Lịch chế độ Tháng và Khay: bấm dòng lịch hoặc nút Sửa mở form sửa việc', async () => {
    load([
      base({ id: 't-m', title: 'Họp tổng kết', date: TODAY, start: 600, duration: 60 }),
      base({ id: 't-loose', title: 'Gọi điện xác nhận', status: 'scheduled', date: TODAY, start: undefined }),
    ]);
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/lich?v=m']}>
        <LichPage />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole('button', { name: /Mở ngày .*hôm nay/ }));
    await user.click(screen.getAllByRole('button', { name: /Họp tổng kết/ }).find((b) => b.closest('.ev'))!);
    await user.click(screen.getByRole('button', { name: 'Sửa chi tiết' }));
    expect(screen.getByRole('dialog', { name: 'Sửa việc' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hủy' }));

    await user.click(screen.getByRole('button', { name: 'Sửa “Gọi điện xác nhận”' }));
    const dlg = screen.getByRole('dialog', { name: 'Sửa việc' });
    expect((within(dlg).getByLabelText('Tên việc') as HTMLInputElement).value).toBe('Gọi điện xác nhận');
  });

  it('trên Hộp việc, mục Để sau: mở sửa được việc qua tên việc rồi nút Sửa', async () => {
    load([base({ id: 't-later', title: 'Dọn kho ảnh', status: 'later', date: undefined, start: undefined })]);
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/hop-viec?xem=de-sau']}>
        <InboxPage />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole('button', { name: 'Dọn kho ảnh' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sửa' }));
    const dlg = screen.getByRole('dialog', { name: 'Sửa việc' });
    expect((within(dlg).getByLabelText('Tên việc') as HTMLInputElement).value).toBe('Dọn kho ảnh');
    // việc Để sau: chi tiết tự mở, Để sau đang chọn
    openRow('Để sau');
    expect(within(dlg).getByRole('group', { name: 'Để sau' }).querySelector('[aria-pressed="true"]')).toHaveTextContent('Để sau');

    await user.click(within(dlg).getByRole('button', { name: 'Hủy' }));
    expect(screen.queryByRole('dialog', { name: 'Sửa việc' })).toBeNull();
  });
});
