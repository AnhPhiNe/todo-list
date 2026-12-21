import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { App } from '../App';
import { NO_PICKS, effectiveTask, rebase, resolveChips } from '../lib/addSheet';
import { parseQuickAdd } from '../lib/quickadd';
import { MOBILE_Q } from '../lib/useMedia';
import { addDays, today } from '../lib/time';
import { emptyData, seedData } from '../store/seed';
import { useStore } from '../store/store';

const origMatchMedia = window.matchMedia;

beforeAll(async () => {
  await import('./MobileRoutes');
});

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('nhip-welcomed', '1');
  useStore.getState().resetDemo();
  useStore.setState({ data: emptyData(), history: [] } as never);
  window.matchMedia = vi.fn((q: string) => ({
    matches: q === MOBILE_Q,
    media: q,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
});
afterEach(async () => {
  cleanup();
  // bảng đóng thì tự lùi lịch sử (history.back, bất đồng bộ): chờ xong để không kéo trang của bài sau về /hop-viec
  await new Promise((r) => setTimeout(r, 60));
  window.matchMedia = origMatchMedia;
});

const open = async (path: string) => {
  window.history.replaceState(null, '', path);
  render(
    <BrowserRouter>
      <App />
    </BrowserRouter>,
  );
};
const sheet = () => within(screen.getByRole('dialog', { name: 'Thêm việc' }));
const box = () => sheet().getByRole('textbox', { name: 'Tên việc' }) as HTMLTextAreaElement;
const type = (v: string) => fireEvent.change(box(), { target: { value: v } });
/** Lịch: menu ⋯ → Thêm việc (bấm lại nếu trang vừa dựng lại làm menu đóng) */
const openFromLich = async () => {
  await open('/lich');
  await waitFor(() => {
    if (!screen.queryByRole('menuitem', { name: 'Thêm việc' })) fireEvent.click(screen.getByRole('button', { name: 'Thêm tùy chọn' }));
    expect(screen.getByRole('menuitem', { name: 'Thêm việc' })).toBeInTheDocument();
  });
  fireEvent.click(screen.getByRole('menuitem', { name: 'Thêm việc' }));
};
const chip = (name: RegExp) => sheet().getByRole('button', { name });
/** nhãn đang chọn trong hàng nhãn (luôn hiện) */
const pickedLab = () => within(sheet().getByRole('group', { name: 'Nhãn' })).queryAllByRole('button', { pressed: true }).map((b) => b.textContent).filter((t) => t !== 'Gấp');
const tasks = () => useStore.getState().data.tasks;

describe('chip và câu gõ (thuần)', () => {
  const labels = seedData(today()).labels;
  const parse = (s: string) => parseQuickAdd(s, { today: today(), labels, now: 600 });
  const def = { duration: 30, day: null };

  it('"mai" đứng một mình đã là ngày mai', () => {
    expect(parse('mai')).toMatchObject({ title: '', date: addDays(today(), 1) });
    expect(parse('Mua quà sinh nhật Mai').date).toBeUndefined();
  });
  it('câu gõ cập nhật chip', () => {
    const c = resolveChips(parse('Ôn từ vựng 45 phút #học mai gấp'), NO_PICKS, def);
    expect(c).toMatchObject({ duration: 45, durationSet: true, labelId: 'hoc', day: addDays(today(), 1), daySet: true, urgent: true });
  });
  it('chip đã chạm thắng giá trị đọc từ câu, cho tới khi câu đổi giá trị đó', () => {
    const p = parse('Ôn 45 phút');
    const picks = { ...NO_PICKS, dur: { v: 15, over: p.duration } };
    expect(resolveChips(p, picks, def).duration).toBe(15);
    expect(effectiveTask(p, picks, def).duration).toBe(15);
    expect(resolveChips(parse('Ôn 60 phút'), picks, def).duration).toBe(60);
  });
  it('rebase giữ lựa chọn sang việc kế tiếp nhưng không giữ giá trị đọc từ câu', () => {
    const p = parse('Ôn 45 phút #học gấp');
    const picks = rebase({ ...NO_PICKS, lab: { v: 'viec', over: p.labelId } });
    const next = resolveChips(parse('Việc khác'), picks, def);
    expect(next.labelId).toBe('viec');
    expect(next.duration).toBe(30);
    expect(next.urgent).toBe(false);
  });
  it('chip ngày "Chưa xếp" bỏ ngày đọc từ câu', () => {
    const p = parse('Ôn mai');
    const e = effectiveTask(p, { ...NO_PICKS, day: { v: null, over: p.date } }, def);
    expect(e.date).toBeUndefined();
  });
});

describe('Bảng Thêm việc dùng chung trên điện thoại', () => {
  it('mở từ nút Thêm ở dock: ô gõ có focus, hàng chip đúng thứ tự, chữ ngày mặc định "Chưa xếp"', async () => {
    await open('/lich');
    fireEvent.click(await screen.findByRole('button', { name: /^Thêm việc nhanh/ }));
    expect(box()).toHaveFocus();
    expect(box()).toHaveAttribute('enterkeyhint', 'send');
    expect(box()).toHaveAttribute('placeholder', 'Ôn từ vựng 30 phút #học mai');
    const group = sheet().getByRole('group', { name: 'Thuộc tính việc' });
    const names = within(group).getAllByRole('button').map((b) => b.textContent);
    expect(names).toEqual(['30 phút', 'Chưa xếp', 'Gấp']);
    expect(within(sheet().getByRole('group', { name: 'Nhãn' })).getByRole('button', { name: 'Học tập' })).toBeInTheDocument();
    expect(sheet().getByRole('button', { name: 'Thêm' })).toBeDisabled();
  });

  it('mở từ dòng "+ Thêm việc…" của Hộp việc; không còn ô ghi nhanh và nút ?', async () => {
    await open('/hop-viec');
    expect(screen.queryByRole('textbox', { name: 'Ghi nhanh việc' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cách gõ nhanh' })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm việc' }));
    expect(screen.getByRole('dialog', { name: 'Thêm việc' })).toBeInTheDocument();
    expect(box()).toHaveFocus();
  });

  it('mở từ Lịch: hai ô giờ bắt đầu – kết thúc, chỉ chip nhãn và gấp, nút "Thêm lúc HH:MM"', async () => {
    await openFromLich();
    expect(sheet().queryByRole('group', { name: 'Thuộc tính việc' })).toBeNull();
    expect(within(sheet().getByRole('group', { name: 'Nhãn' })).getByRole('button', { name: 'Gấp' })).toBeInTheDocument();
    expect((sheet().getByLabelText('Giờ bắt đầu') as HTMLInputElement).value).toMatch(/^\d\d:\d\d$/);
    expect(sheet().getByText('30p')).toBeInTheDocument();
    type('Họp nhóm');
    expect(sheet().getByRole('button', { name: /^Thêm lúc \d\d:\d\d$/ })).toBeEnabled();
  });

  it('gõ "45 phút #học mai gấp" thì chip tự cập nhật; thêm xong ra đúng việc', async () => {
    await open('/hop-viec');
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm việc' }));
    type('Ôn từ vựng 45 phút #học mai gấp');
    expect(chip(/^Thời lượng/)).toHaveTextContent('45 phút');
    expect(pickedLab()).toEqual([expect.stringContaining('Học tập')]);
    expect(chip(/^Ngày/)).toHaveTextContent('Mai');
    expect(chip(/^Gấp$/)).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(sheet().getByRole('button', { name: 'Thêm' }));
    expect(tasks()[0]).toMatchObject({ title: 'Ôn từ vựng', duration: 45, labelId: 'hoc', urgent: true, date: addDays(today(), 1), status: 'scheduled' });
  });

  it('chip đã chạm thắng câu: gõ 45 phút rồi chọn 15 thì ra 15 phút', async () => {
    await open('/hop-viec');
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm việc' }));
    type('Ôn từ vựng 45 phút');
    fireEvent.click(chip(/^Thời lượng/));
    fireEvent.click(sheet().getByRole('button', { name: '15' }));
    expect(chip(/^Thời lượng/)).toHaveTextContent('15 phút');
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(tasks()[0]).toMatchObject({ title: 'Ôn từ vựng', duration: 15 });
  });

  it('thêm xong: bảng không đóng, ô trống và còn focus, chip được nhớ, giá trị đọc từ câu không được nhớ; Enter thêm', async () => {
    await open('/hop-viec');
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm việc' }));
    fireEvent.click(sheet().getByRole('button', { name: 'Công việc' }));
    fireEvent.click(chip(/^Ngày/));
    fireEvent.click(sheet().getByRole('button', { name: 'Hôm nay' }));
    type('Việc một 45 phút gấp');
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(tasks()).toHaveLength(1);
    expect(tasks()[0]).toMatchObject({ title: 'Việc một', labelId: 'viec', duration: 45, urgent: true, date: today() });
    // bảng còn mở, ô trống, còn focus
    expect(screen.getByRole('dialog', { name: 'Thêm việc' })).toBeInTheDocument();
    expect(box()).toHaveValue('');
    expect(box()).toHaveFocus();
    expect(sheet().getByRole('status')).toHaveTextContent('Đã thêm “Việc một”');
    // nhớ nhãn và ngày đã chọn bằng chip; không nhớ 45 phút, gấp đọc từ câu
    expect(pickedLab()).toEqual([expect.stringContaining('Công việc')]);
    expect(chip(/^Ngày/)).toHaveTextContent('Hôm nay');
    expect(chip(/^Thời lượng/)).toHaveTextContent('30 phút');
    expect(chip(/^Gấp$/)).toHaveAttribute('aria-pressed', 'false');
    type('Việc hai');
    fireEvent.click(sheet().getByRole('button', { name: 'Thêm' }));
    expect(tasks()[0]).toMatchObject({ title: 'Việc hai', labelId: 'viec', date: today(), duration: 30 });
    expect(tasks()[0].urgent).toBeUndefined();
  });

  it('đóng bảng rồi mở lại thì mọi chip về mặc định', async () => {
    await open('/hop-viec');
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm việc' }));
    fireEvent.click(sheet().getByRole('button', { name: 'Học tập' }));
    fireEvent.click(chip(/^Gấp$/));
    type('Việc một');
    fireEvent.click(sheet().getByRole('button', { name: 'Thêm' }));
    fireEvent.click(sheet().getByRole('button', { name: 'Đóng' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Thêm việc' })).not.toBeInTheDocument());
    // Hộp việc đã có việc thì hàng Thêm việc ẩn; mở lại bằng nút Thêm ở thanh dưới
    fireEvent.click(screen.getByRole('button', { name: /^Thêm việc nhanh/ }));
    expect(pickedLab()).toEqual([]);
    expect(chip(/^Thời lượng/)).toHaveTextContent('30 phút');
    expect(chip(/^Ngày/)).toHaveTextContent('Chưa xếp');
    expect(chip(/^Gấp$/)).toHaveAttribute('aria-pressed', 'false');
  });

  it('Hoàn tác trong thông báo trên bảng gỡ đúng việc vừa thêm, một lần', async () => {
    await open('/hop-viec');
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm việc' }));
    type('Việc một');
    fireEvent.click(sheet().getByRole('button', { name: 'Thêm' }));
    type('Việc hai');
    fireEvent.click(sheet().getByRole('button', { name: 'Thêm' }));
    expect(tasks()).toHaveLength(2);
    fireEvent.click(sheet().getByRole('button', { name: 'Hoàn tác' }));
    expect(tasks().map((t) => t.title)).toEqual(['Việc một']);
    expect(sheet().queryByRole('button', { name: 'Hoàn tác' })).toBeNull();
    expect(box()).toHaveFocus();
  });

  it('dán nhiều dòng: "Thêm N việc", dòng đếm, MỘT bước hoàn tác; Enter vẫn là Thêm', async () => {
    await open('/hop-viec');
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm việc' }));
    type('- Gửi email 15p\n• Mua sữa\n1. Đọc paper 60p');
    expect(sheet().getByText('3 việc, mỗi dòng một việc')).toBeInTheDocument();
    fireEvent.click(sheet().getByRole('button', { name: 'Thêm 3 việc' }));
    expect(tasks().map((t) => t.title).sort()).toEqual(['Gửi email', 'Mua sữa', 'Đọc paper']);
    expect(box()).toHaveValue('');
    expect(sheet().getByRole('status')).toHaveTextContent('Đã thêm “3 việc”');
    fireEvent.click(sheet().getByRole('button', { name: 'Hoàn tác' }));
    expect(tasks()).toHaveLength(0);
  });

  it('"Họp 9h mai" vào Lịch lúc 09:00 ngày mai; "Học mỗi ngày 20h" tạo chuỗi lặp; câu có giờ hiện dòng ghi chú', async () => {
    await open('/hop-viec');
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm việc' }));
    type('Họp 9h mai');
    expect(sheet().getByText('Lúc 09:00')).toBeInTheDocument();
    fireEvent.click(sheet().getByRole('button', { name: 'Thêm' }));
    expect(tasks().find((t) => t.title === 'Họp')).toMatchObject({ status: 'scheduled', date: addDays(today(), 1), start: 540 });
    type('Học mỗi ngày 20h');
    expect(sheet().getByText(/Hằng ngày/)).toBeInTheDocument();
    fireEvent.click(sheet().getByRole('button', { name: 'Thêm' }));
    const { data } = useStore.getState();
    expect(data.taskSeries).toHaveLength(1);
    expect(data.taskSeries?.[0]).toMatchObject({ title: 'Học', cadence: 'daily', start: 1200 });
  });

  it('Lịch: thêm xong bảng còn mở, giờ nối đuôi việc trước, chip nhãn và thời lượng được nhớ', async () => {
    await openFromLich();
    const before = (sheet().getByRole('button', { name: /^Thêm lúc/ }).textContent ?? '').replace('Thêm lúc ', '');
    const [h, m] = before.split(':').map(Number);
    const end = h * 60 + m + 45;
    fireEvent.change(sheet().getByLabelText('Giờ kết thúc'), { target: { value: `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}` } });
    fireEvent.click(sheet().getByRole('button', { name: 'Học tập' }));
    type('Ôn bài');
    fireEvent.click(sheet().getByRole('button', { name: /^Thêm lúc/ }));
    const t = tasks().find((x) => x.title === 'Ôn bài')!;
    expect(t).toMatchObject({ status: 'scheduled', duration: 45, labelId: 'hoc', date: today() });
    expect(box()).toHaveValue('');
    expect(sheet().getByText('45p')).toBeInTheDocument();
    expect(pickedLab()).toEqual([expect.stringContaining('Học tập')]);
    const next = (sheet().getByRole('button', { name: /^Thêm lúc/ }).textContent ?? '').replace('Thêm lúc ', '');
    expect(next).not.toBe(before);
    expect(box()).toHaveFocus();
  });

  it('"Chi tiết ›" mở form đầy đủ điền sẵn tên, nhãn, thời lượng', async () => {
    await open('/hop-viec');
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm việc' }));
    type('Ôn từ vựng 45 phút #học');
    fireEvent.click(sheet().getByRole('button', { name: /^Chi tiết/ }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Thêm việc' })).not.toBeInTheDocument());
    const form = await screen.findByRole('dialog');
    expect(within(form).getByDisplayValue('Ôn từ vựng')).toBeInTheDocument();
    expect(within(form).getByDisplayValue('45')).toBeInTheDocument();
  });

  it('Esc và nút ✕ đóng bảng', async () => {
    await open('/hop-viec');
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm việc' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Thêm việc' })).not.toBeInTheDocument());
  });
});
