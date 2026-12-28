import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { docSo, NutGio } from '../ui/GioXoay';
import { DateInput, TimeInput } from './DateTimeFields';

function DateHarness({ initial = '' }: { initial?: string }) {
  const [v, setV] = useState(initial);
  return (
    <label>
      <span>Ngày làm</span>
      <DateInput value={v} onChange={setV} />
      <output data-testid="v">{v}</output>
    </label>
  );
}

function TimeHarness({ initial = '' }: { initial?: string }) {
  const [v, setV] = useState(initial);
  return (
    <>
      <TimeInput aria-label="Giờ" value={v} onChange={setV} />
      <output data-testid="v">{v}</output>
    </>
  );
}

describe('DateInput: hiện ngày kiểu Việt, không theo locale trình duyệt', () => {
  it('nhãn bao ngoài vẫn gọi đúng tên ô; chữ hiển thị là "T2 7/12"', () => {
    const { container } = render(<DateHarness initial="2026-12-07" />);
    const input = screen.getByLabelText('Ngày làm') as HTMLInputElement;
    expect(input.type).toBe('date');
    expect(input.lang).toBe('vi');
    expect(container.querySelector('.vi-date')?.getAttribute('data-text')).toMatch(/^T2 7\/12(\/2026)?$/);
    fireEvent.change(input, { target: { value: '2027-03-07' } });
    expect(screen.getByTestId('v')).toHaveTextContent('2027-03-07');
    expect(container.querySelector('.vi-date')?.getAttribute('data-text')).toMatch(/^CN 7\/3(\/2027)?$/);
  });
  it('chưa chọn thì hiện chữ gợi ý', () => {
    const { container } = render(<DateHarness />);
    expect(container.querySelector('.vi-date')?.getAttribute('data-text')).toBe('Chọn ngày');
  });
});

describe('TimeInput: ô giờ 24 giờ', () => {
  it('là ô chữ (không phải type=time), gõ "1430" ra 14:30', () => {
    render(<TimeHarness />);
    const input = screen.getByLabelText('Giờ') as HTMLInputElement;
    expect(input.type).toBe('text');
    fireEvent.change(input, { target: { value: '1430' } });
    expect(screen.getByTestId('v')).toHaveTextContent('14:30');
  });
  it('gõ "9h" rồi rời ô thì chốt 09:00; gõ bậy thì giữ giá trị cũ', () => {
    render(<TimeHarness initial="08:00" />);
    const input = screen.getByLabelText('Giờ') as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '9h' } });
    expect(screen.getByTestId('v')).toHaveTextContent('08:00');
    fireEvent.blur(input);
    expect(screen.getByTestId('v')).toHaveTextContent('09:00');
    expect(input.value).toBe('09:00');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '99' } });
    fireEvent.blur(input);
    expect(input.value).toBe('09:00');
  });
  it('xóa trống thì ra chuỗi rỗng', () => {
    render(<TimeHarness initial="08:00" />);
    fireEvent.change(screen.getByLabelText('Giờ'), { target: { value: '' } });
    expect(screen.getByTestId('v')).toBeEmptyDOMElement();
  });
});

describe('TimeInput trên máy cảm ứng: chọn giờ bằng bánh xe', () => {
  const original = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((q: string) => ({
      matches: q.includes('pointer: coarse'),
      media: q,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = original;
  });

  it('gõ giờ bằng số: 820 là 08:20, chưa đủ số thì chưa Xong, đọc rõ sáng chiều', () => {
    render(<TimeHarness initial="14:30" />);
    fireEvent.click(screen.getByRole('button', { name: 'Giờ: 14:30' }));
    const bang = within(screen.getByRole('dialog', { name: 'Giờ' }));
    const go = (s: string) => [...s].forEach((x) => fireEvent.click(bang.getByRole('button', { name: x })));
    go('82');
    expect(bang.getByText('Gõ thêm một số')).toBeInTheDocument();
    expect(bang.getByRole('button', { name: 'Xong' })).toBeDisabled();
    go('0');
    expect(bang.getByText('8 giờ 20 sáng')).toBeInTheDocument();
    fireEvent.click(bang.getByRole('button', { name: 'Xong' }));
    expect(screen.getByTestId('v')).toHaveTextContent('08:20');
  });
  it.each([['8', 480], ['17', 1020], ['1730', 1050], ['0730', 450], ['125', 85], ['0', 0], ['99', null], ['2460', null], ['25', null], ['173', null]] as const)('docSo %s', (t, m) => {
    expect(docSo(t).m).toBe(m);
  });
  it('docSo 24 chỉ dùng cho giờ kết thúc', () => {
    expect(docSo('24').m).toBeNull();
    expect(docSo('2400', true).m).toBe(1440);
  });
  it('đổi sang bánh xe: chọn giờ, phút rồi Xong', () => {
    render(<TimeHarness initial="14:30" />);
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Giờ: 14:30' }));
    const bang = within(screen.getByRole('dialog', { name: 'Giờ' }));
    fireEvent.click(bang.getByRole('button', { name: 'Xoay để chọn' }));
    fireEvent.click(within(bang.getByRole('spinbutton', { name: 'Giờ' })).getByText('07'));
    fireEvent.click(within(bang.getByRole('spinbutton', { name: 'Phút' })).getByText('05'));
    fireEvent.click(bang.getByRole('button', { name: 'Xong' }));
    expect(screen.getByTestId('v')).toHaveTextContent('07:05');
  });
  it('giờ kết thúc: báo độ dài, không cho chọn trước giờ bắt đầu, tới được 24:00', () => {
    const chon = vi.fn();
    render(<NutGio label="Giờ kết thúc" value="23:00" tu={22 * 60 + 30} onPick={chon} />);
    fireEvent.click(screen.getByRole('button', { name: 'Giờ kết thúc: 23:00' }));
    const bang = within(screen.getByRole('dialog'));
    expect(bang.getByText('Dài 30 phút')).toBeInTheDocument();
    fireEvent.click(bang.getByRole('button', { name: '22' }));
    expect(bang.getByRole('button', { name: 'Xong' })).toBeDisabled();
    expect(bang.getByText('Phải sau 22:30')).toBeInTheDocument();
    fireEvent.click(bang.getByRole('button', { name: '24' }));
    fireEvent.click(bang.getByRole('button', { name: 'Xong' }));
    expect(chon).toHaveBeenCalledWith('24:00');
  });
});
