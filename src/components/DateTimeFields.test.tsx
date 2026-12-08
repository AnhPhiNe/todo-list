import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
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

describe('TimeInput trên máy cảm ứng: dùng bộ chọn giờ của máy', () => {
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

  it('là type=time (không bật bàn phím số), chữ hiển thị 24 giờ do app vẽ', () => {
    const { container } = render(<TimeHarness initial="14:30" />);
    const input = screen.getByLabelText('Giờ') as HTMLInputElement;
    expect(input.type).toBe('time');
    expect(input.inputMode).toBe('');
    expect(container.querySelector('.vi-clock')?.getAttribute('data-text')).toBe('14:30');
    fireEvent.change(input, { target: { value: '07:05' } });
    expect(screen.getByTestId('v')).toHaveTextContent('07:05');
    expect(container.querySelector('.vi-clock')?.getAttribute('data-text')).toBe('07:05');
  });
  it('chưa chọn thì hiện --:--, xóa thì ra chuỗi rỗng', () => {
    const { container } = render(<TimeHarness initial="08:00" />);
    fireEvent.change(screen.getByLabelText('Giờ'), { target: { value: '' } });
    expect(screen.getByTestId('v')).toBeEmptyDOMElement();
    expect(container.querySelector('.vi-clock')?.getAttribute('data-text')).toBe('--:--');
  });
});
