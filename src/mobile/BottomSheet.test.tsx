import { useRef } from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BottomSheet } from './BottomSheet';

class FakeKeyboard extends EventTarget {
  overlaysContent = false;
  boundingRect = new DOMRect(0, 0, 0, 0);
  show(height: number) {
    this.boundingRect = new DOMRect(0, 800 - height, 390, height);
    this.dispatchEvent(new Event('geometrychange'));
  }
}

function Sheet({ onFocusMode }: { onFocusMode?: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <BottomSheet open label="Thêm lịch mới" onClose={() => {}} initialFocus={input}>
      <input ref={input} aria-label="Tên việc" onFocus={onFocusMode} />
    </BottomSheet>
  );
}

const nav = navigator as Navigator & { virtualKeyboard?: FakeKeyboard };

afterEach(() => {
  delete nav.virtualKeyboard;
  document.documentElement.style.removeProperty('--kb');
});

describe('BottomSheet với bàn phím ảo', () => {
  it('bật chế độ phủ trước khi ô nhập nhận focus và nâng bảng theo độ cao bàn phím trong một bước', () => {
    const kb = new FakeKeyboard();
    nav.virtualKeyboard = kb;
    let overlayAtFocus: boolean | null = null;
    const { unmount } = render(<Sheet onFocusMode={() => { overlayAtFocus = kb.overlaysContent; }} />);
    expect(screen.getByLabelText('Tên việc')).toHaveFocus();
    // trang không bị co lại sau khi bàn phím mở xong (cú đẩy thứ hai trên Android)
    expect(overlayAtFocus).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--kb')).toBe('0px');
    act(() => kb.show(320));
    expect(document.documentElement.style.getPropertyValue('--kb')).toBe('320px');
    unmount();
    expect(kb.overlaysContent).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--kb')).toBe('');
  });

  it('giữ chế độ phủ khi còn một bảng khác đang mở', () => {
    const kb = new FakeKeyboard();
    nav.virtualKeyboard = kb;
    const first = render(<Sheet />);
    const second = render(<Sheet />);
    act(() => kb.show(320));
    second.unmount();
    expect(kb.overlaysContent).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--kb')).toBe('320px');
    first.unmount();
    expect(kb.overlaysContent).toBe(false);
    // đóng theo thứ tự ngược lại vẫn trả về giá trị ban đầu
    const a = render(<Sheet />);
    const b = render(<Sheet />);
    a.unmount();
    expect(kb.overlaysContent).toBe(true);
    b.unmount();
    expect(kb.overlaysContent).toBe(false);
  });
});
