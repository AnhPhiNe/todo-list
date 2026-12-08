import { fireEvent, render, screen, within } from '@testing-library/react';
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

    const header = screen.getByRole('button', { name: /Luyện 8 đề Listening/i });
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

  it('chỉ hiện Tên, Xong khi đạt, Hạn chót; phần chi tiết thu gọn sẵn và có dòng tóm tắt mặc định', () => {
    renderPage();
    const dlg = openNew();
    expect(within(dlg).getByLabelText('Tên mục tiêu')).toBeInTheDocument();
    expect(within(dlg).getByLabelText('Xong khi đạt')).toBeInTheDocument();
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
    expect(within(dlg).getByLabelText('Xong khi đạt')).toHaveValue('Chạy liền 5 km');
    expect(document.activeElement).toBe(name);
    expect(name.selectionStart).toBe('Chạy bộ'.length);
    expect(within(dlg).getByRole('button', { name: /Thêm chi tiết/ })).toHaveTextContent('3 giờ/tuần · Thể thao');
    expect(within(dlg).queryByRole('group', { name: 'Ví dụ mục tiêu' })).toBeNull();

    const n = data().goals.length;
    fireEvent.click(within(dlg).getByRole('button', { name: 'Tạo mục tiêu' }));
    expect(data().goals).toHaveLength(n + 1);
    expect(data().goals[0]).toMatchObject({ title: 'Chạy bộ', doneWhen: 'Chạy liền 5 km', hours: 3, labelId: 'sk', due: addMonthsKeepDay(today(), 2) });
  });

  it('tạo mục tiêu không mở chi tiết thì giữ mặc định 3 giờ/tuần, nhãn Học tập', () => {
    renderPage();
    const dlg = openNew();
    fireEvent.change(within(dlg).getByLabelText('Tên mục tiêu'), { target: { value: 'Học Python' } });
    fireEvent.change(within(dlg).getByLabelText('Xong khi đạt'), { target: { value: 'Làm xong 3 dự án' } });
    fireEvent.submit(dlg);
    expect(data().goals[0]).toMatchObject({ title: 'Học Python', hours: 3, labelId: 'hoc', due: addMonthsKeepDay(today(), 3) });
    expect(data().goals[0].why).toBeUndefined();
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

    fireEvent.click(screen.getByRole('button', { name: 'Gắn thói quen có sẵn' }));
    const pick = screen.getByRole('group', { name: 'Chọn thói quen để gắn' });
    fireEvent.click(within(pick).getByRole('button', { name: /Thể dục/ }));
    const h2 = data().habits.find((h) => h.name === 'Thể dục')!;
    expect(h2.goalId).toBe(g.id);
    expect(screen.getByText(new RegExp(`/${h2.perWeek} buổi tuần này`))).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Bỏ gắn Thể dục' }));
    expect(data().habits.find((h) => h.name === 'Thể dục')?.goalId).toBeUndefined();

    fireEvent.click(screen.getByRole('button', { name: 'Tạo thói quen mới' }));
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
    fireEvent.click(screen.getByRole('button', { name: 'Gắn thói quen có sẵn' }));
    const opt = within(screen.getByRole('group', { name: 'Chọn thói quen để gắn' })).getByRole('button', { name: /Thể dục/ });
    expect(opt).toHaveTextContent(`đang ở “${g2.title}”`);
    fireEvent.click(opt);
    expect(data().habits.find((h) => h.name === 'Thể dục')?.goalId).toBe(g1.id);
  });
});

describe('GoalsPage · các chặng', () => {
  it('luôn hiện đủ các chặng kèm trạng thái, hiện cả việc đã xong, bảng bên dùng đúng chữ của form', () => {
    renderPage();
    const g = data().goals[0];
    // không còn nút gộp hay ẩn nào bắt người dùng đoán
    expect(screen.queryByRole('button', { name: /Xem lại|Ẩn chặng|Thu gọn/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /việc đã xong/ })).toBeNull();
    // chặng đã xong vẫn nằm đúng chỗ trong danh sách
    expect(screen.getByText(g.milestones[0].title, { selector: '.sn' })).toBeInTheDocument();
    expect(screen.getByText('Đã xong', { selector: '.smeta-ok' })).toBeInTheDocument();
    expect(screen.getByText(`Đã xong 1/${g.milestones.length} chặng`)).toBeInTheDocument();
    expect(screen.queryByText(/tự được đánh dấu ✓/)).toBeNull();
    // việc đã xong của chặng đang làm hiện sẵn, đánh dấu đã chọn
    expect(screen.getAllByRole('checkbox', { checked: true }).length).toBeGreaterThan(0);
    // bảng bên
    expect(screen.getByText(/^Xong \d+\/\d+ việc/)).toBeInTheDocument();
    expect(screen.getByText('Xong khi đạt')).toBeInTheDocument();
    expect(screen.getByText('Hạn chót')).toBeInTheDocument();
    expect(screen.getByText('Dành mỗi tuần')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đã đạt sớm? Đánh dấu hoàn thành' })).toBeInTheDocument();
  });
});
