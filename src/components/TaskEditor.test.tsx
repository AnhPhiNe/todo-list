import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { applyTaskPatch, clashesFor, draftFromTask, evaluateDraft, nextStatus } from '../lib/taskEdit';
import { today } from '../lib/time';
import { BottomSheet } from '../mobile/BottomSheet';
import { InboxPage } from '../pages/InboxPage';
import { LichPage } from '../pages/LichPage';
import { occurrence } from '../store/repeat';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import type { AppData, Task, TaskSeries } from '../store/types';
import { TaskEditor } from './TaskEditor';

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

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', RO);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('taskEdit: kiểm tra hợp lệ', () => {
  const evalWith = (t: Task, over: Partial<ReturnType<typeof draftFromTask>>, inActiveSeries = false) =>
    evaluateDraft(t, { ...draftFromTask(t), ...over }, inActiveSeries);

  it('tên rỗng hoặc quá 300 ký tự bị chặn, tên được cắt khoảng trắng', () => {
    expect(evalWith(base(), { title: '   ' }).errors.title).toBeTruthy();
    expect(evalWith(base(), { title: 'a'.repeat(301) }).errors.title).toBeTruthy();
    expect(evalWith(base(), { title: '  Tên mới  ' }).patch?.title).toBe('Tên mới');
  });

  it('cho phép khung giờ đủ 24 giờ (00:00–24:00) và chặn vượt quá 24:00', () => {
    expect(evalWith(base(), { time: '00:00' }).errors.time).toBeUndefined();
    expect(evalWith(base(), { time: '05:30' }).errors.time).toBeUndefined();
    expect(evalWith(base(), { time: '23:30', duration: '60' }).errors.time).toBe('Việc phải kết thúc chậm nhất lúc 24:00.');
    expect(evalWith(base(), { time: '23:00', duration: '60' }).errors.time).toBeUndefined();
  });

  it('thời lượng từ 5 đến 1440 phút', () => {
    expect(evalWith(base(), { duration: '4' }).errors.duration).toBeTruthy();
    expect(evalWith(base(), { duration: '1441' }).errors.duration).toBeTruthy();
    expect(evalWith(base(), { duration: 'abc' }).errors.duration).toBeTruthy();
    expect(evalWith(base(), { duration: '1440', time: '00:00' }).errors.duration).toBeUndefined();
  });

  it('lưu được ghi chú, đường dẫn đính kèm và các bước nhỏ (subtasks)', () => {
    const r = evalWith(base(), {
      note: '  Mang theo tài liệu  ',
      links: [{ title: 'Google Meet', url: 'https://meet.google.com/abc' }],
      subtasks: [{ id: 's1', title: 'Chuẩn bị slide', done: true }],
    });
    expect(r.errors).toEqual({});
    expect(r.dirty).toBe(true);
    expect(r.patch).toMatchObject({
      note: 'Mang theo tài liệu',
      links: [{ title: 'Google Meet', url: 'https://meet.google.com/abc' }],
      subtasks: [{ id: 's1', title: 'Chuẩn bị slide', done: true }],
    });
  });

  it('có giờ thì phải có ngày; ngày sai bị chặn', () => {
    expect(evalWith(base({ date: undefined, start: undefined, status: 'inbox' }), { time: '09:00' }).errors.time).toMatch(/ngày/);
    expect(evalWith(base(), { date: '2026-02-31' }).errors.date).toBeTruthy();
    expect(evalWith(base(), { due: '', dueTime: '09:00' }).errors.dueTime).toBeTruthy();
  });

  it('giờ làm tròn theo 5 phút', () => {
    const r = evalWith(base(), { time: '10:07' });
    expect(r.patch?.start).toBe(605);
    expect(evalWith(base(), { due: '2026-12-05', dueTime: '17:42' }).patch?.dueTime).toBe(1060);
  });

  it('việc cũ nằm ngoài khung vẫn sửa được tên khi giờ và thời lượng không đổi', () => {
    const legacy = base({ start: 300, duration: 3 });
    const r = evalWith(legacy, { title: 'Đổi tên' });
    expect(r.errors).toEqual({});
    expect(r.patch).toEqual({ title: 'Đổi tên' });
    expect(applyTaskPatch(legacy, r.patch!)).toMatchObject({ start: 300, duration: 3 });
  });

  it('không đổi gì thì không bẩn (kể cả khi task.urgent === false)', () => {
    expect(evaluateDraft(base(), draftFromTask(base())).dirty).toBe(false);
    const withFalseUrgent = base({ urgent: false });
    expect(evaluateDraft(withFalseUrgent, draftFromTask(withFalseUrgent)).dirty).toBe(false);
  });

  it('clashesFor phát hiện trùng giờ với cả buổi lặp chưa materialize trong taskSeries và không tự trùng chính nó', () => {
    const series: TaskSeries = {
      id: 'rp1',
      title: 'Học tiếng Anh',
      labelId: 'hoc',
      duration: 60,
      start: 540,
      firstDate: '2026-12-01',
      cadence: 'daily',
      skipped: [],
    };
    const t = base({ id: 't1', date: '2026-12-02', start: 600 });
    const futureClash = clashesFor(t.id, { date: '2026-12-10', start: 570, duration: 45 }, [t], [], [series]);
    expect(futureClash.map((c) => c.title)).toEqual(['Học tiếng Anh']);

    // chỉnh chính buổi thuộc chuỗi đó vào đúng ngày repeatOn không tự trùng chính nó
    const occ = occurrence(series, '2026-12-02');
    const selfCheck = clashesFor(occ.id, { date: '2026-12-02', start: 540, duration: 60 }, [occ], [], [series]);
    expect(selfCheck).toEqual([]);
  });
});

