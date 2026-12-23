import { onTestFinished, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FocusPage } from './FocusPage';
import { MobileFocus } from '../mobile/MobileFocus';
import { startRun } from '../lib/focus';
import { today } from '../lib/time';
import { batHang, finishRun, ketRaw, loadPrefs, loadRun, saveRun, stopRun } from '../store/focus';
import { seedData } from '../store/seed';
import { useStore } from '../store/store';

beforeEach(() => {
  localStorage.clear();
  const d = seedData(today());
  useStore.setState({ data: { ...d, tasks: [], focus: [] } });
});

const mount = (ui = <FocusPage />) => render(<MemoryRouter initialEntries={['/tap-trung']}>{ui}</MemoryRouter>);

describe('Trang Tập trung', () => {
  it('chờ bắt đầu: đồng hồ lớn, nút Bắt đầu duy nhất, không còn thẻ Hôm nay/Tiếp theo cũ', () => {
    const { container } = mount();
    expect(screen.getAllByRole('button', { name: /^Bắt đầu$/ })).toHaveLength(1);
    expect(screen.getByRole('timer')).toHaveTextContent('25:00');
    expect(screen.getByText('Tập trung tự do')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Đổi việc/ })).toBeInTheDocument();
    expect(screen.getByText('Lịch đã trống')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Tiếp theo/ })).toHaveAttribute('href', '/lich');
    expect(screen.queryByText(/chỉ tiêu/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Xem các phiên/)).not.toBeInTheDocument();
    expect(screen.queryByText('Tập trung việc này')).not.toBeInTheDocument();
    expect(container.querySelector('.side, .scard')).toBeNull();
  });

  it('25/50/90/Tùy chỉnh là nhóm liền; Tùy chỉnh mở hai ô tập trung và nghỉ', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: '50 phút' }));
    expect(screen.getByRole('button', { name: '50 phút' })).toHaveAttribute('aria-pressed', 'true');
    expect(loadPrefs().work).toBe(50);
    expect(screen.getByRole('timer')).toHaveTextContent('50:00');
    fireEvent.click(screen.getByRole('button', { name: 'Tùy chỉnh' }));
    const w = screen.getByLabelText('Số phút tập trung');
    expect(screen.getByLabelText('Số phút nghỉ')).toBeInTheDocument();
    fireEvent.change(w, { target: { value: '40' } });
    expect(loadPrefs().work).toBe(40);
  });

  it('phím Space bắt đầu và tạm dừng phiên, nhưng không kích hoạt khi đang gõ ô ghi nhanh', () => {
    const { container } = mount();
    // chưa bắt đầu: chỉ còn Âm thanh nền và Tùy chọn (Tập trung v3)
    expect(screen.queryByRole('button', { name: /Ghi nhanh/ })).not.toBeInTheDocument();
    fireEvent.keyDown(document.body, { code: 'Space' });
    expect(screen.getByRole('button', { name: 'Tạm dừng' })).toBeInTheDocument();
    // +5 phút và Âm thanh nền nằm trong Tùy chọn, hàng nút chỉ còn ba việc chính
    expect(screen.queryByRole('button', { name: '+5 phút' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Tùy chọn' }));
    expect(screen.getByRole('button', { name: '+5 phút' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Âm thanh nền/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tùy chọn' }));
    expect(screen.getByRole('button', { name: 'Kết thúc' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Đổi việc/ })).not.toBeInTheDocument();
    expect(container.querySelector('.fcv.act')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Ghi nhanh/ }));
    const input = screen.getByLabelText('Ghi nhanh một việc vào Hộp việc');
    fireEvent.keyDown(input, { code: 'Space' });
    expect(screen.getByRole('button', { name: 'Tạm dừng' })).toBeInTheDocument();

    fireEvent.keyDown(document.body, { code: 'Space' });
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeInTheDocument();
    expect(container.querySelector('.fcv.pause')).not.toBeNull();
  });

  it('Ghi nhanh gõ rồi Enter đưa việc vào Hộp việc', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: /^Bắt đầu$/ }));
    fireEvent.click(screen.getByRole('button', { name: /Ghi nhanh/ }));
    const input = screen.getByLabelText('Ghi nhanh một việc vào Hộp việc');
    fireEvent.change(input, { target: { value: 'Mua pin' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    expect(useStore.getState().data.tasks.some((t) => t.title === 'Mua pin')).toBe(true);
    expect(input).toHaveValue('');
  });

  it('Tùy chọn gập thành các dòng có tích: chuông mặc định bật, tắt thì nhớ lựa chọn', () => {
    mount();
    expect(screen.queryByRole('switch', { name: /Chuông báo/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Tùy chọn/ }));
    const chimeRow = screen.getByRole('switch', { name: /Chuông báo khi xong phiên/ });
    expect(chimeRow).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(chimeRow);
    expect(chimeRow).toHaveAttribute('aria-checked', 'false');
    expect(loadPrefs().chime).toBe(false);
    expect(screen.getByRole('switch', { name: /Không gian yên tĩnh/ })).toHaveAttribute('aria-checked', 'false');
  });

  it('lưu Tự nghỉ sau 10 giây, hết giờ có 10s chờ rồi chuyển sang Đang flow đếm dư', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: /Tùy chọn/ }));
    const sw = screen.getByRole('switch', { name: /Tự nghỉ sau 10 giây/ });
    expect(sw).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(sw);
    expect(loadPrefs().autoBreak).toBe(false);

    const now = Date.now();
    const base = startRun({ phase: 'work', minutes: 25, title: 'Đọc sách', labelId: 'viec', work: 25, brk: 5 }, now - 25 * 60_000);
    act(() => {
      saveRun({ ...base, graceEnd: now + 8000 });
    });

    expect(screen.getByRole('button', { name: 'Nghỉ ngay (5p)' })).toBeInTheDocument();
    expect(screen.getByText(/Hết giờ làm rồi. Tự nghỉ sau \d+ giây/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Đang flow, làm tiếp' }));
    expect(screen.getByText('Đếm thêm')).toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveTextContent(/^\+\d+:\d{2}$/);
    expect(screen.getByRole('button', { name: 'Nghỉ 5 phút' })).toBeInTheDocument();
    expect(loadRun()?.overtime).toBe(true);
  });

  it('khi đang flow +12p bấm Nghỉ sẽ ghi 1 phiên 37 phút và mở giờ nghỉ', () => {
    const now = Date.now();
    const base = startRun({ phase: 'work', minutes: 25, title: 'Viết báo cáo', labelId: 'viec', work: 25, brk: 5 }, now - 37 * 60_000);
    saveRun({ ...base, overtime: true });
    mount();
    expect(screen.getByRole('timer')).toHaveTextContent('+12:00');
    fireEvent.click(screen.getByRole('button', { name: 'Nghỉ 5 phút' }));
    const sessions = useStore.getState().data.focus;
    expect(sessions[sessions.length - 1]).toMatchObject({ minutes: 37, title: 'Viết báo cáo' });
    expect(screen.getByText('Nghỉ')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bỏ qua nghỉ' })).toBeInTheDocument();
  });

  it('Hôm nay xổ danh sách phiên; Tiếp theo chọn việc đó để tập trung', () => {
    // giờ cố định: chạy test lúc gần nửa đêm thì việc "tiếp theo" vẫn còn ở phía trước
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 22, 10, 0) });
    onTestFinished(() => void vi.useRealTimers());
    const d = seedData(today());
    const start = 10 * 60 + 40;
    useStore.setState({
      data: {
        ...d,
        tasks: [{ id: 'tx', title: 'Đi bộ ven hồ', date: today(), start, duration: 30, labelId: 'canhan', status: 'scheduled', done: false } as never],
        focus: [{ id: 'f1', date: today(), start: 540, minutes: 25, title: 'Ôn chương 4', labelId: 'hoc' } as never],
      },
    });
    mount();
    expect(screen.getByRole("button", { name: /Xem các phiên hôm nay/ })).toHaveTextContent(/25 \/ \d+ phút/);
    expect(screen.queryByText('Ôn chương 4')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Xem các phiên hôm nay/ }));
    expect(screen.getByText('Ôn chương 4')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Tập trung việc tiếp theo: Đi bộ ven hồ/ }));
    expect(screen.getByText('Đi bộ ven hồ', { selector: '.fcv-task .nm span' })).toBeInTheDocument();
  });

  it('Đổi việc mở danh sách Hôm nay / Hộp việc / Tự do và chọn được việc', () => {
    const d = seedData(today());
    useStore.setState({
      data: {
        ...d,
        tasks: [
          { id: 'a', title: 'Làm slide', date: today(), start: 600, duration: 30, labelId: 'hoc', status: 'scheduled', done: false } as never,
          { id: 'b', title: 'Nộp bảng chấm công', labelId: 'viec', duration: 15, status: 'inbox', done: false } as never,
        ],
        focus: [],
      },
    });
    mount();
    fireEvent.click(screen.getByRole('button', { name: /Đổi việc/ }));
    const dlg = screen.getByRole('dialog', { name: 'Việc hiện tại' });
    expect(dlg).toHaveTextContent('Hôm nay');
    expect(dlg).toHaveTextContent('Trong Hộp việc');
    expect(dlg).toHaveTextContent('Tự do');
    fireEvent.click(screen.getByRole('button', { name: /Nộp bảng chấm công/ }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Nộp bảng chấm công', { selector: '.fcv-task .nm span' })).toBeInTheDocument();
  });

  it('Không gian yên tĩnh bật từ Tùy chọn và thoát bằng Esc', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: /Tùy chọn/ }));
    fireEvent.click(screen.getByRole('switch', { name: /Không gian yên tĩnh/ }));
    expect(document.body.classList.contains('nhip-zen')).toBe(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.body.classList.contains('nhip-zen')).toBe(false);
  });

  it('điện thoại dùng cùng giao diện: Bắt đầu, Tạm dừng, Kết thúc', () => {
    mount(<MobileFocus />);
    fireEvent.click(screen.getByRole('button', { name: /^Bắt đầu$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Tạm dừng' }));
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Kết thúc' }));
    expect(loadRun()).toBeNull();
    expect(screen.getByRole('button', { name: /^Bắt đầu$/ })).toBeInTheDocument();
  });
  it('Chỉ 10 phút: có nút ngại thì thử; hết 10 phút hỏi làm tiếp 15 phút, nghỉ hay dừng', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: '10 phút' }));
    expect(screen.getByText(/Chỉ 10 phút thôi/)).toBeInTheDocument();
    const now = Date.now();
    const base = startRun({ phase: 'work', minutes: 10, title: 'Viết báo cáo', labelId: 'viec', work: 10, brk: 5 }, now - 10 * 60_000);
    act(() => {
      saveRun({ ...base, ended: true });
    });
    expect(screen.getByText('Xong 10 phút rồi. Làm tiếp chứ?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nghỉ 5 phút' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dừng ở đây' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Làm tiếp 15 phút' }));
    expect(loadRun()?.work).toBe(15);
    expect(loadRun()?.title).toBe('Viết báo cáo');
  });

  it('kết thúc phiên thường: một dòng tổng kết có số phút tuần này', () => {
    useStore.setState({ data: { ...seedData(today()), focus: [{ id: 'f1', date: today(), start: 540, minutes: 40, title: 'Ôn', labelId: 'hoc' } as never] } });
    mount();
    const now = Date.now();
    const base = startRun({ phase: 'work', minutes: 25, title: 'Đọc', labelId: 'viec', work: 25, brk: 5 }, now - 25 * 60_000);
    act(() => {
      saveRun({ ...base, ended: true });
    });
    expect(screen.getByText(/tuần này 40 phút/)).toBeInTheDocument();
  });

  it('Âm thanh nền mở bảng 5 âm, có âm lượng và Nhỏ dần khi hết phiên', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: /Âm thanh nền/ }));
    const dlg = screen.getByRole('dialog', { name: 'Âm thanh nền' });
    for (const n of ['Sóng hồ', 'Mưa nhẹ', 'Ồn nâu', 'Lửa trại', 'Gió nhẹ']) expect(dlg).toHaveTextContent(n);
    expect(screen.getByRole('switch', { name: /Nhỏ dần khi hết phiên/ })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('switch', { name: /Nhỏ dần khi hết phiên/ }));
    expect(JSON.parse(localStorage.getItem('nhip-am-nen') ?? '{}').fade).toBe(false);
  });
  describe('hộp hết phiên', () => {
    const xong = (phut: number, them: Record<string, unknown> = {}, focus: unknown[] = []) => {
      useStore.setState({ data: { ...seedData(today()), focus: focus as never } });
      const now = Date.now();
      const run = startRun({ phase: 'work', minutes: phut, title: 'Đọc sách', labelId: 'viec', work: phut, brk: 5, ...them }, now - phut * 60_000);
      saveRun(run);
      mount();
      act(() => void finishRun(run, now));
      return screen.getByRole('dialog');
    };
    const phutCuoi = () => useStore.getState().data.focus.at(-1)?.minutes;

    it('hiện số phút, danh ngôn, và bớt giờ được nhưng không thêm quá số ban đầu', () => {
      const hop = xong(25);
      expect(hop).toHaveTextContent('Xong 25 phút');
      expect(hop.querySelector('blockquote cite')).not.toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Sửa giờ' }));
      expect(screen.getByRole('button', { name: 'Thêm lại 5 phút' })).toBeDisabled();
      for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole('button', { name: 'Bớt 5 phút' }));
      expect(screen.getByRole('button', { name: 'Bớt 5 phút' })).toBeDisabled();
      expect(screen.getByText('Phiên dưới 10 phút không tính vào hạng.')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Lưu 5 phút' }));
      expect(phutCuoi()).toBe(5);
      expect(screen.getByRole('dialog')).toHaveTextContent('Xong 5 phút');
    });

    it('bấm Nghỉ là chốt giờ, vào giờ nghỉ và hộp đóng', () => {
      const hop = xong(25);
      fireEvent.click(within(hop).getByRole('button', { name: 'Nghỉ 5 phút' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(loadRun()?.phase).toBe('break');
      expect(ketRaw()).toBeNull();
    });

    it('Làm tiếp mở phiên mới cùng việc', () => {
      const hop = xong(25);
      fireEvent.click(within(hop).getByRole('button', { name: 'Làm tiếp 25 phút' }));
      expect(loadRun()).toMatchObject({ phase: 'work', title: 'Đọc sách', work: 25 });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('đủ giờ thì mời xem hạng mới; ẩn hạng rồi thì không nhắc gì tới hạng', () => {
      const cu = Array.from({ length: 10 }, (_, i) => ({ id: 'fcu' + i, date: `2026-11-${10 + i}`, start: 0, minutes: 59, title: '', labelId: 'viec' }));
      const hop = xong(25, {}, cu);
      expect(hop).toHaveTextContent('Bạn đã đủ giờ lên hạng Đồng');
      expect(within(hop).getByRole('button', { name: 'Xem hạng mới' })).toBeInTheDocument();
      act(() => batHang(false));
      expect(hop).not.toHaveTextContent(/hạng/i);
    });

    it('kết thúc sớm: từ 10 phút mới mở hộp', () => {
      useStore.setState({ data: { ...seedData(today()), focus: [] } });
      mount();
      const run = startRun({ phase: 'work', minutes: 25, title: 'Đọc', labelId: 'viec', work: 25, brk: 5 }, Date.now() - 6 * 60_000);
      act(() => stopRun(run));
      expect(phutCuoi()).toBe(6);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      const lau = startRun({ phase: 'work', minutes: 25, title: 'Đọc', labelId: 'viec', work: 25, brk: 5 }, Date.now() - 12 * 60_000);
      act(() => stopRun(lau));
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xong' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
