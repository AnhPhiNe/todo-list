import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { addMonthsKeepDay } from '../lib/goals';
import { today } from '../lib/time';
import { useStore } from '../store/store';
import { GoalsPage } from './GoalsPage';

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/muc-tieu?t=915');
  useStore.getState().resetDemo();
});

describe('GoalsPage', () => {
  it('cho phép thu gọn và mở lại chặng đang làm hiện tại', () => {
    render(
      <MemoryRouter initialEntries={['/muc-tieu']}>
        <GoalsPage />
      </MemoryRouter>,
    );

    const header = screen.getByRole('button', { name: /^Luyện 8 đề Listening/i });
    expect(header).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByPlaceholderText('Thêm việc…')).toBeInTheDocument();

    fireEvent.click(header);
    expect(header).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByPlaceholderText('Thêm việc…')).not.toBeInTheDocument();
    // mỗi chặng ghi rõ trạng thái bằng chữ, kể cả khi thu gọn
    expect(screen.getByText('Đang làm')).toBeInTheDocument();
    expect(screen.getAllByText('Sắp tới').length).toBeGreaterThan(0);

    fireEvent.click(header);
    expect(header).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByPlaceholderText('Thêm việc…')).toBeInTheDocument();
  });
});

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/muc-tieu']}>
      <GoalsPage />
    </MemoryRouter>,
  );
const data = () => useStore.getState().data;

