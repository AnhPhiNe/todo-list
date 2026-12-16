import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { App } from '../App';
import { addDays, today } from '../lib/time';
import { MOBILE_Q } from '../lib/useMedia';
import { getDrafts, resetDraftsFromStorage, setDraft } from '../store/journal';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';

const origMatchMedia = window.matchMedia;

function mockMobileViewport(matches: boolean) {
  window.matchMedia = vi.fn((q: string) => ({
    matches: q === MOBILE_Q ? matches : false,
    media: q,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('nhip-welcomed', '1');
  resetDraftsFromStorage();
  useStore.getState().resetDemo();
  mockMobileViewport(true);
});

afterEach(() => {
  vi.useRealTimers();
  window.matchMedia = origMatchMedia;
});

async function renderMobile(route = '/hom-nay') {
  const view = render(
    <MemoryRouter initialEntries={[route]}>
      <App />
    </MemoryRouter>,
  );
  // nhánh mobile được tải lười: chờ khung điều hướng hiện ra rồi mới kiểm
  await screen.findByRole('navigation', { name: 'Điều hướng chính' });
  return view;
}

describe('Mobile-Native UI (src/mobile/)', () => {
  it('giữ form sửa Hộp việc nếu nhận được lịch của việc từ nơi khác', async () => {
    const task = { id: 'inbox-edit', title: 'Chuẩn bị bản nháp', labelId: 'canhan', duration: 30, status: 'inbox' as const, createdAt: '2026-12-01' };
    useStore.setState({ data: { ...emptyData(), tasks: [task] } });
    await renderMobile('/hop-viec');
    fireEvent.click(await screen.findByRole('button', { name: 'Chuẩn bị bản nháp' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Sửa chi tiết/ }));
    const edit = within(screen.getByRole('dialog', { name: 'Sửa việc' }));
    fireEvent.change(edit.getByLabelText('Tên việc'), { target: { value: 'Tên mới' } });
    act(() => useStore.getState().updateTask(task.id, { status: 'scheduled', date: '2026-12-03', start: 660 }));
    expect(edit.getByLabelText('Giờ bắt đầu')).toHaveValue('11:00');
    fireEvent.click(edit.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(useStore.getState().data.tasks[0]).toMatchObject({ title: 'Tên mới', status: 'scheduled', date: '2026-12-03', start: 660 });
  });
  it('hiện Hoàn tác sau khi xóa Ký ức và khôi phục nội dung nháp', async () => {
    const date = '2026-12-01';
    const saved = { date, mood: 2, answers: ['Trang cần khôi phục'] };
    useStore.setState({ data: { ...emptyData(), journal: [saved] } });
    const draft = { mood: 3, answers: ['Bản đang viết', '', ''] as [string, string, string], free: '' };
    setDraft(date, draft);
    await renderMobile('/nhat-ky');
    fireEvent.click(await screen.findByRole('button', { name: /Ký ức/ }));
    fireEvent.click(screen.getByRole('button', { name: /Trang cần khôi phục/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Xóa trang nhật ký này' }));
    expect(useStore.getState().data.journal).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tác' }));
    expect(useStore.getState().data.journal).toEqual([saved]);
    expect(getDrafts()[date]).toEqual(draft);
  });
  it('gieo việc đầu tiên ngay trong Hôm nay và giữ Tab trong bảng thêm việc', async () => {
    // giữa ngày: sau 22:00 Hôm nay chuyển sang trạng thái khuya và không hiện khối việc
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(new Date().setHours(10, 30, 0, 0)));
    useStore.setState({ data: emptyData() });
    await renderMobile();
    const trigger = screen.getByRole('button', { name: 'Thêm việc' });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Thêm việc' });
    const input = within(dialog).getByRole('textbox', { name: 'Tên việc' });
    expect(input).toHaveFocus();
    fireEvent.change(input, { target: { value: 'Ôn đề 30p' } });
    const submit = within(dialog).getByRole('button', { name: 'Thêm' });
    submit.focus();
    fireEvent.keyDown(submit, { key: 'Tab' });
    expect(within(dialog).getByRole('button', { name: 'Đóng' })).toHaveFocus();
    fireEvent.click(submit);

    expect(useStore.getState().data.tasks[0]).toMatchObject({ title: 'Ôn đề', status: 'scheduled' });
    // bảng không đóng sau khi thêm (để thêm tiếp); đóng rồi mới thấy việc trên trang
    fireEvent.click(within(dialog).getByRole('button', { name: 'Đóng' }));
    expect(screen.getByRole('button', { name: 'Sửa việc Ôn đề' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hoàn thành' }));
    expect(useStore.getState().data.tasks[0].status).toBe('done');
    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tác' }));
    expect(useStore.getState().data.tasks[0].status).toBe('scheduled');
  });

  it('render 5 tab đáy, mở menu phụ cân 6 thẻ và đóng bằng Escape hoặc nền mờ', async () => {
    const { container } = await renderMobile('/hom-nay');
    const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    expect(nav).toBeInTheDocument();

    const inboxCount = useStore.getState().data.tasks.filter((t) => t.status === 'inbox').length;
    expect(within(nav).getByText(String(inboxCount))).toBeInTheDocument();

    const moreBtn = screen.getByRole('button', { name: 'Menu' });
    fireEvent.click(moreBtn);
    const dlg = screen.getByRole('dialog', { name: 'Menu' });
    expect(dlg).toBeInTheDocument();
    expect(within(dlg).getByRole('button', { name: /Tập trung/i })).toBeInTheDocument();
    expect(within(dlg).getByRole('button', { name: /Cài đặt/i })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();

    fireEvent.click(moreBtn);
    fireEvent.click(container.querySelector('.m-sheet-backdrop')!);
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();

    fireEvent.click(moreBtn);
    const dlg2 = screen.getByRole('dialog', { name: 'Menu' });
    fireEvent.click(within(dlg2).getByRole('button', { name: /Tìm nhanh/i }));
    const searchDlg = screen.getByRole('dialog', { name: 'Tìm nhanh' });
    const searchInput = within(searchDlg).getByLabelText('Tìm nhanh');
    fireEvent.change(searchInput, { target: { value: 'Thói' } });
    expect(within(searchDlg).getByRole('button', { name: 'Thói quen' })).toBeInTheDocument();
  });

  it('Menu gọn: 5 trang ở lưới, mục phụ là danh sách chữ có Góp ý và Báo lỗi gấp, không còn mục gập', async () => {
    await renderMobile('/hom-nay');
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const dlg = screen.getByRole('dialog', { name: 'Menu' });
    expect(dlg.querySelectorAll('.m-hub-grid .m-hub-item')).toHaveLength(5);
    const rows = Array.from(dlg.querySelectorAll('.m-hub-list .m-hub-row')).map((r) => r.querySelector('span')?.textContent);
    expect(rows).toEqual(expect.arrayContaining(['Cài đặt', 'Góp ý cho bản Beta', 'Báo lỗi gấp']));
    expect(dlg.querySelector('details')).toBeNull();
    fireEvent.click(within(dlg).getByRole('button', { name: /Báo lỗi gấp/ }));
    expect(screen.getByRole('dialog', { name: 'Báo lỗi gấp' })).toBeInTheDocument();
  });

  it('Menu luôn có lối Cài Nhịp: trình duyệt chưa cho hộp cài thì hiện cách cài tay', async () => {
    await renderMobile('/hom-nay');
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('button', { name: 'Cài Nhịp lên màn hình chính' }));
    const help = await screen.findByRole('dialog', { name: 'Cài Nhịp lên màn hình chính' });
    expect(help).toHaveTextContent('Cài đặt ứng dụng');
    fireEvent.click(within(help).getByRole('button', { name: 'Đã hiểu' }));
  });

  it('Menu > Cài Nhịp khi Chrome có hộp cài: giữ Menu mở lúc hộp cài hiện (đóng Menu sẽ làm Chrome hủy hộp cài)', async () => {
    const { useInstall } = await import('../lib/install');
    let menuOpenAtPrompt = false;
    let choose: (v: { outcome: 'accepted' | 'dismissed' }) => void = () => {};
    const ev = {
      prompt: vi.fn(async () => {
        menuOpenAtPrompt = Boolean(screen.queryByRole('dialog', { name: 'Menu' }));
      }),
      userChoice: new Promise<{ outcome: 'accepted' | 'dismissed' }>((r) => (choose = r)),
      preventDefault() {},
    };
    useInstall.setState({ deferred: ev as never, installed: false });
    await renderMobile('/hom-nay');
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('button', { name: 'Cài Nhịp lên màn hình chính' }));
    expect(ev.prompt).toHaveBeenCalledTimes(1);
    expect(menuOpenAtPrompt).toBe(true);
    await act(async () => choose({ outcome: 'dismissed' }));
    expect(await screen.findByText(/Chưa cài Nhịp/)).toBeInTheDocument();
    useInstall.setState({ deferred: null });
  });

  it('Bắt đầu: dải mảnh trong Hôm nay, ẩn được kèm Hoàn tác và mở lại từ Menu kèm tiến độ', async () => {
    useStore.setState({ data: emptyData() });
    localStorage.setItem('nhip-start', 'on');
    await renderMobile('/hom-nay');
    const strip = await screen.findByRole('region', { name: 'Bắt đầu' });
    expect(strip).toHaveTextContent('0/4');
    expect(within(strip).getByRole('button', { name: /Bước tiếp: Thêm việc/ })).toBeInTheDocument();
    expect(document.querySelector('.sg-pill')).toBeNull();

    // × ẩn dải, có thông báo và Hoàn tác (bật lại dải)
    fireEvent.click(within(strip).getByRole('button', { name: 'Ẩn hướng dẫn' }));
    expect(screen.queryByRole('region', { name: 'Bắt đầu' })).toBeNull();
    expect(localStorage.getItem('nhip-start')).toBe('off');
    expect(screen.getByText('Đã ẩn. Mở lại trong Cài đặt.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tác' }));
    expect(await screen.findByRole('region', { name: 'Bắt đầu' })).toBeInTheDocument();

    // ẩn lần nữa; Menu có dòng Bắt đầu kèm 0/4, bấm vào thì bật lại
    fireEvent.click(within(screen.getByRole('region', { name: 'Bắt đầu' })).getByRole('button', { name: 'Ẩn hướng dẫn' }));
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('button', { name: 'Bắt đầu, xong 0 trên 4 bước' }));
    expect(await screen.findByRole('region', { name: 'Bắt đầu' })).toBeInTheDocument();
    expect(localStorage.getItem('nhip-start')).toBe('on');

    // trang khác (Lịch) không có dải
    fireEvent.click(screen.getByRole('button', { name: 'Lịch' }));
    await screen.findByRole('button', { name: 'Thêm tùy chọn' }); // đã sang Lịch (nút + nổi không còn)
    expect(screen.queryByRole('region', { name: 'Bắt đầu' })).toBeNull();
  });

  it('Menu ảnh đại diện có Tiếng sóng; trình duyệt không mở được âm thanh thì báo bằng toast', async () => {
    await renderMobile('/hom-nay');
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const row = within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('button', { name: /Tiếng sóng/ });
    expect(row).toHaveTextContent('Tắt');
    fireEvent.click(row);
    // jsdom không có AudioContext
    expect(await screen.findByText('Không bật được tiếng sóng trên thiết bị này.')).toBeInTheDocument();
  });

  it('phím Back (popstate) đóng bảng đáy và nút đóng không đóng kép', async () => {
    // chờ các lần back tự dọn của bài trước hết hạn
    await new Promise((r) => setTimeout(r, 450));
    await renderMobile('/hom-nay');
    const moreBtn = screen.getByRole('button', { name: 'Menu' });

    fireEvent.click(moreBtn);
    expect(screen.getByRole('dialog', { name: 'Menu' })).toBeInTheDocument();
    expect(window.history.state).toMatchObject({ sheet: 1 });

    // Back của hệ điều hành: popstate đóng bảng
    fireEvent(window, new PopStateEvent('popstate'));
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();

    // Mở bảng khác bằng nút rồi đóng bằng Escape: không còn bảng nào bị đóng thêm
    fireEvent.click(moreBtn);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 30));
    fireEvent.click(moreBtn);
    expect(screen.getByRole('dialog', { name: 'Menu' })).toBeInTheDocument();
  });

  it('Hôm nay mobile: tab đang chọn có aria-current, đầu trang có Đổi cảnh, Tìm, Ngắm cảnh, thói quen là một cụm nút mở bảng (không tưới nhầm)', async () => {
    await renderMobile('/hom-nay');
    const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    expect(within(nav).getByRole('button', { name: /Hôm nay/ })).toHaveAttribute('aria-current', 'page');
    for (const n of ['Đổi cảnh', 'Ngắm cảnh', 'Menu']) expect(screen.getByRole('button', { name: n })).toBeInTheDocument();
    // bốn nụ sát nhau không đủ chỗ cho vùng chạm 44px: cả cụm là một nút mở bảng, không có nút tưới lẻ
    expect(document.querySelectorAll('.hn-sprig')).toHaveLength(0);
    expect(document.querySelector('.hn-buds')?.tagName).toBe('BUTTON');
  });

  it('Ngắm cảnh ẩn thanh dưới và đầu trang, Hiện lại đưa mọi thứ về', async () => {
    await renderMobile('/hom-nay');
    fireEvent.click(screen.getByRole('button', { name: 'Ngắm cảnh' }));
    expect(document.documentElement.dataset.ngam).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Hiện lại' }));
    expect(document.documentElement.dataset.ngam).toBeUndefined();
  });

  it('cho phép chỉnh mục tiêu tập trung (có ô Khác) và mở ngăn thu gọn trong Cài đặt mobile', async () => {
    await renderMobile('/hom-nay');
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getByRole('button', { name: /Cài đặt/i }));
    const dlg = screen.getByRole('dialog', { name: 'Cài đặt' });
    expect(dlg).toBeInTheDocument();

    fireEvent.click(within(dlg).getByRole('button', { name: /Cá nhân/ }));
    fireEvent.click(within(dlg).getByRole('button', { name: '3 giờ' }));
    expect(useStore.getState().data.settings.focusGoalMinutes).toBe(180);

    // Mở ô "Khác" nhập tự do 2 giờ 45 phút (165p)
    fireEvent.click(within(dlg).getByRole('button', { name: /nhập mục tiêu tùy chỉnh/i }));
    fireEvent.change(within(dlg).getByLabelText('Số giờ mục tiêu'), { target: { value: '2' } });
    fireEvent.change(within(dlg).getByLabelText('Số phút mục tiêu'), { target: { value: '45' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Áp dụng' }));
    expect(useStore.getState().data.settings.focusGoalMinutes).toBe(165);
    expect(within(dlg).getByRole('button', { name: /2 giờ 45/i })).toHaveTextContent('2g45');

    // Ngăn Dữ liệu & Quyền riêng tư mặc định đóng gọn, bấm vào mới hiện nút Đặt lại mẫu
    expect(within(dlg).queryByRole('button', { name: 'Đặt lại mẫu' })).toBeNull();
    fireEvent.click(within(dlg).getByRole('button', { name: /Dữ liệu & Quyền riêng tư/i }));
    expect(within(dlg).getByRole('button', { name: 'Đặt lại mẫu' })).toBeInTheDocument();
  });

  it('render Hôm nay với một việc chính và cho phép đánh dấu xong', async () => {
    // giữa buổi sáng để không rơi vào "Khuya rồi" dù chạy test lúc nào
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(new Date().setHours(10, 30, 0, 0)));
    await renderMobile('/hom-nay');
    expect(screen.getByRole('button', { name: 'Hoàn thành' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hoàn thành' }));
    expect(useStore.getState().data.tasks.some((t) => t.status === 'done' && t.doneAt === today())).toBe(true);
  });

  it('vẫn có thể thêm việc từ Hôm nay khi đã có lịch', async () => {
    await renderMobile('/hom-nay');
    fireEvent.click(screen.getByRole('button', { name: /việc đã xong/ }));
    const sheet = within(screen.getByRole('dialog', { name: 'Lịch trình hôm nay' }));
    fireEvent.click(sheet.getByRole('button', { name: 'Thêm việc' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Thêm việc' }));
    fireEvent.change(dialog.getByLabelText('Tên việc'), { target: { value: 'Đọc báo cáo thử' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Thêm' }));
    expect(useStore.getState().data.tasks[0]).toMatchObject({ title: 'Đọc báo cáo thử', status: 'scheduled', date: today() });
  });
  it('bảng Lịch trình hôm nay có Thêm việc và Xếp lại ở nhóm Đã lỡ', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(new Date().setHours(15, 0, 0, 0)));
    await renderMobile('/hom-nay');
    fireEvent.click(screen.getByRole('button', { name: /việc đã xong/ }));
    const sheet = within(screen.getByRole('dialog', { name: 'Lịch trình hôm nay' }));
    expect(sheet.getByRole('button', { name: /Xếp lại vào giờ trống/ })).toBeInTheDocument();
    fireEvent.click(sheet.getByRole('button', { name: 'Thêm việc' }));
    expect(screen.queryByRole('dialog', { name: 'Lịch trình hôm nay' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Thêm việc' })).toBeInTheDocument();
  });
  it('phân biệt xếp vào một khung giờ và đưa sang Hôm nay mà chưa đặt giờ', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 3, 12));
    const td = today();
    useStore.setState({ data: { ...emptyData(), tasks: [
      { id: 'plan', title: 'Chuẩn bị tài liệu', labelId: 'canhan', duration: 45, status: 'inbox', createdAt: td },
    ] } });
    await renderMobile('/hop-viec');
    fireEvent.click(await screen.findByRole('button', { name: 'Chuẩn bị tài liệu' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Chuẩn bị tài liệu' })).getByRole('button', { name: 'Xếp lịch' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Xếp lịch' })).getByRole('button', { name: 'Hôm nay 12:15–13:00' }));
    expect(useStore.getState().data.tasks[0]).toMatchObject({ date: td, start: 735, status: 'scheduled' });
    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tác' }));
    expect(useStore.getState().data.tasks[0]).toMatchObject({ status: 'inbox' });
    fireEvent.click(screen.getByRole('button', { name: 'Chuẩn bị tài liệu' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Chuẩn bị tài liệu' })).getByRole('button', { name: 'Xếp lịch' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Xếp lịch' })).getByRole('button', { name: /Chỉ đặt ngày mai/ }));
    expect(useStore.getState().data.tasks[0]).toMatchObject({ date: addDays(td, 1), status: 'scheduled' });
    expect(useStore.getState().data.tasks[0].start).toBeUndefined();
  });

  it('render Hộp việc, chuyển Từng việc và thêm việc qua QuickAdd NLP', async () => {
    await renderMobile('/hop-viec');
    const before = useStore.getState().data.tasks.length;
    fireEvent.click(screen.getByRole('button', { name: 'Thêm việc nhanh' }));
    const input = screen.getByLabelText('Tên việc');
    fireEvent.change(input, { target: { value: 'Ôn đề thứ 6 9h 45p #học-tập gấp' } });
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Thêm việc' })).getByRole('button', { name: 'Thêm' }));
    expect(useStore.getState().data.tasks.length).toBe(before + 1);

    fireEvent.click(screen.getByRole('button', { name: /^Thêm thao tác cho Hộp việc/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Từng việc' }));
    expect(screen.getByRole('button', { name: /Làm ngay/ })).toBeVisible();
  });

  it('Từng việc: hôm nay kín thì không còn khung tối nay, phím 3 xếp vào sáng mai', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 3, 6, 40));
    const td = today();
    useStore.setState({ data: { ...emptyData(), tasks: [
      { id: 'in', title: 'Việc đang chờ', labelId: 'canhan', duration: 30, status: 'inbox', createdAt: td },
      { id: 'busy', title: 'Kín hôm nay', labelId: 'canhan', duration: 1080, status: 'scheduled', date: td, start: 360, createdAt: td },
    ] } });
    await renderMobile('/hop-viec');
    fireEvent.click(await screen.findByRole('button', { name: /^Thêm thao tác cho Hộp việc/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Từng việc' }));
    // hôm nay kín: không còn khung tối nay, phím 3 xếp vào sáng mai
    expect(screen.getByRole('button', { name: /Hết chỗ tối nay/ })).toBeDisabled();
    // bảng Báo lỗi gấp của test trước có thể còn mở trong store dùng chung: đóng để phím tắt của Dọn chạy
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.keyDown(document, { key: '3' });
    await waitFor(() => expect(useStore.getState().data.tasks[0]).toMatchObject({ status: 'scheduled', date: addDays(td, 1), start: 540 }));
  }, 20000);

  it('chuyển qua lại giữa Ngày, 3N và Tháng trên Lịch mobile', async () => {
    await renderMobile('/lich');
    expect(screen.getByRole('button', { name: /Chưa xếp/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '3 ngày' }));
    expect(screen.getByRole('button', { name: /Chưa xếp/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Tháng' }));
    expect(screen.getAllByRole('button', { name: /Mở ngày/i })[0]).toBeInTheDocument();
  });

  it('tạo một việc hằng tuần từ bảng Thêm việc của Lịch (mở biểu mẫu đầy đủ bằng "Chi tiết ›")', async () => {
    useStore.setState({ data: emptyData() });
    await renderMobile('/lich');
    // nút "+" nổi đã bỏ khỏi Lịch (S2b): thêm việc có giờ qua menu ⋯, bảng Thêm việc là một ô gõ; lặp lại chọn ở biểu mẫu đầy đủ
    fireEvent.click(screen.getByRole('button', { name: 'Thêm tùy chọn' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Thêm việc' }));
    const sheet = screen.getByRole('dialog', { name: 'Thêm việc' });
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Tên việc' }), { target: { value: 'Họp nhóm' } });
    fireEvent.click(within(sheet).getByRole('button', { name: /^Chi tiết/ }));
    const dialog = screen.getByRole('dialog', { name: 'Việc mới' });
    expect(within(dialog).getByRole('textbox', { name: 'Tên việc' })).toHaveValue('Họp nhóm');
    fireEvent.click(within(dialog).getByRole('button', { name: /Thêm chi tiết/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: /^Lặp lại · / }));
    fireEvent.click(within(within(dialog).getByRole('group', { name: 'Lặp lại' })).getByRole('button', { name: 'Ngày cố định' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Thêm việc' }));
    expect(useStore.getState().data.taskSeries).toMatchObject([{ title: 'Họp nhóm', cadence: 'weekly' }]);
    expect(useStore.getState().data.tasks).toHaveLength(2);
  });

  it('render Tập trung, Thói quen (mở sheet 12 tuần), Mục tiêu, Thống kê và Nhật ký', async () => {
    const rFocus = await renderMobile('/tap-trung');
    expect(await screen.findByRole('button', { name: 'Bắt đầu phiên' })).toBeInTheDocument();
    rFocus.unmount();

    const rHab = await renderMobile('/thoi-quen');
    const h0 = useStore.getState().data.habits[0];
    fireEvent.click(await screen.findByText(h0.name));
    expect(screen.getByText(/12 tuần gần nhất/i)).toBeInTheDocument();
    rHab.unmount();

    const rGoals = await renderMobile('/muc-tieu');
    expect(await screen.findByRole('heading', { name: /Đạt TOEIC 750/i })).toBeInTheDocument();
    rGoals.unmount();

    const rStats = await renderMobile('/thong-ke');
    fireEvent.change(await screen.findByRole('combobox', { name: 'Khoảng thời gian' }), { target: { value: '30' } });
    expect(screen.getByText(/So với 30 ngày trước:/i)).toBeInTheDocument();
    rStats.unmount();

    useStore.setState(({ data }) => ({ data: { ...data, journal: [] } }));
    await renderMobile('/nhat-ky');
    const memBefore = useStore.getState().data.journal.length;
    fireEvent.click(await screen.findByRole('button', { name: /Tiếp tục/i }));
    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục/i }));
    fireEvent.click(screen.getByRole('button', { name: /Khép lại hôm nay/i }));
    expect(useStore.getState().data.journal.length).toBe(memBefore);
    expect(screen.getByText('Chọn cảm xúc hôm nay trước khi lưu nhé.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ổn' }));
    fireEvent.click(screen.getByRole('button', { name: /Khép lại hôm nay/i }));
    expect(useStore.getState().data.journal.length).toBe(memBefore + 1);
  });

  it('cho phép vuốt ngang đổi tab ở Thống kê, Nhật ký, Mục tiêu và vuốt thẻ ở Hộp việc Từng việc', async () => {
    const rStats = await renderMobile('/thong-ke');
    const stPanel = await screen.findByRole('tabpanel');
    fireEvent.pointerDown(stPanel, { pointerId: 1, clientX: 280, clientY: 200, button: 0, isPrimary: true });
    fireEvent.pointerUp(stPanel, { pointerId: 1, clientX: 160, clientY: 204 });
    expect(screen.getByRole('tab', { name: 'Kế hoạch' })).toHaveAttribute('aria-selected', 'true');
    const stPanel2 = screen.getByRole('tabpanel');
    fireEvent.pointerDown(stPanel2, { pointerId: 2, clientX: 280, clientY: 200, button: 0, isPrimary: true });
    fireEvent.pointerUp(stPanel2, { pointerId: 2, clientX: 160, clientY: 205 });
    expect(screen.getByRole('tab', { name: 'Thói quen' })).toHaveAttribute('aria-selected', 'true');
    const stPanel3 = screen.getByRole('tabpanel');
    fireEvent.pointerDown(stPanel3, { pointerId: 3, clientX: 120, clientY: 200, button: 0, isPrimary: true });
    fireEvent.pointerUp(stPanel3, { pointerId: 3, clientX: 240, clientY: 204 });
    expect(screen.getByRole('tab', { name: 'Kế hoạch' })).toHaveAttribute('aria-selected', 'true');
    rStats.unmount();

    const rGoals = await renderMobile('/muc-tieu');
    const firstTitle = (await screen.findByRole('heading', { level: 2 })).textContent ?? '';
    const goalBody = document.querySelector('.m-goal-swipe') as HTMLElement;
    expect(goalBody).toBeTruthy();
    fireEvent.pointerDown(goalBody, { pointerId: 4, clientX: 280, clientY: 220, button: 0, isPrimary: true });
    fireEvent.pointerUp(goalBody, { pointerId: 4, clientX: 160, clientY: 224 });
    expect(screen.getByRole('heading', { level: 2 }).textContent).not.toBe(firstTitle);
    const goalBody2 = document.querySelector('.m-goal-swipe') as HTMLElement;
    fireEvent.pointerDown(goalBody2, { pointerId: 5, clientX: 120, clientY: 220, button: 0, isPrimary: true });
    fireEvent.pointerUp(goalBody2, { pointerId: 5, clientX: 240, clientY: 222 });
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(firstTitle);
    rGoals.unmount();

    const rJournal = await renderMobile('/nhat-ky');
    const jInput = await screen.findByPlaceholderText(/Viết vài dòng/i);
    // Vuốt trên textarea không chuyển tab
    fireEvent.pointerDown(jInput, { pointerId: 6, clientX: 280, clientY: 240, button: 0, isPrimary: true });
    fireEvent.pointerUp(jInput, { pointerId: 6, clientX: 140, clientY: 242 });
    expect(screen.getByPlaceholderText(/Viết vài dòng/i)).toBeInTheDocument();
    // Vuốt trên phần thân ngoài chuyển sang Ký ức, rồi vuốt phải về lại Hôm nay
    const jScroll = document.querySelector('.m-scroll-area') as HTMLElement;
    fireEvent.pointerDown(jScroll, { pointerId: 7, clientX: 280, clientY: 160, button: 0, isPrimary: true });
    fireEvent.pointerUp(jScroll, { pointerId: 7, clientX: 140, clientY: 164 });
    expect(screen.getByText('Tâm trạng 4 tuần')).toBeInTheDocument();
    const memScroll = document.querySelector('.m-scroll-area') as HTMLElement;
    fireEvent.pointerDown(memScroll, { pointerId: 8, clientX: 120, clientY: 180, button: 0, isPrimary: true });
    fireEvent.pointerUp(memScroll, { pointerId: 8, clientX: 250, clientY: 182 });
    expect(screen.getByPlaceholderText(/Viết vài dòng/i)).toBeInTheDocument();
    rJournal.unmount();

    await renderMobile('/hop-viec');
    fireEvent.click(await screen.findByRole('button', { name: /^Thêm thao tác cho Hộp việc/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Từng việc' }));
    const topCard = document.querySelector('.hv-dcard') as HTMLElement;
    const cardTitle = within(topCard).getByRole('heading', { level: 3 }).textContent ?? '';
    fireEvent.pointerDown(topCard, { pointerId: 10, clientX: 100, clientY: 100, button: 0, isPrimary: true });
    fireEvent.pointerMove(topCard, { pointerId: 10, clientX: 130, clientY: 100 });
    fireEvent.pointerUp(topCard, { pointerId: 10, clientX: 130, clientY: 100 });
    expect(useStore.getState().data.tasks.find((t) => t.title === cardTitle)?.status).toBe('inbox');
    fireEvent.pointerDown(topCard, { pointerId: 9, clientX: 180, clientY: 280, button: 0, isPrimary: true });
    fireEvent.pointerMove(topCard, { pointerId: 9, clientX: 80, clientY: 282 });
    fireEvent.pointerUp(topCard, { pointerId: 9, clientX: 80, clientY: 282 });
    await waitFor(() => expect(useStore.getState().data.tasks.find((t) => t.title === cardTitle)?.status).toBe('later'));
  });
});