describe('taskEdit: trạng thái', () => {
  it('có ngày thì lên lịch, bỏ ngày thì về Hộp việc, giữ hoặc đổi Để sau', () => {
    expect(nextStatus(base({ status: 'inbox', date: undefined }), { date: '2026-12-03', done: false })).toBe('scheduled');
    expect(nextStatus(base(), { date: '', done: false })).toBe('inbox');
    expect(nextStatus(base({ status: 'later', date: undefined }), { date: '', done: false })).toBe('later');
    expect(nextStatus(base({ status: 'later', date: undefined }), { date: '', done: false, later: false })).toBe('inbox');
    expect(nextStatus(base({ status: 'inbox', date: undefined }), { date: '', done: false, later: true })).toBe('later');
    expect(nextStatus(base({ status: 'later', date: undefined }), { date: '2026-12-03', done: false })).toBe('scheduled');
  });

  it('tích xong thì xong; bỏ tích thì về lịch hoặc Hộp việc', () => {
    expect(nextStatus(base(), { date: '2026-12-02', done: true })).toBe('done');
    expect(nextStatus(base({ status: 'done' }), { date: '2026-12-02', done: false })).toBe('scheduled');
    expect(nextStatus(base({ status: 'done', date: undefined, start: undefined }), { date: '', done: false })).toBe('inbox');
  });

  it('xóa ngày thì xóa luôn giờ và khóa tùy chọn không còn undefined', () => {
    const t = base();
    const r = evaluateDraft(t, { ...draftFromTask(t), date: '', time: '', later: false });
    const next = applyTaskPatch(t, r.patch!);
    expect(next.status).toBe('inbox');
    expect('date' in next).toBe(false);
    expect('start' in next).toBe(false);
  });
});

