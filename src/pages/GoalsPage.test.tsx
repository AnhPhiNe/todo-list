import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { addMonthsKeepDay, goalTaskDone, indexTasks } from '../lib/goals';
import { today } from '../lib/time';
import { useStore } from '../store/store';
import { GoalsPage } from './GoalsPage';

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/muc-tieu?t=915');
  useStore.getState().resetDemo();
});

const view = () =>
  render(
    <MemoryRouter initialEntries={['/muc-tieu']}>
      <GoalsPage />
    </MemoryRouter>,
  );
const data = () => useStore.getState().data;
const openNew = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Mục tiêu mới' }));
  return screen.getByRole('dialog', { name: 'Mục tiêu mới' });
};
const detail = () => screen.getByRole('region', { name: 'Chi tiết mục tiêu' });

describe('Trang Mục tiêu (mockup v2)', () => {
  it('danh sách: tên, phần trăm; chi tiết có một dòng tình hình, tiến độ và việc Kế tiếp', () => {
    view();
    expect(screen.getByRole('button', { name: /^Đạt TOEIC 750/ })).toBeInTheDocument();
    const d = detail();
    expect(within(d).getByRole('heading', { name: 'Đạt TOEIC 750' })).toBeInTheDocument();
    expect(within(d).getByText(/^còn \d+ ngày$/)).toBeInTheDocument();
    expect(within(d).getByRole('progressbar', { name: 'Tiến độ mục tiêu' })).toBeInTheDocument();
    expect(within(d).getByText('Kế tiếp')).toBeInTheDocument();
    expect(within(d).getAllByRole('button', { name: 'Tập trung' }).length).toBeGreaterThan(0);
    expect(within(d).getAllByRole('button', { name: /^(Xếp giờ|Đổi giờ|Xếp lịch)/ }).length).toBeGreaterThan(0);
  });

  it('chặng là dòng gập mở; đầu chặng chỉ hiện số việc hoặc dấu xong', () => {
    view();
    const header = screen.getByRole('button', { name: /^Luyện 8 đề Listening/ });
    expect(header).toHaveAttribute('aria-expanded', 'true');
    expect(header).toHaveTextContent('3/8');
    fireEvent.click(header);
    expect(header).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(header);
    expect(header).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: /^Nắm chắc ngữ pháp nền/ })).toHaveAccessibleName(/Đã xong/);
  });

  it('thêm việc vào chặng và đánh dấu xong bước tiếp theo', () => {
    view();
    const g = data().goals[0];
    const before = g.milestones.reduce((a, m) => a + m.tasks.length, 0);
    fireEvent.click(screen.getByRole('button', { name: 'Thêm việc' }));
    const input = screen.getByLabelText('Thêm việc');
    fireEvent.change(input, { target: { value: 'Việc mới' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(data().goals[0].milestones.reduce((a, m) => a + m.tasks.length, 0)).toBe(before + 1);
    fireEvent.click(within(detail()).getAllByRole('button', { name: /^Đánh dấu xong Đề 4/ })[0]);
    const ms = data().goals[0].milestones[1];
    const idx = indexTasks(data().tasks);
    expect(goalTaskDone(ms.tasks.find((t) => t.title === 'Đề 4')!, idx)).toBe(true);
  });

  it('chạm tên một việc mở menu: sửa tên, xếp lịch hôm nay, gỡ khỏi Lịch, xóa', () => {
    view();
    fireEvent.click(within(detail()).getByRole('button', { name: /^Việc Đề 5/ }));
    let dlg = screen.getByRole('dialog', { name: 'Sửa việc' });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Xếp vào Lịch' }));
    dlg = screen.getByRole('dialog', { name: 'Xếp vào Lịch' });
    expect(within(dlg).getByRole('button', { name: 'Hôm nay' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(within(dlg).getByLabelText('Giờ bắt đầu'), { target: { value: '10:00' } });
    fireEvent.change(within(dlg).getByLabelText('Giờ kết thúc'), { target: { value: '11:00' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Xếp lúc 10:00' }));
    const t = data().tasks.find((x) => x.title === 'Đề 5' && x.date === today());
    expect(t).toBeTruthy();
    expect(t!.duration).toBe(60);
    fireEvent.click(within(detail()).getByRole('button', { name: /^Việc Đề 5/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Đổi lịch hoặc gỡ khỏi Lịch' }));
    fireEvent.click(screen.getByRole('button', { name: 'Gỡ khỏi Lịch' }));
    expect(data().tasks.find((x) => x.id === t!.id)).toBeUndefined();

    fireEvent.click(within(detail()).getByRole('button', { name: /^Việc Đề 5/ }));
    fireEvent.change(screen.getByLabelText('Tên việc'), { target: { value: 'Đề 5 đã sửa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(data().goals[0].milestones[1].tasks.some((x) => x.title === 'Đề 5 đã sửa')).toBe(true);

    fireEvent.click(within(detail()).getByRole('button', { name: /^Việc Đề 5 đã sửa/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Xóa việc' }));
    expect(data().goals[0].milestones[1].tasks.some((x) => x.title === 'Đề 5 đã sửa')).toBe(false);
  });

  it('thêm việc gõ kèm thời lượng; menu Sửa việc đặt/bỏ thời lượng; không đoán 45 phút', () => {
    view();
    const ms = data().goals[0].milestones[1];
    fireEvent.click(within(detail()).getAllByRole('button', { name: 'Thêm việc' })[0]);
    const input = screen.getByLabelText('Thêm việc');
    fireEvent.change(input, { target: { value: 'Đề 9 2 giờ' } });
    const durs = screen.getByRole('group', { name: 'Thời lượng (không bắt buộc)' });
    expect(within(durs).getByRole('button', { name: '2 giờ' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(input, { key: 'Enter' });
    const added = data().goals[0].milestones.flatMap((m) => m.tasks).find((x) => x.title === 'Đề 9');
    expect(added?.duration).toBe(120);
    // chọn chip thời lượng rồi gõ tên: việc nhận thời lượng của chip
    fireEvent.click(within(durs).getByRole('button', { name: '30 phút' }));
    fireEvent.change(input, { target: { value: 'Đề 11' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(data().goals[0].milestones.flatMap((m) => m.tasks).find((x) => x.title === 'Đề 11')?.duration).toBe(30);
    void ms;
    fireEvent.click(within(detail()).getByRole('button', { name: /^Việc Đề 9/ }));
    const dlg = screen.getByRole('dialog', { name: 'Sửa việc' });
    fireEvent.click(within(dlg).getByRole('button', { name: '30p' }));
    expect(data().goals[0].milestones.flatMap((m) => m.tasks).find((x) => x.title === 'Đề 9')?.duration).toBe(30);
    fireEvent.click(within(dlg).getByRole('button', { name: '30p' }));
    expect(data().goals[0].milestones.flatMap((m) => m.tasks).find((x) => x.title === 'Đề 9')?.duration).toBeUndefined();
  });

  it('thêm chặng mới', () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm chặng' }));
    const input = screen.getByLabelText('Tên chặng mới');
    fireEvent.change(input, { target: { value: 'Chặng cuối' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(data().goals[0].milestones.at(-1)?.title).toBe('Chặng cuối');
  });

  it('việc đã xong gom một dòng, chạm mới mở', () => {
    view();
    const d = detail();
    const so = () => within(d).queryAllByRole('button', { name: /^Bỏ đánh dấu xong/ }).length;
    expect(so()).toBe(0);
    fireEvent.click(within(d).getByRole('button', { name: 'Xem 3 việc đã xong' }));
    expect(so()).toBe(3);
  });

  const moSua = () => {
    fireEvent.click(screen.getByRole('button', { name: /^Sửa mục tiêu / }));
    return screen.getByRole('dialog', { name: 'Sửa mục tiêu' });
  };

  it('cột phụ chỉ có tuần này và thói quen đi cùng; gắn thói quen nằm trong Sửa', () => {
    view();
    expect(within(detail()).getByText(/Tuần này đã tập trung/)).toBeInTheDocument();
    const d = moSua();
    fireEvent.click(within(d).getByRole('button', { name: /^Thói quen đi cùng/ }));
    fireEvent.click(within(d).getByRole('button', { name: 'Thêm thói quen' }));
    expect(within(d).getByRole('group', { name: 'Cách thêm thói quen' }) || within(d).getByLabelText('Tên thói quen mới')).toBeTruthy();
  });

  it('thói quen đi cùng: tạo mới gắn sẵn rồi bỏ gắn', () => {
    view();
    const d = moSua();
    const g = data().goals[0];
    fireEvent.click(within(d).getByRole('button', { name: /^Thói quen đi cùng/ }));
    fireEvent.click(within(d).getByRole('button', { name: 'Thêm thói quen' }));
    fireEvent.click(within(d).getByRole('button', { name: 'Tạo mới' }));
    fireEvent.change(within(d).getByLabelText('Tên thói quen mới'), { target: { value: 'Luyện nghe 20 phút' } });
    fireEvent.click(within(d).getByRole('button', { name: 'Thêm' }));
    const h = data().habits.find((x) => x.name === 'Luyện nghe 20 phút');
    expect(h?.goalId).toBe(g.id);
    fireEvent.click(within(d).getByRole('button', { name: 'Bỏ gắn Luyện nghe 20 phút' }));
    expect(data().habits.find((x) => x.name === 'Luyện nghe 20 phút')?.goalId).toBeUndefined();
  });

  it('hoàn thành, mở lại và xóa mục tiêu (xác nhận, Hoàn tác được)', () => {
    view();
    const id = data().goals[0].id;
    fireEvent.click(within(moSua()).getByRole('button', { name: 'Hoàn thành mục tiêu' }));
    expect(data().goals.find((x) => x.id === id)?.done).toBe(true);
    fireEvent.click(within(detail()).getByRole('button', { name: 'Mở lại mục tiêu' }));
    expect(data().goals.find((x) => x.id === id)?.done).toBeFalsy();

    const n = data().goals.length;
    const f = moSua();
    fireEvent.click(within(f).getByRole('button', { name: 'Xóa mục tiêu' }));
    expect(data().goals).toHaveLength(n);
    fireEvent.click(within(within(f).getByRole('alertdialog')).getByRole('button', { name: 'Giữ lại' }));
    fireEvent.click(within(f).getByRole('button', { name: 'Xóa mục tiêu' }));
    fireEvent.click(within(within(f).getByRole('alertdialog')).getByRole('button', { name: 'Xóa mục tiêu' }));
    expect(data().goals).toHaveLength(n - 1);
    act(() => useStore.getState().undo());
    expect(data().goals).toHaveLength(n);
  });
});

it('xóa mục tiêu ngay ở trang chi tiết: hỏi lại, xóa, hoàn tác được', () => {
  view();
  const g = data().goals[0];
  const n = data().goals.length;
  const d = screen.getByRole('region', { name: 'Chi tiết mục tiêu' });
  fireEvent.click(within(d).getByRole('button', { name: `Xóa mục tiêu ${g.title}` }));
  expect(data().goals).toHaveLength(n);
  // hỏi lại nhận focus ở nút an toàn, Esc là giữ lại
  expect(within(within(d).getByRole('alertdialog')).getByRole('button', { name: 'Giữ lại' })).toHaveFocus();
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(within(d).queryByRole('alertdialog')).toBeNull();
  fireEvent.click(within(d).getByRole('button', { name: `Xóa mục tiêu ${g.title}` }));
  fireEvent.click(within(within(d).getByRole('alertdialog')).getByRole('button', { name: 'Xóa mục tiêu' }));
  expect(data().goals.some((x) => x.id === g.id)).toBe(false);
  act(() => useStore.getState().undo());
  expect(data().goals).toHaveLength(n);
});

describe('Form Mục tiêu', () => {
  it('có Tên, Hạn, Các chặng, Nhãn; Thêm chi tiết gập sẵn; tạo được chỉ với Tên', () => {
    view();
    const dlg = openNew();
    expect(within(dlg).getByLabelText('Tên mục tiêu')).toBeInTheDocument();
    const due = within(dlg).getByRole('group', { name: 'Hạn chót' });
    expect(within(due).getByRole('button', { name: '3 tháng' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(dlg).getByRole('radiogroup', { name: 'Nhãn' })).toBeInTheDocument();
    expect(within(dlg).queryByLabelText('Đạt được khi')).toBeNull();
    fireEvent.click(within(dlg).getByRole('button', { name: 'Đặt tên trước' }));
    expect(within(dlg).getByLabelText('Tên mục tiêu')).toHaveFocus();
    fireEvent.change(within(dlg).getByLabelText('Tên mục tiêu'), { target: { value: 'Học đàn' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Tạo mục tiêu' }));
    const g = data().goals.find((x) => x.title === 'Học đàn')!;
    expect(g.due).toBe(addMonthsKeepDay(today(), 3));
    expect(g.hours).toBe(3);
  });

  it('đổi hạn 6 tháng, giờ mỗi tuần, đích, lý do và chia chặng ban đầu', () => {
    view();
    const dlg = openNew();
    fireEvent.change(within(dlg).getByLabelText('Tên mục tiêu'), { target: { value: 'Đạt TOEIC 900+' } });
    fireEvent.click(within(within(dlg).getByRole('group', { name: 'Hạn chót' })).getByRole('button', { name: '6 tháng' }));
    const them = within(dlg).getByLabelText('Thêm chặng');
    fireEvent.change(them, { target: { value: 'Ôn ngữ pháp' } });
    fireEvent.keyDown(them, { key: 'Enter' });
    expect(within(dlg).getByLabelText('Chặng 1')).toHaveValue('Ôn ngữ pháp');
    // chặng đang gõ dở vẫn được giữ khi rời ô
    fireEvent.change(them, { target: { value: 'Luyện đề' } });
    fireEvent.blur(them);
    fireEvent.click(within(dlg).getByRole('button', { name: /^Thêm chi tiết/ }));
    fireEvent.change(within(dlg).getByLabelText('Giờ mỗi tuần'), { target: { value: '6' } });
    fireEvent.change(within(dlg).getByLabelText('Đạt được khi'), { target: { value: '900 điểm' } });
    fireEvent.change(within(dlg).getByLabelText('Lý do'), { target: { value: 'Đi làm' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Tạo mục tiêu' }));
    const g = data().goals.find((x) => x.title === 'Đạt TOEIC 900+')!;
    expect(g).toMatchObject({ hours: 6, doneWhen: '900 điểm', why: 'Đi làm', due: addMonthsKeepDay(today(), 6) });
    expect(g.milestones.map((m) => m.title)).toEqual(['Ôn ngữ pháp', 'Luyện đề']);
  });

  it('ví dụ điền sẵn tên, đích, hạn; ẩn khi đã có chữ', () => {
    view();
    const dlg = openNew();
    fireEvent.click(within(within(dlg).getByRole('group', { name: 'Ví dụ' })).getByRole('button', { name: 'Đọc sách trong 6 tháng' }));
    expect(within(dlg).getByLabelText('Tên mục tiêu')).toHaveValue('Đọc sách trong 6 tháng');
    expect(within(within(dlg).getByRole('group', { name: 'Hạn chót' })).getByRole('button', { name: '6 tháng' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(dlg).queryByRole('group', { name: 'Ví dụ' })).toBeNull();
    fireEvent.click(within(dlg).getByRole('button', { name: 'Tạo mục tiêu' }));
    expect(data().goals.find((x) => x.title === 'Đọc sách')).toMatchObject({ due: addMonthsKeepDay(today(), 6), doneWhen: 'Đọc xong 6 cuốn' });
  });

  it('sửa: giữ chặng và việc, đổi tên chặng/thứ tự/xóa ngay trong mục Các chặng, xóa mục tiêu có xác nhận', () => {
    view();
    const g0 = data().goals[0];
    fireEvent.click(screen.getByRole('button', { name: `Sửa mục tiêu ${g0.title}` }));
    const dlg = screen.getByRole('dialog', { name: 'Sửa mục tiêu' });
    fireEvent.change(within(dlg).getByLabelText('Tên mục tiêu'), { target: { value: 'TOEIC 800' } });
    fireEvent.click(within(dlg).getByRole('button', { name: /^Các chặng/ }));
    const second = g0.milestones[1];
    fireEvent.click(within(dlg).getByRole('button', { name: `Đổi chỗ hoặc xóa chặng ${second.title}` }));
    fireEvent.click(within(dlg).getByRole('button', { name: `Đẩy chặng ${second.title} lên trên` }));
    expect(data().goals[0].milestones[0].id).toBe(second.id);
    const inp = within(dlg).getByLabelText('Tên chặng 1');
    fireEvent.change(inp, { target: { value: 'Chặng đổi tên' } });
    fireEvent.blur(inp);
    expect(data().goals[0].milestones[0].title).toBe('Chặng đổi tên');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Lưu' }));
    expect(data().goals[0].title).toBe('TOEIC 800');
    expect(data().goals[0].milestones.length).toBe(g0.milestones.length);
  });
});
