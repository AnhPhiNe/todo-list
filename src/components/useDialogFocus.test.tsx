import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { useBackDong } from '../mobile/BottomSheet';
import { useDialogFocus } from './useDialogFocus';

function Man({ mo }: { mo: () => void }) {
  const [open, setOpen] = useState(true);
  const dong = () => setOpen(false);
  const ref = useDialogFocus(open, dong);
  useBackDong(open, dong);
  return (
    <>
      <button type="button" onClick={mo}>Thêm</button>
      {open && <div ref={ref} role="dialog" aria-label="Form"><button type="button" onClick={dong}>Lưu</button></div>}
    </>
  );
}
const cham = (el: HTMLElement, x: number, y: number) => {
  fireEvent(el, new MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y }));
  fireEvent.click(el, { clientX: x, clientY: y });
};

beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
afterEach(() => void vi.useRealTimers());

it('phím Back đóng hộp, không rời trang', () => {
  render(<Man mo={() => {}} />);
  expect((history.state as { sheetKey?: number }).sheetKey).toBeTruthy();
  fireEvent(window, new PopStateEvent('popstate', { state: null }));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('chạm đúp nút Lưu: cú thứ hai rơi trúng nút bên dưới thì bỏ qua, chỗ khác hoặc sau đó vẫn bấm được', () => {
  const mo = vi.fn();
  render(<Man mo={mo} />);
  cham(screen.getByText('Lưu'), 200, 700);
  expect(screen.queryByRole('dialog')).toBeNull();
  cham(screen.getByText('Thêm'), 203, 702);
  expect(mo).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Thêm')); // Enter trên bàn phím
  expect(mo).toHaveBeenCalledTimes(1);
  cham(screen.getByText('Thêm'), 40, 700);
  expect(mo).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(400);
  cham(screen.getByText('Thêm'), 203, 702);
  expect(mo).toHaveBeenCalledTimes(3);
});
