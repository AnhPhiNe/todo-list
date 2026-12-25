import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { resetDraftsFromStorage } from '../store/journal';
import { useStore } from '../store/store';
import type { JournalEntry } from '../store/types';
import { JournalPage } from './JournalPage';

const pin = (date: string, minute: number) => window.history.replaceState(null, '', `/nhat-ky?d=${date}&t=${minute}`);
const page = () => (
  <MemoryRouter>
    <JournalPage />
  </MemoryRouter>
);
const setJournal = (journal: JournalEntry[]) => useStore.setState({ data: { ...useStore.getState().data, journal } });

beforeEach(() => {
  localStorage.clear();
  resetDraftsFromStorage();
  pin('2026-11-22', 1300);
  useStore.getState().resetDemo();
  setJournal([]);
});

describe('trang Nhật ký', () => {
  it('chưa có nhật ký nào: trạng thái trống, vào thẳng phần viết, Lưu khóa kèm một dòng lý do', () => {
    render(page());
    expect(screen.getByText('Các trang bạn viết sẽ nằm ở đây.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^Hôm nay · CN 22\/11$/ })).toBeInTheDocument();
    expect(screen.getByText('Chỉ bạn đọc · Trợ lý không xem')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Chọn cảm xúc để lưu' })).toBeDisabled();
    expect(screen.queryByText('Chọn một gương mặt trước')).toBeNull();
    expect(screen.queryByText('Các ngày trước')).toBeNull();
  });

  it('máy tính: ba ý mở sẵn như một trang giấy, chỉ Viết thêm là bấm mới mở', () => {
    render(page());
    for (const l of ['Điều vui', 'Điều vướng', 'Việc đầu tiên mai']) expect(screen.getByLabelText(l)).toBeInTheDocument();
    expect(screen.queryByLabelText('Viết thêm')).toBeNull();
    expect(screen.queryByRole('button', { name: /Đặt vào/ })).toBeNull(); // chưa viết việc thì chưa có gì để đặt
  });

  it('điện thoại: chỉ mở sẵn ô Vui; Vướng, Mai, Viết thêm bấm mới mở; Enter mở ô kế; phím tắt chỉ hiện khi đang gõ; gợi ý không biến mất khi rời ô', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('max-width: 900px'), addEventListener() {}, removeEventListener() {} }));
    render(page());
    expect(screen.getByLabelText('Điều vui')).toHaveAttribute('placeholder', 'Điều nhỏ hôm nay khiến bạn vui…');
    expect(screen.queryByLabelText('Điều vướng')).toBeNull();
    fireEvent.keyDown(screen.getByLabelText('Điều vui'), { key: 'Enter' });
    expect(screen.getByLabelText('Điều vướng')).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Việc đầu tiên ngày mai' }));
    expect(screen.getByLabelText('Việc đầu tiên mai')).toHaveFocus();
    act(() => screen.getByLabelText('Việc đầu tiên mai').blur());
    expect(screen.queryByLabelText('Viết thêm')).toBeNull();
    expect(screen.queryByText(/Ctrl\+Enter/)).toBeNull();
    const vui = screen.getByLabelText('Điều vui');
    act(() => vui.focus());
    expect(screen.getByText(/Ctrl\+Enter lưu/)).toBeInTheDocument();
    act(() => vui.blur());
    expect(screen.queryByText(/Ctrl\+Enter/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Xong việc đúng hạn' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Viết thêm/ }));
    expect(screen.getByLabelText('Viết thêm')).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Cảm xúc hôm nay' })).toBeInTheDocument();
  });

  it('chọn cảm xúc, viết, lưu, rồi hoàn tác thì chữ vẫn còn', () => {
    render(page());
    fireEvent.click(screen.getByRole('radio', { name: 'Ổn' }));
    expect(screen.getByText(/giữ đúng nhịp của riêng mình/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Điều vui'), { target: { value: 'Xong việc sớm' } });
    // chưa lưu: chưa vào nhật ký, mới là nháp
    expect(useStore.getState().data.journal).toHaveLength(0);
    expect(screen.getByText('Nháp tự lưu trên máy')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lưu nhật ký' }));
    expect(useStore.getState().data.journal).toEqual([{ date: '2026-11-22', mood: 3, answers: ['Xong việc sớm', '', ''] }]);
    // lưu rồi thì chỉ báo Đã lưu, không để nút mờ nằm đó
    expect(screen.queryByRole('button', { name: /^Lưu/ })).toBeNull();
    expect(screen.getByText('✓ Đã lưu')).toBeInTheDocument();
    act(() => useStore.getState().undo());
    expect(useStore.getState().data.journal).toHaveLength(0);
    expect(screen.getByLabelText('Điều vui')).toHaveValue('Xong việc sớm');
  });

  it('Viết thêm lưu vào phần ghi chú tự do', () => {
    render(page());
    fireEvent.click(screen.getByRole('radio', { name: 'Tuyệt' }));
    fireEvent.click(screen.getByRole('button', { name: /^Viết thêm/ }));
    fireEvent.change(screen.getByLabelText('Viết thêm'), { target: { value: 'Một ngày dài' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu nhật ký' }));
    expect(useStore.getState().data.journal).toEqual([{ date: '2026-11-22', mood: 4, answers: [], free: 'Một ngày dài' }]);
  });

  it('chưa chọn cảm xúc thì Ctrl+Enter nhắc thay vì lưu; phím 1–5 chọn cảm xúc', () => {
    render(page());
    const vui = screen.getByLabelText('Điều vui');
    fireEvent.change(vui, { target: { value: 'chỉ chữ' } });
    fireEvent.keyDown(vui, { key: 'Enter', ctrlKey: true, keyCode: 13 });
    expect(useStore.getState().data.journal).toHaveLength(0);
    expect(useStore.getState().toast?.message).toMatch(/Chọn một gương mặt/);
    const group = screen.getByRole('radiogroup', { name: 'Cảm xúc hôm nay' });
    fireEvent.keyDown(within(group).getByRole('radio', { name: 'Mệt' }), { key: '5' });
    expect(screen.getByRole('radio', { name: 'Tuyệt' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.keyDown(vui, { key: 'Enter', ctrlKey: true, keyCode: 13 });
    expect(useStore.getState().data.journal).toEqual([{ date: '2026-11-22', mood: 4, answers: ['chỉ chữ', '', ''] }]);
  });

  it('Enter qua ô tiếp, Enter đang chốt chữ bằng bộ gõ thì không qua', () => {
    render(page());
    const vui = screen.getByLabelText('Điều vui');
    act(() => vui.focus());
    fireEvent.keyDown(vui, { key: 'Enter', keyCode: 229, isComposing: true });
    expect(document.activeElement).toBe(vui);
    fireEvent.keyDown(vui, { key: 'Enter', keyCode: 13 });
    expect(document.activeElement).toBe(screen.getByLabelText('Điều vướng'));
  });

  it('gợi ý "+ Xong việc đúng hạn" thêm vào ô Vui', () => {
    render(page());
    act(() => screen.getByLabelText('Điều vui').focus());
    fireEvent.click(screen.getByRole('button', { name: 'Xong việc đúng hạn' }));
    expect(screen.getByLabelText('Điều vui')).toHaveValue('Xong việc đúng hạn');
    expect(screen.queryByRole('button', { name: 'Xong việc đúng hạn' })).toBeNull(); // đã thêm thì thôi gợi ý
  });

  it('lịch tâm trạng: chạm một ngày hiện tóm tắt một dòng, Đọc mở trang, Sửa và Xóa có hoàn tác', () => {
    setJournal([
      { date: '2026-11-21', mood: 4, answers: ['Chạy liền 7 km', 'Ngủ ít', 'Gửi bản nháp'] },
      { date: '2026-11-19', mood: 1, answers: ['Trời mưa ở nhà đọc sách', '', ''] },
    ]);
    render(page());
    fireEvent.click(within(screen.getByRole('region', { name: 'Lịch tâm trạng' })).getByRole('button', { name: /21 tháng 11.*Tuyệt/ }));
    const pick = document.querySelector('.nkPick') as HTMLElement;
    expect(within(pick).getByText('Chạy liền 7 km')).toBeInTheDocument();
    fireEvent.click(within(pick).getByRole('button', { name: /Đọc/ }));
    expect(screen.getByRole('heading', { name: 'Thứ Bảy 21/11' })).toBeInTheDocument();
    expect(screen.getByText('Ngủ ít')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sửa trang này' }));
    expect(screen.getByLabelText('Điều vui')).toHaveValue('Chạy liền 7 km');
    expect(screen.getByRole('button', { name: 'Lưu trang này' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Hôm nay' }));
    fireEvent.click(screen.getByRole('button', { name: /Chạy liền 7 km/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Xóa trang này' }));
    expect(useStore.getState().data.journal.map((e) => e.date)).toEqual(['2026-11-19']);
    act(() => useStore.getState().undo());
    expect(useStore.getState().data.journal.map((e) => e.date)).toEqual(['2026-11-21', '2026-11-19']);
  });

  it('ngày cũ chưa viết: Viết bù mở khung viết cho đúng ngày đó', () => {
    setJournal([{ date: '2026-11-21', mood: 3, answers: ['a', '', ''] }]);
    render(page());
    fireEvent.click(within(screen.getByRole('region', { name: 'Lịch tâm trạng' })).getByRole('button', { name: /20 tháng 11.*chưa viết/ }));
    fireEvent.click(within(document.querySelector('.nkPick') as HTMLElement).getByRole('button', { name: /Viết bù/ }));
    expect(screen.getByRole('heading', { name: 'Viết bù T6 20/11' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Mệt' }));
    fireEvent.change(screen.getByLabelText('Điều vui'), { target: { value: 'Bù' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu trang này' }));
    expect(useStore.getState().data.journal.find((e) => e.date === '2026-11-20')).toMatchObject({ mood: 0, answers: ['Bù', '', ''] });
  });

  it('Các ngày trước: năm dòng rồi Xem thêm; lọc theo tâm trạng gom trong nút Lọc', () => {
    const list: JournalEntry[] = Array.from({ length: 9 }, (_, i) => ({ date: `2026-11-${String(21 - i).padStart(2, '0')}`, mood: i % 2 ? 4 : 1, answers: [`Ngày thứ ${i}`, '', ''] }));
    setJournal(list);
    render(page());
    const sec = screen.getByRole('region', { name: 'Các ngày trước' });
    expect(within(sec).getAllByRole('listitem')).toHaveLength(5);
    fireEvent.click(within(sec).getByRole('button', { name: 'Xem thêm 4' }));
    expect(within(sec).getAllByRole('listitem')).toHaveLength(9);
    fireEvent.click(within(sec).getByRole('button', { name: 'Thu gọn' }));
    fireEvent.click(within(sec).getByRole('button', { name: 'Lọc' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Lọc theo tâm trạng' })).getByRole('button', { name: /^Tuyệt/ }));
    expect(within(sec).getAllByRole('listitem')).toHaveLength(4);
    expect(within(sec).getByRole('button', { name: /^Lọc · Tuyệt/ })).toBeInTheDocument();
  });

  it('qua nửa đêm: sang ngày mới, nháp của hôm qua vẫn còn trong danh sách', () => {
    render(page());
    expect(screen.getByRole('heading', { name: /22\/11/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Hơi chán' }));
    fireEvent.change(screen.getByLabelText('Điều vui'), { target: { value: 'dở dang' } });
    // sau nửa đêm nhưng trước 4 giờ sáng vẫn còn là trang hôm qua: đang gõ không bị đổi trang
    pin('2026-11-23', 5);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(screen.getByRole('heading', { name: /22\/11/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Điều vui')).toHaveValue('dở dang');
    // qua 4 giờ sáng thì sang ngày mới
    pin('2026-11-23', 250);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(screen.getByRole('heading', { name: /23\/11/ })).toBeInTheDocument();
    expect(screen.getByText('Nháp')).toBeInTheDocument();
    expect(screen.getByLabelText('Điều vui')).toHaveValue('');
    // mở lại nháp hôm qua: chữ còn nguyên
    fireEvent.click(screen.getByRole('button', { name: /nháp chưa khép/ }));
    expect(screen.getByLabelText('Điều vui')).toHaveValue('dở dang');
    expect(screen.getByLabelText('Điều vui')).toHaveAttribute('placeholder', 'Điều nhỏ hôm đó khiến bạn vui…');
  });
});