describe('GoalsPage · form Mục tiêu mới gọn', () => {
  const openNew = () => {
    fireEvent.click(screen.getByTitle('Thêm mục tiêu (phím N)'));
    return screen.getByRole('dialog', { name: 'Mục tiêu mới' });
  };

  it('chỉ hiện Tên, Đích cụ thể (không bắt buộc), Hạn chót; phần chi tiết thu gọn sẵn và tạo được ngay chỉ với Tên', () => {
    renderPage();
    const dlg = openNew();
    expect(within(dlg).getByLabelText('Tên mục tiêu')).toBeInTheDocument();
    expect(within(dlg).getByLabelText('Đích cụ thể')).toBeInTheDocument();
    expect(within(dlg).getByText('Hạn chót')).toBeInTheDocument();
    expect(within(dlg).queryByText('Mỗi tuần')).toBeNull();
    expect(within(dlg).queryByLabelText('Lý do')).toBeNull();
    const more = within(dlg).getByRole('button', { name: /Thêm chi tiết/ });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(more).toHaveTextContent('3 giờ/tuần · Học tập');

    fireEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(within(dlg).getByText('Mỗi tuần')).toBeInTheDocument();
    expect(within(dlg).getByLabelText('Lý do')).toBeInTheDocument();
    expect(more).not.toHaveTextContent('giờ/tuần');
  });

  it('bấm ví dụ điền tên, đích, hạn, giờ và nhãn hợp; con trỏ về cuối ô Tên; ví dụ ẩn khi form đã có chữ', () => {
    renderPage();
    const dlg = openNew();
    fireEvent.click(within(dlg).getByRole('button', { name: 'Chạy bộ' }));
    const name = within(dlg).getByLabelText('Tên mục tiêu') as HTMLInputElement;
    expect(name.value).toBe('Chạy bộ');
    expect(within(dlg).getByLabelText('Đích cụ thể')).toHaveValue('Chạy liền 5 km');
    expect(document.activeElement).toBe(name);
    expect(name.selectionStart).toBe('Chạy bộ'.length);
    expect(within(dlg).getByRole('button', { name: /Thêm chi tiết/ })).toHaveTextContent('3 giờ/tuần · Thể thao');
    expect(within(dlg).queryByRole('group', { name: 'Ví dụ mục tiêu' })).toBeNull();

    const n = data().goals.length;
    fireEvent.click(within(dlg).getByRole('button', { name: 'Tạo mục tiêu' }));
    expect(data().goals).toHaveLength(n + 1);
    expect(data().goals[0]).toMatchObject({ title: 'Chạy bộ', doneWhen: 'Chạy liền 5 km', hours: 3, labelId: 'sk', due: addMonthsKeepDay(today(), 2) });
    expect(data().goals[0].milestones).toHaveLength(0);
  });

  it('tạo mục tiêu không cần Đích cụ thể, hỗ trợ chia chặng ban đầu và giữ mặc định 3 giờ/tuần', () => {
    renderPage();
    const dlg = openNew();
    fireEvent.change(within(dlg).getByLabelText('Tên mục tiêu'), { target: { value: 'TOEIC 900+' } });
    expect(within(dlg).getByRole('button', { name: 'Tạo mục tiêu' })).toBeEnabled();
    fireEvent.click(within(dlg).getByRole('button', { name: /Chia chặng ban đầu/ }));
    fireEvent.change(within(dlg).getByLabelText('Chặng 1'), { target: { value: 'Ôn ngữ pháp' } });
    fireEvent.change(within(dlg).getByLabelText('Chặng 2'), { target: { value: 'Luyện 10 đề ETS' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Tạo mục tiêu' }));
    expect(data().goals[0]).toMatchObject({ title: 'TOEIC 900+', hours: 3, labelId: 'hoc', due: addMonthsKeepDay(today(), 3) });
    expect(data().goals[0].doneWhen).toBeUndefined();
    expect(data().goals[0].milestones.map((m) => m.title)).toEqual(['Ôn ngữ pháp', 'Luyện 10 đề ETS']);
  });

  it('xóa mục tiêu trên Desktop phải qua bước xác nhận 2 lớp', () => {
    renderPage();
    const n = data().goals.length;
    fireEvent.click(screen.getByRole('button', { name: 'Sửa' }));
    const dlg = screen.getByRole('dialog', { name: 'Sửa mục tiêu' });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Xóa' }));
    expect(data().goals).toHaveLength(n);
    const confirm = within(dlg).getByRole('alertdialog', { name: 'Xác nhận xóa mục tiêu' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Xóa mục tiêu' }));
    expect(data().goals).toHaveLength(n - 1);
  });

  it('sửa mục tiêu có giá trị khác mặc định thì phần chi tiết tự mở', () => {
    renderPage();
    // mục tiêu mẫu đầu tiên đặt 4 giờ mỗi tuần
    fireEvent.click(screen.getByRole('button', { name: 'Sửa' }));
    const dlg = screen.getByRole('dialog', { name: 'Sửa mục tiêu' });
    expect(within(dlg).getByRole('button', { name: /Thêm chi tiết/ })).toHaveAttribute('aria-expanded', 'true');
    expect(within(dlg).queryByRole('group', { name: 'Ví dụ mục tiêu' })).toBeNull();
  });
});

describe('GoalsPage · thói quen giúp đạt mục tiêu', () => {
  it('gắn thói quen có sẵn, thấy tiến độ tuần, bỏ gắn, tạo thói quen mới gắn sẵn', () => {
    renderPage();
    const g = data().goals[0];
    expect(screen.getByText('Thói quen đi kèm')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Thêm' }));
    const pick = screen.getByRole('group', { name: 'Chọn thói quen để gắn' });
    fireEvent.click(within(pick).getByRole('button', { name: /Thể dục/ }));
    const h2 = data().habits.find((h) => h.name === 'Thể dục')!;
    expect(h2.goalId).toBe(g.id);
    expect(screen.getByText(new RegExp(`/${h2.perWeek} buổi tuần này`))).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Bỏ gắn Thể dục' }));
    expect(data().habits.find((h) => h.name === 'Thể dục')?.goalId).toBeUndefined();

    fireEvent.click(screen.getByRole('button', { name: 'Thêm' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Tạo mới' }));
    const input = screen.getByLabelText('Tên thói quen mới');
    fireEvent.change(input, { target: { value: 'Luyện nghe 20 phút' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(data().habits.at(-1)).toMatchObject({ name: 'Luyện nghe 20 phút', perWeek: 3, labelId: g.labelId, goalId: g.id });
    expect(screen.getByText('Luyện nghe 20 phút')).toBeInTheDocument();
  });

  it('thói quen đang ở mục tiêu khác: bộ chọn ghi rõ và gắn vào đây là chuyển sang', () => {
    const [g1, g2] = data().goals;
    useStore.setState((s) => ({ data: { ...s.data, habits: s.data.habits.map((h) => (h.name === 'Thể dục' ? { ...h, goalId: g2.id } : h)) } }));
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm' }));
    const opt = within(screen.getByRole('group', { name: 'Chọn thói quen để gắn' })).getByRole('button', { name: /Thể dục/ });
    expect(opt).toHaveTextContent(`đang ở “${g2.title}”`);
    fireEvent.click(opt);
    expect(data().habits.find((h) => h.name === 'Thể dục')?.goalId).toBe(g1.id);
  });
});

describe('GoalsPage · các chặng & CRUD trực tiếp', () => {
  it('hiện đủ các chặng, sửa/đổi thứ tự/xóa chặng, ẩn thanh chọn khi chỉ có 1 mục tiêu', () => {
    renderPage();
    const g = data().goals[0];
    expect(screen.getByText(g.milestones[0].title, { selector: '.sn' })).toBeInTheDocument();
    expect(screen.getByText('Đã xong', { selector: '.smeta-ok' })).toBeInTheDocument();
    expect(screen.getByText(`Đã xong 1/${g.milestones.length} chặng`)).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox', { checked: true }).length).toBeGreaterThan(0);
    expect(screen.getByText(/^Xong \d+\/\d+ việc/)).toBeInTheDocument();
    expect(screen.getByText('Hạn chót')).toBeInTheDocument();
    expect(screen.getByText('Mỗi tuần')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đánh dấu hoàn thành' })).toBeInTheDocument();
    // mục tiêu đã hoàn thành gom gọn vào nút Đã xong (1)
    fireEvent.click(screen.getByRole('button', { name: /Đã xong \(1\)/ }));
    expect(within(screen.getByRole('menu')).getByText('Đọc xong 6 cuốn sách')).toBeInTheDocument();

    // sửa tên chặng inline
    fireEvent.click(screen.getByRole('button', { name: `Sửa chặng ${g.milestones[2].title}` }));
    fireEvent.change(screen.getByLabelText('Tên chặng'), { target: { value: 'Thi thử 3 đề ETS' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(data().goals[0].milestones[2].title).toBe('Thi thử 3 đề ETS');

    // xóa chặng
    fireEvent.click(screen.getByRole('button', { name: 'Xóa chặng Thi thử 3 đề ETS' }));
    expect(data().goals[0].milestones).toHaveLength(g.milestones.length - 1);
  });

  it('ẩn thanh chọn mục tiêu ngang khi chỉ còn 1 mục tiêu', () => {
    useStore.setState((s) => ({ data: { ...s.data, goals: [s.data.goals[0]] } }));
    renderPage();
    expect(screen.queryByRole('navigation', { name: 'Danh sách mục tiêu' })).toBeNull();
  });

  it('xếp lịch trực tiếp cho từng việc (Hôm nay / gỡ khỏi Lịch), xóa hạn chặng 1 bấm và chọn lại mục tiêu đang làm sau khi xóa', () => {
    renderPage();
    const g = data().goals[0];
    const beforeTasks = data().tasks.length;

    // xếp trực tiếp 1 việc lên Hôm nay qua popover Xếp lịch (không còn nút Hộp việc)
    expect(screen.queryByText(/vào Hộp việc/)).toBeNull();
    const fifthTitle = g.milestones[1].tasks[4].title;
    fireEvent.click(screen.getByRole('button', { name: `Xếp lịch việc ${fifthTitle}` }));
    const pop = screen.getByRole('dialog', { name: `Xếp lịch cho ${fifthTitle}` });
    fireEvent.click(within(pop).getByRole('button', { name: /Làm hôm nay/ }));
    expect(data().tasks.length).toBe(beforeTasks + 1);
    expect(data().tasks[0]).toMatchObject({ title: fifthTitle, status: 'scheduled', date: today() });

    // bấm vào nhãn Hôm nay để gỡ khỏi Lịch
    fireEvent.click(screen.getByRole('button', { name: `Đổi lịch việc ${fifthTitle}` }));
    fireEvent.click(screen.getByRole('button', { name: 'Gỡ khỏi Lịch' }));
    expect(data().tasks.length).toBe(beforeTasks);

    // xóa hạn chặng 1 bấm ở trình sửa chặng inline
    fireEvent.click(screen.getByRole('button', { name: `Sửa chặng ${g.milestones[1].title}` }));
    fireEvent.click(screen.getByRole('button', { name: 'Xóa hạn chặng' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(data().goals[0].milestones[1].due).toBeUndefined();

    // khi mục tiêu đầu bị xóa mà mục tiêu đã xong nằm ngay trước, ưu tiên rơi về mục tiêu đang làm
    const activeG = data().goals.find((x) => !x.done)!;
    const doneG = data().goals.find((x) => x.done)!;
    const otherActive = data().goals.find((x) => !x.done && x.id !== activeG.id)!;
    act(() => {
      useStore.setState((s) => ({ data: { ...s.data, goals: [doneG, activeG, otherActive] } }));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sửa' }));
    const dlg = screen.getByRole('dialog', { name: 'Sửa mục tiêu' });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Xóa' }));
    fireEvent.click(within(dlg).getByRole('button', { name: 'Xóa mục tiêu' }));
    expect(screen.getByRole('heading', { level: 2, name: otherActive.title })).toBeInTheDocument();

    // phím tắt N mở modal sau keyup với ô Tên mục tiêu trống hoàn toàn
    fireEvent.keyDown(document.body, { key: 'n' });
    fireEvent.keyUp(document.body, { key: 'n' });
    const newDlg = screen.getByRole('dialog', { name: 'Mục tiêu mới' });
    expect(within(newDlg).getByLabelText('Tên mục tiêu')).toHaveValue('');
  });
});