describe('TaskEditor (hộp thoại)', () => {
  it('lưu tên đã sửa cùng với giờ mới nhận được trong lúc form đang mở', () => {
    load([base()]);
    render(<TaskEditor taskId="t1" variant="dialog" onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Tên việc'), { target: { value: 'Chuẩn bị slide' } });
    act(() => useStore.getState().updateTask('t1', { start: 660 }));
    expect(screen.getByLabelText('Giờ bắt đầu')).toHaveValue('11:00');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(taskOf()).toMatchObject({ title: 'Chuẩn bị slide', start: 660 });
  });

  it('báo khi cả hai nơi sửa cùng trường và chỉ bỏ phần trùng nếu chọn bản mới', () => {
    load([base()]);
    render(<TaskEditor taskId="t1" variant="dialog" onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Tên việc'), { target: { value: 'Tên tại đây' } });
    fireEvent.change(screen.getByLabelText('Giờ bắt đầu'), { target: { value: '12:00' } });
    act(() => useStore.getState().updateTask('t1', { start: 660 }));
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Dùng bản mới' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(taskOf()).toMatchObject({ title: 'Tên tại đây', start: 660 });
  });
  it('lưu mọi thay đổi trong một lần hoàn tác', async () => {
    load([base({ due: '2026-12-10' })]);
    const before = taskOf();
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<TaskEditor taskId="t1" variant="dialog" onClose={onClose} />);

    const title = screen.getByLabelText('Tên việc');
    await user.clear(title);
    await user.type(title, 'Soạn slide mới');
    fireEvent.change(screen.getByLabelText('Ngày làm'), { target: { value: '2026-12-04' } });
    fireEvent.change(screen.getByLabelText('Giờ bắt đầu'), { target: { value: '14:00' } });
    fireEvent.change(screen.getByLabelText('Giờ kết thúc'), { target: { value: '15:30' } });
    await user.click(screen.getByText('Tùy chọn khác'));
    await user.click(screen.getByRole('checkbox', { name: 'Đánh dấu gấp' }));
    await user.click(screen.getByRole('button', { name: 'Lưu' }));

    expect(onClose).toHaveBeenCalled();
    expect(useStore.getState().history).toHaveLength(1);
    expect(taskOf()).toMatchObject({ title: 'Soạn slide mới', date: '2026-12-04', start: 840, duration: 90, urgent: true, status: 'scheduled' });
    expect(useStore.getState().toast?.message).toBe('Đã lưu “Soạn slide mới”');

    act(() => {
      useStore.getState().undo();
    });
    expect(taskOf()).toEqual(before);
  });

  it('việc đã lên lịch chỉ giữ Hạn chót, Nhắc trước, Đánh dấu gấp trong Tùy chọn khác (lược bỏ các nút thừa)', async () => {
    load([base()]);
    const user = userEvent.setup();
    render(<TaskEditor taskId="t1" variant="dialog" onClose={() => undefined} />);
    await user.click(screen.getByText('Tùy chọn khác'));
    expect(screen.getByRole('checkbox', { name: 'Đánh dấu gấp' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Để sau/ })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Đã xong' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Bỏ giờ, giữ ngày' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Đưa về Hộp việc' })).toBeNull();
  });

  it('Đánh dấu gấp và Để sau loại trừ nhau hoàn toàn khi sửa việc chưa lên lịch', async () => {
    load([base({ status: 'inbox', date: undefined, start: undefined, urgent: true })]);
    const user = userEvent.setup();
    render(<TaskEditor taskId="t1" variant="dialog" onClose={() => undefined} />);
    await user.click(screen.getByText('Tùy chọn khác'));

    const urgentChk = screen.getByRole('checkbox', { name: 'Đánh dấu gấp' });
    const laterChk = screen.getByRole('checkbox', { name: /Để sau/ });
    expect(urgentChk).toBeChecked();
    expect(laterChk).not.toBeChecked();

    // Bật Để sau -> tự động tắt Gấp
    await user.click(laterChk);
    expect(laterChk).toBeChecked();
    expect(urgentChk).not.toBeChecked();

    // Bật lại Gấp -> tự động tắt Để sau
    await user.click(urgentChk);
    expect(urgentChk).toBeChecked();
    expect(laterChk).not.toBeChecked();

    // Quay lại Để sau rồi Lưu -> việc chuyển sang Để sau và không còn cờ urgent
    await user.click(laterChk);
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    const saved = taskOf();
    expect(saved.status).toBe('later');
    expect(saved.urgent).toBeUndefined();
  });

  it('xóa ngày làm đưa việc về Hộp việc (bỏ ngày và giờ)', async () => {
    load([base()]);
    const user = userEvent.setup();
    render(<TaskEditor taskId="t1" variant="dialog" onClose={() => undefined} />);
    fireEvent.change(screen.getByLabelText('Ngày làm'), { target: { value: '' } });
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    const t = taskOf();
    expect(t.status).toBe('inbox');
    expect(t.date).toBeUndefined();
    expect(t.start).toBeUndefined();
  });

  it('nút Bỏ giờ hạn và Bỏ hạn hoạt động, giờ hạn làm tròn 5 phút khi rời ô', async () => {
    load([base({ due: '2026-12-10', dueTime: 900 })]);
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<TaskEditor taskId="t1" variant="dialog" onClose={onClose} />);

    const dueTimeInput = screen.getByLabelText('Giờ hạn') as HTMLInputElement;
    fireEvent.change(dueTimeInput, { target: { value: '17:42' } });
    fireEvent.blur(dueTimeInput);
    expect(dueTimeInput.value).toBe('17:40');

    await user.click(screen.getByRole('button', { name: 'Bỏ giờ hạn' }));
    expect(dueTimeInput.value).toBe('');
    expect(screen.queryByRole('button', { name: 'Bỏ giờ hạn' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Bỏ hạn' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Bỏ hạn' }));
    expect((screen.getByLabelText('Hạn chót') as HTMLInputElement).value).toBe('');
    expect(screen.queryByRole('button', { name: 'Bỏ hạn' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(onClose).toHaveBeenCalled();
    expect(taskOf().due).toBeUndefined();
    expect(taskOf().dueTime).toBeUndefined();
  });

  it('nhấn Enter ở ô thời lượng lưu biểu mẫu, nhưng Enter khi bộ gõ đang tổ hợp thì không lưu', async () => {
    load([base()]);
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<TaskEditor taskId="t1" variant="dialog" onClose={onClose} />);

    const title = screen.getByLabelText('Tên việc');
    await user.type(title, ' 2');
    // Enter khi isComposing = true không được nộp biểu mẫu
    const composing = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true });
    fireEvent(title, composing);
    expect(composing.defaultPrevented).toBe(true);
    expect(onClose).not.toHaveBeenCalled();

    const endInput = screen.getByLabelText('Giờ kết thúc');
    await user.clear(endInput);
    await user.type(endInput, '11:00{Enter}');
    expect(onClose).toHaveBeenCalled();
    expect(taskOf()).toMatchObject({ title: 'Soạn slide 2', duration: 60 });
  });

  it('đổi taskId khi đang mở không rò bản nháp việc cũ', async () => {
    load([base({ id: 't1', title: 'Việc A' }), base({ id: 't2', title: 'Việc B', duration: 90 })]);
    const user = userEvent.setup();
    const { rerender } = render(<TaskEditor taskId="t1" variant="dialog" onClose={() => undefined} />);

    const title1 = screen.getByLabelText('Tên việc');
    await user.type(title1, ' đang sửa dở');
    expect((title1 as HTMLInputElement).value).toBe('Việc A đang sửa dở');

    rerender(<TaskEditor taskId="t2" variant="dialog" onClose={() => undefined} />);
    const title2 = screen.getByLabelText('Tên việc') as HTMLInputElement;
    expect(title2.value).toBe('Việc B');
    expect((screen.getByLabelText('Giờ kết thúc') as HTMLInputElement).value).toBe('11:30');
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();
  });

  it('lỗi hợp lệ chặn nút Lưu và không ghi gì', async () => {
    load([base()]);
    const user = userEvent.setup();
    render(<TaskEditor taskId="t1" variant="dialog" onClose={() => undefined} />);
    await user.clear(screen.getByLabelText('Tên việc'));
    expect(screen.getByRole('alert')).toHaveTextContent('Hãy đặt tên');
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Giờ kết thúc'), { target: { value: '10:03' } });
    expect(screen.getAllByRole('alert').length).toBeGreaterThanOrEqual(2);
    expect(useStore.getState().history).toHaveLength(0);
  });

  it('trùng giờ chỉ cảnh báo (gồm cả buổi lặp chưa materialize từ taskSeries), vẫn lưu được', async () => {
    const series: TaskSeries = {
      id: 'rp-eng',
      title: 'Luyện nghe',
      labelId: 'hoc',
      duration: 60,
      start: 900,
      firstDate: '2026-12-01',
      cadence: 'daily',
      skipped: [],
    };
    load([base(), base({ id: 't2', title: 'Họp nhóm', start: 840, duration: 60 })], { taskSeries: [series] });
    const user = userEvent.setup();
    render(<TaskEditor taskId="t1" variant="dialog" onClose={() => undefined} />);
    fireEvent.change(screen.getByLabelText('Giờ bắt đầu'), { target: { value: '14:15' } });
    expect(screen.getByText(/Trùng giờ với “Họp nhóm”/)).toBeInTheDocument();

    // dời sang ngày tương lai chỉ có chuỗi lặp chưa materialize
    fireEvent.change(screen.getByLabelText('Ngày làm'), { target: { value: '2026-12-15' } });
    fireEvent.change(screen.getByLabelText('Giờ bắt đầu'), { target: { value: '15:15' } });
    expect(screen.getByText(/Trùng giờ với “Luyện nghe”/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(taskOf()).toMatchObject({ date: '2026-12-15', start: 915 });
  });

  it('Esc đóng hộp thoại mà không lưu', async () => {
    load([base()]);
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<TaskEditor taskId="t1" variant="dialog" onClose={onClose} />);
    await user.type(screen.getByLabelText('Tên việc'), 'x');
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
    expect(taskOf().title).toBe('Soạn slide');
  });
});

describe('TaskEditor: buổi của việc lặp', () => {
  const series: TaskSeries = { id: 'rp1', title: 'Chạy bộ', labelId: 'sk', duration: 30, start: 420, firstDate: '2026-12-01', cadence: 'daily', skipped: [] };
  const setup = () => {
    const a = occurrence(series, '2026-12-02');
    const b = occurrence(series, '2026-12-03');
    load([a, b], { taskSeries: [series] });
    return { a, b };
  };

  it('chỉ đổi riêng buổi này, chuỗi và buổi khác giữ nguyên, kèm gợi ý', async () => {
    const { a, b } = setup();
    const user = userEvent.setup();
    render(<TaskEditor taskId={a.id} variant="dialog" onClose={() => undefined} />);
    expect(screen.getByRole('note')).toHaveTextContent('chỉ áp dụng cho buổi này');
    expect(screen.queryByRole('button', { name: 'Đưa về Hộp việc' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Ngày làm'), { target: { value: '2026-12-02' } });
    fireEvent.change(screen.getByLabelText('Giờ bắt đầu'), { target: { value: '18:30' } });
    const title = screen.getByLabelText('Tên việc');
    await user.clear(title);
    await user.type(title, 'Chạy bộ ở hồ');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));

    const data = useStore.getState().data;
    expect(data.tasks.find((t) => t.id === a.id)).toMatchObject({ title: 'Chạy bộ ở hồ', start: 1110, repeatSeriesId: 'rp1', repeatOn: '2026-12-02' });
    expect(data.tasks.find((t) => t.id === b.id)).toEqual(b);
    expect(data.taskSeries).toEqual([series]);
    expect(useStore.getState().history).toHaveLength(1);
  });

  it('đổi tên, thời lượng, nhãn mới hỏi phạm vi; mặc định chỉ buổi này', async () => {
    const { a, b } = setup();
    const user = userEvent.setup();
    render(<TaskEditor taskId={a.id} variant="dialog" onClose={() => undefined} />);
    expect(screen.queryByRole('group', { name: 'Áp tên, thời lượng, nhãn cho' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Giờ bắt đầu'), { target: { value: '18:30' } });
    expect(screen.queryByRole('group', { name: 'Áp tên, thời lượng, nhãn cho' })).toBeNull(); // giờ luôn chỉ cho buổi này
    await user.click(screen.getByRole('button', { name: '45p' }));
    expect(screen.getByRole('radio', { name: 'Chỉ buổi này' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    const data = useStore.getState().data;
    expect(data.tasks.find((t) => t.id === a.id)).toMatchObject({ duration: 45, start: 1110 });
    expect(data.tasks.find((t) => t.id === b.id)).toEqual(b);
    expect(data.taskSeries).toEqual([series]);
  });

  it('“Buổi này và các buổi sau” đổi cả chuỗi từ buổi này, buổi trước giữ nguyên, một lần hoàn tác', async () => {
    const { a, b } = setup();
    const before = useStore.getState().data;
    const user = userEvent.setup();
    render(<TaskEditor taskId={b.id} variant="sheet" onClose={() => undefined} />);
    await user.click(screen.getByRole('button', { name: '45p' }));
    const title = screen.getByLabelText('Tên việc');
    await user.clear(title);
    await user.type(title, 'Chạy bộ ở hồ');
    fireEvent.change(screen.getByLabelText('Giờ bắt đầu'), { target: { value: '07:30' } });
    await user.click(screen.getByRole('radio', { name: 'Buổi này và các buổi sau' }));
    expect(screen.getByText('Buổi đã sửa riêng hoặc đã xong giữ nguyên.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lưu' }));

    const data = useStore.getState().data;
    const [closed, branch] = data.taskSeries!;
    expect(closed).toEqual({ ...series, until: '2026-12-02' });
    expect(branch).toMatchObject({ firstDate: '2026-12-03', duration: 45, title: 'Chạy bộ ở hồ', start: 420, cadence: 'daily' });
    expect(data.tasks.find((t) => t.id === a.id)).toEqual(a);
    // buổi này: giá trị của chuỗi mới cộng giờ riêng của nó; các buổi sau theo chuỗi mới
    expect(data.tasks.find((t) => t.repeatSeriesId === branch.id && t.repeatOn === '2026-12-03'))
      .toMatchObject({ duration: 45, title: 'Chạy bộ ở hồ', start: 450 });
    expect(data.tasks.find((t) => t.repeatSeriesId === branch.id && t.repeatOn === '2026-12-04'))
      .toMatchObject({ duration: 45, title: 'Chạy bộ ở hồ', start: 420 });
    expect(useStore.getState().toast?.message).toBe('Đã lưu “Chạy bộ ở hồ” cho buổi này và các buổi sau');
    expect(useStore.getState().history).toHaveLength(1);
    act(() => useStore.getState().undo());
    expect(useStore.getState().data).toEqual(before);
  });

  it('buổi sửa riêng nằm sau ngày kết thúc của chuỗi: không hỏi phạm vi vì chuỗi không còn buổi sau', async () => {
    const { b } = setup();
    act(() => useStore.setState((st) => ({ data: { ...st.data, taskSeries: st.data.taskSeries!.map((x) => ({ ...x, until: '2026-12-02' })) } })));
    const user = userEvent.setup();
    render(<TaskEditor taskId={b.id} variant="dialog" onClose={() => undefined} />);
    await user.click(screen.getByRole('button', { name: '45p' }));
    expect(screen.queryByRole('group', { name: 'Áp tên, thời lượng, nhãn cho' })).toBeNull();
  });

  it('không cho bỏ ngày của buổi thuộc chuỗi lặp đang chạy', () => {
    const { a } = setup();
    const r = evaluateDraft(a, { ...draftFromTask(a), date: '', time: '' }, true);
    expect(r.errors.date).toMatch(/Buổi lặp/);
  });

  it('cho phép Dừng lặp ngay trong trình sửa việc (kể cả việc lặp chưa gán giờ) và hoàn tác được', async () => {
    const untimedSeries: TaskSeries = { ...series, id: 'rp-untimed', start: undefined };
    const occ = occurrence(untimedSeries, '2026-12-02');
    load([occ], { taskSeries: [untimedSeries] });
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<TaskEditor taskId={occ.id} variant="dialog" onClose={onClose} />);

    await user.click(screen.getByRole('button', { name: 'Dừng lặp' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(useStore.getState().data.taskSeries).toEqual([]);

    act(() => {
      useStore.getState().undo();
    });
    expect(useStore.getState().data.taskSeries).toEqual([untimedSeries]);
  });

  it('buổi của chuỗi lặp đã Dừng lặp được sửa và bỏ ngày bình thường', async () => {
    const stopped = occurrence(series, '2026-12-02');
    load([stopped], { taskSeries: [] });
    const user = userEvent.setup();
    render(<TaskEditor taskId={stopped.id} variant="dialog" onClose={() => undefined} />);

    expect(screen.queryByRole('note')).toBeNull();
    fireEvent.change(screen.getByLabelText('Ngày làm'), { target: { value: '' } });
    await user.click(screen.getByRole('button', { name: 'Lưu' }));

    const saved = taskOf(stopped.id);
    expect(saved.status).toBe('inbox');
    expect(saved.date).toBeUndefined();
    expect(saved.start).toBeUndefined();
  });
});

describe('TaskEditor (bảng trượt)', () => {
  it('mở thành hộp thoại có tên Sửa việc, focus vào ô tên và lưu được', async () => {
    load([base()]);
    const user = userEvent.setup();
    render(<TaskEditor taskId="t1" variant="sheet" onClose={() => undefined} />);
    expect(screen.getByRole('dialog', { name: 'Sửa việc' })).toBeInTheDocument();
    const title = screen.getByLabelText('Tên việc');
    expect(title).toHaveFocus();
    await user.type(title, ' nữa');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(taskOf().title).toBe('Soạn slide nữa');
  });

  it('chế độ embedded bên trong BottomSheet tự focus ô tên, lưu và đóng gọn', async () => {
    load([base()]);
    const onClose = vi.fn();
    const onSaved = vi.fn();
    const user = userEvent.setup();
    render(
      <BottomSheet open onClose={onClose} label="Sửa việc" tall>
        <TaskEditor taskId="t1" variant="sheet" embedded onClose={onClose} onSaved={onSaved} />
      </BottomSheet>,
    );

    const title = screen.getByLabelText('Tên việc');
    await waitFor(() => expect(title).toHaveFocus());
    await user.type(title, ' mobile');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));

    expect(taskOf().title).toBe('Soạn slide mobile');
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('TaskEditor: điểm gắn trên Lịch và Hộp việc', () => {
  it('trên Lịch: focus khối việc bằng Tab rồi bấm E mở đúng trình sửa việc đó', async () => {
    const td = today();
    load([base({ id: 't-cal', title: 'Đọc tài liệu', date: td, start: 600, duration: 60 })]);
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/lich']}>
        <LichPage />
      </MemoryRouter>,
    );

    // khối trên lưới (dòng "Tiếp theo …" cũng là nút cùng tên khi chạy trước 10:00)
    const ev = screen.getAllByRole('button', { name: /Đọc tài liệu/ }).find((b) => b.closest('.ev'))!;
    ev.focus();
    expect(ev).toHaveFocus();
    await user.keyboard('e');

    const dlg = screen.getByRole('dialog', { name: 'Sửa việc' });
    expect((within(dlg).getByLabelText('Tên việc') as HTMLInputElement).value).toBe('Đọc tài liệu');

    await user.click(within(dlg).getByRole('button', { name: 'Hủy' }));
    // bấm đúp tay nắm đổi thời lượng .rz không mở nhầm trình sửa
    const rz = ev.querySelector('.rz') as HTMLElement;
    await user.dblClick(rz);
    expect(screen.queryByRole('dialog', { name: 'Sửa việc' })).toBeNull();
  });

  it('trên Lịch chế độ Tháng và Khay: bấm dòng lịch hoặc nút Sửa mở trình sửa việc', async () => {
    const td = today();
    load([
      base({ id: 't-m', title: 'Họp tổng kết', date: td, start: 600, duration: 60 }),
      base({ id: 't-loose', title: 'Gọi điện xác nhận', status: 'scheduled', date: td, start: undefined }),
    ]);
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/lich?v=m']}>
        <LichPage />
      </MemoryRouter>,
    );

    // Lịch mới: ô ngày ở Tháng mở ngày đó; bấm khối mở chi tiết, "Sửa chi tiết" mở trình sửa; khay mở bằng nút Chưa xếp giờ
    await user.click(screen.getByRole('button', { name: /Mở ngày .*hôm nay/ }));
    await user.click(screen.getAllByRole('button', { name: /Họp tổng kết/ }).find((b) => b.closest('.ev'))!);
    await user.click(screen.getByRole('button', { name: 'Sửa chi tiết' }));
    expect(screen.getByRole('dialog', { name: 'Sửa việc' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hủy' }));

    await user.click(screen.getByRole('button', { name: /^Chưa xếp giờ/ }));
    await user.click(screen.getByRole('button', { name: 'Sửa “Gọi điện xác nhận”' }));
    const dlg = screen.getByRole('dialog', { name: 'Sửa việc' });
    expect((within(dlg).getByLabelText('Tên việc') as HTMLInputElement).value).toBe('Gọi điện xác nhận');
  });

  it('trên Hộp việc chế độ Bảng: mở sửa được việc ở cột Để sau qua nút Sửa hoặc bấm đúp', async () => {
    load([base({ id: 't-later', title: 'Dọn kho ảnh', status: 'later', date: undefined, start: undefined })]);
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/hop-viec?y=c']}>
        <InboxPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: 'Sửa “Dọn kho ảnh”' }));
    const dlg = screen.getByRole('dialog', { name: 'Sửa việc' });
    expect((within(dlg).getByLabelText('Tên việc') as HTMLInputElement).value).toBe('Dọn kho ảnh');
    expect(within(dlg).getByRole('checkbox', { name: /Để sau/ })).toBeChecked();

    await user.click(within(dlg).getByRole('button', { name: 'Hủy' }));
    expect(screen.queryByRole('dialog', { name: 'Sửa việc' })).toBeNull();

    await user.dblClick(screen.getByText('Dọn kho ảnh'));
    expect(screen.getByRole('dialog', { name: 'Sửa việc' })).toBeInTheDocument();
  });
});
