import { useRef, useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { caoPhim } from '../lib/banPhim';
import { BottomSheet, useTrangCon } from './BottomSheet';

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
    expect(caoPhim()).toBe(0);
    act(() => kb.show(320));
    expect(caoPhim()).toBe(320);
    unmount();
    expect(kb.overlaysContent).toBe(false);
    expect(caoPhim()).toBe(0);
  });

  it('giữ chế độ phủ khi còn một bảng khác đang mở', () => {    const kb = new FakeKeyboard();
    nav.virtualKeyboard = kb;
    const first = render(<Sheet />);
    const second = render(<Sheet />);
    act(() => kb.show(320));
    second.unmount();
    expect(kb.overlaysContent).toBe(true);
    expect(caoPhim()).toBe(320);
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

function Harness({ onClosed, other }: { onClosed?: () => void; other?: boolean }) {
  const [open, setOpen] = useState(true);
  const [second, setSecond] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>mở lại</button>
      <button onClick={() => { setOpen(false); setSecond(true); }}>đổi bảng</button>
      <BottomSheet open={open} onClose={() => { setOpen(false); onClosed?.(); }} label="Bảng thử">
        <div className="m-sheet-body" data-testid="body">
          <p>Nội dung</p>
          <input aria-label="Ô nhập" />
        </div>
      </BottomSheet>
      {other && (
        <BottomSheet open={second} onClose={() => setSecond(false)} label="Bảng thứ hai">
          <p>Bảng hai</p>
        </BottomSheet>
      )}
    </>
  );
}

function touch(el: Element, type: 'touchstart' | 'touchmove' | 'touchend', y: number, time = 0) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [{ clientX: 100, clientY: y }] });
  Object.defineProperty(event, 'timeStamp', { value: time });
  act(() => {
    el.dispatchEvent(event);
  });
  return event;
}

function surfaceOf(container: HTMLElement) {
  const surface = container.querySelector<HTMLElement>('.m-sheet-surface')!;
  vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 400, 390, 400));
  return surface;
}

describe('BottomSheet đóng có hiệu ứng', () => {
  afterEach(async () => {
    vi.useRealTimers();
    cleanup();
    // chờ các lần history.back() do bảng tự lùi khi gỡ (bất đồng bộ trong jsdom) xong rồi mới sang ca kế tiếp
    await new Promise((resolve) => setTimeout(resolve, 60));
    window.history.replaceState(null, '', '/');
  });

  it('giữ bảng thêm một nhịp để trượt xuống, trong lúc đó không nhận thao tác rồi mới gỡ', () => {
    vi.useFakeTimers();
    window.history.replaceState(null, '', '/');
    const onClosed = vi.fn();
    const { container } = render(<Harness onClosed={onClosed} />);
    fireEvent.click(container.querySelector('.m-sheet-backdrop')!);
    expect(onClosed).toHaveBeenCalledTimes(1);

    const surface = container.querySelector('.m-sheet-surface.is-closing');
    expect(surface).toBeInTheDocument();
    expect(surface).toHaveAttribute('inert');
    expect(surface).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Nội dung')).toBeInTheDocument();
    // bấm vào nền đang mờ đi không đóng lần nữa
    fireEvent.click(container.querySelector('.m-sheet-backdrop.is-closing')!);
    expect(onClosed).toHaveBeenCalledTimes(1);

    act(() => { vi.advanceTimersByTime(100); });
    expect(container.querySelector('.m-sheet-surface')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(200); });
    expect(container.querySelector('.m-sheet-surface')).not.toBeInTheDocument();
    expect(container.querySelector('.m-sheet-backdrop')).not.toBeInTheDocument();
  });

  it('mở lại khi đang đóng dở thì dựng bảng mới, không bị gỡ nhầm', () => {
    vi.useFakeTimers();
    window.history.replaceState(null, '', '/');
    const { container } = render(<Harness />);
    fireEvent.click(container.querySelector('.m-sheet-backdrop')!);
    act(() => { vi.advanceTimersByTime(80); });
    fireEvent.click(screen.getByText('mở lại'));
    expect(container.querySelector('.m-sheet-surface.is-closing')).not.toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(500); });
    expect(screen.getByRole('dialog', { name: 'Bảng thử' })).toBeInTheDocument();
  });

  it('đổi sang bảng khác trong cùng lượt render: bảng mới nhận được thao tác ngay, bảng cũ chỉ còn mờ dần', () => {
    window.history.replaceState(null, '', '/');
    const { container } = render(<Harness other />);
    fireEvent.click(screen.getByText('đổi bảng'));
    expect(screen.getByRole('dialog', { name: 'Bảng thứ hai' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Bảng thử' })).not.toBeInTheDocument();
    expect(container.querySelectorAll('.m-sheet-surface.is-closing')).toHaveLength(1);
  });

  it('phím Back (popstate) vẫn đóng bảng, không rời trang, rồi gỡ sau hiệu ứng', async () => {
    window.history.replaceState(null, '', '/');
    const onClosed = vi.fn();
    const { container } = render(<Harness onClosed={onClosed} />);
    expect((window.history.state as { sheetKey?: number } | null)?.sheetKey).toBeTypeOf('number');

    act(() => { window.history.back(); });
    await waitFor(() => expect(onClosed).toHaveBeenCalledTimes(1));
    expect(window.location.pathname).toBe('/');
    expect((window.history.state as { sheetKey?: number } | null)?.sheetKey).toBeUndefined();
    expect(container.querySelector('.m-sheet-surface.is-closing')).toBeInTheDocument();
    await waitFor(() => expect(container.querySelector('.m-sheet-surface')).not.toBeInTheDocument());
  });

  it('đóng bằng nút/nền thì tự lùi mục lịch sử đã đẩy', async () => {
    window.history.replaceState(null, '', '/');
    const { container } = render(<Harness />);
    expect((window.history.state as { sheetKey?: number } | null)?.sheetKey).toBeTypeOf('number');
    fireEvent.click(container.querySelector('.m-sheet-backdrop')!);
    await waitFor(() => expect((window.history.state as { sheetKey?: number } | null)?.sheetKey).toBeUndefined());
    expect(window.location.pathname).toBe('/');
  });
});

describe('BottomSheet vuốt xuống để đóng', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
    });

  it('kéo thanh nắm qua 30% chiều cao rồi thả thì đóng', () => {
    const onClosed = vi.fn();
    const { container } = render(<Harness onClosed={onClosed} />);
    const surface = surfaceOf(container);
    const grip = container.querySelector('.m-sheet-grip')!;
    touch(grip, 'touchstart', 100, 0);
    touch(grip, 'touchmove', 110, 16);
    const move = touch(grip, 'touchmove', 260, 600);
    expect(move.defaultPrevented).toBe(true);
    // bảng đi theo ngón tay: 260 - 110 = 150px (điểm bắt đầu kéo là lúc vượt ngưỡng nhúc nhích)
    expect(surface.style.transform).toBe('translateY(150px)');
    expect(surface).toHaveClass('is-dragging');
    touch(grip, 'touchend', 260, 1200);
    expect(onClosed).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.m-sheet-surface.is-closing')).toHaveStyle('--drag-y: 150px');
  });

  it('thả chưa tới ngưỡng và không nhanh thì bật về chỗ cũ', () => {
    const onClosed = vi.fn();
    const { container } = render(<Harness onClosed={onClosed} />);
    const surface = surfaceOf(container);
    const grip = container.querySelector('.m-sheet-grip')!;
    touch(grip, 'touchstart', 100, 0);
    touch(grip, 'touchmove', 110, 100);
    touch(grip, 'touchmove', 170, 800);
    expect(surface.style.transform).toBe('translateY(60px)');
    touch(grip, 'touchend', 170, 1500);
    expect(onClosed).not.toHaveBeenCalled();
    expect(surface.style.transform).toBe('');
    expect(surface).not.toHaveClass('is-dragging');
  });

  it('vuốt nhanh (flick) dù ngắn vẫn đóng', () => {
    const onClosed = vi.fn();
    const { container } = render(<Harness onClosed={onClosed} />);
    surfaceOf(container);
    const grip = container.querySelector('.m-sheet-grip')!;
    touch(grip, 'touchstart', 100, 0);
    touch(grip, 'touchmove', 110, 10);
    touch(grip, 'touchmove', 150, 40);
    touch(grip, 'touchend', 150, 50);
    expect(onClosed).toHaveBeenCalledTimes(1);
  });

  it('vuốt lên hoặc ngang không kéo bảng', () => {
    const onClosed = vi.fn();
    const { container } = render(<Harness onClosed={onClosed} />);
    const surface = surfaceOf(container);
    const body = screen.getByTestId('body');
    touch(body, 'touchstart', 300, 0);
    const move = touch(body, 'touchmove', 200, 20);
    expect(move.defaultPrevented).toBe(false);
    touch(body, 'touchmove', 400, 40);
    touch(body, 'touchend', 400, 60);
    expect(surface.style.transform).toBe('');
    expect(onClosed).not.toHaveBeenCalled();
  });

  it('nội dung đang cuộn xuống khỏi đỉnh thì vuốt xuống là cuộn, không đóng bảng', () => {
    const onClosed = vi.fn();
    const { container } = render(<Harness onClosed={onClosed} />);
    const surface = surfaceOf(container);
    const body = screen.getByTestId('body');
    body.style.overflowY = 'auto';
    Object.defineProperty(body, 'scrollTop', { value: 80, configurable: true });
    Object.defineProperty(body, 'scrollHeight', { value: 900, configurable: true });
    Object.defineProperty(body, 'clientHeight', { value: 300, configurable: true });
    touch(body, 'touchstart', 100, 0);
    const move = touch(body, 'touchmove', 400, 30);
    touch(body, 'touchend', 400, 40);
    expect(move.defaultPrevented).toBe(false);
    expect(surface.style.transform).toBe('');
    expect(onClosed).not.toHaveBeenCalled();
  });

  it('nội dung đang ở đỉnh thì kéo xuống được; bắt đầu từ ô nhập hoặc khi bàn phím mở thì không', () => {
    const onClosed = vi.fn();
    const { container } = render(<Harness onClosed={onClosed} />);
    const surface = surfaceOf(container);
    const body = screen.getByTestId('body');
    const input = screen.getByLabelText('Ô nhập');

    touch(input, 'touchstart', 100, 0);
    const onField = touch(input, 'touchmove', 400, 30);
    touch(input, 'touchend', 400, 40);
    expect(onField.defaultPrevented).toBe(false);
    expect(onClosed).not.toHaveBeenCalled();

    act(() => window.__nhipPhim!(300));
    touch(body, 'touchstart', 100, 100);
    const withKeyboard = touch(body, 'touchmove', 400, 130);
    touch(body, 'touchend', 400, 140);
    expect(withKeyboard.defaultPrevented).toBe(false);
    expect(onClosed).not.toHaveBeenCalled();
    act(() => window.__nhipPhim!(0));

    touch(body, 'touchstart', 100, 200);
    touch(body, 'touchmove', 110, 210);
    touch(body, 'touchmove', 330, 500);
    expect(surface.style.transform).toBe('translateY(220px)');
    touch(body, 'touchend', 330, 800);
    expect(onClosed).toHaveBeenCalledTimes(1);
  });

  it('nếu bên ngoài không đóng sau khi thả (cần xác nhận) thì bảng bật về chỗ cũ', () => {
    vi.useFakeTimers();
    const { container } = render(
      <BottomSheet open label="Có xác nhận" onClose={() => {}}>
        <p>Chưa lưu</p>
      </BottomSheet>,
    );
    const surface = surfaceOf(container);
    const grip = container.querySelector('.m-sheet-grip')!;
    touch(grip, 'touchstart', 100, 0);
    touch(grip, 'touchmove', 110, 10);
    touch(grip, 'touchmove', 300, 600);
    touch(grip, 'touchend', 300, 900);
    expect(surface.style.transform).toBe('translateY(190px)');
    act(() => { vi.advanceTimersByTime(200); });
    expect(surface.style.transform).toBe('');
    vi.useRealTimers();
  });
});

describe('trang con trong bảng', () => {
  // bảng ở bài kiểm trước vừa đóng: cú tự lùi lịch sử của nó còn hiệu lực tối đa 400 ms
  beforeEach(() => new Promise<void>((r) => setTimeout(r, 450)));

  function TrongBang({ dong }: { dong: () => void }) {
    const [con, setCon] = useState(false);
    const lui = useTrangCon(con, () => setCon(false));
    return (
      <>
        <p>{con ? 'trang con' : 'trang chính'}</p>
        <button onClick={() => setCon(true)}>vào</button>
        <button onClick={lui}>quay lại</button>
        <button onClick={dong}>đóng</button>
      </>
    );
  }
  function Bang() {
    const [mo, setMo] = useState(true);
    return (
      <BottomSheet open={mo} label="Cài đặt" onClose={() => setMo(false)}>
        <TrongBang dong={() => setMo(false)} />
      </BottomSheet>
    );
  }
  const khoa = () => (window.history.state as { sheetKey?: number } | null)?.sheetKey;

  it('Back về trang chính của bảng, Back lần nữa mới đóng; nút Quay lại cũng vậy', async () => {
    window.history.replaceState(null, '', '/');
    render(<Bang />);
    fireEvent.click(screen.getByText('vào'));
    expect(screen.getByText('trang con')).toBeInTheDocument();
    act(() => window.history.back());
    await waitFor(() => expect(screen.getByText('trang chính')).toBeInTheDocument());
    fireEvent.click(screen.getByText('vào'));
    fireEvent.click(screen.getByText('quay lại'));
    expect(screen.getByText('trang chính')).toBeInTheDocument(); // đổi ngay, không đợi lịch sử
    await waitFor(() => expect((window.history.state as { sheetSub?: number } | null)?.sheetSub).toBeUndefined());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    act(() => window.history.back());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('đóng thẳng từ trang con thì lịch sử về lại đúng trang đang xem', async () => {
    window.history.replaceState({ goc: 1 }, '', '/');
    render(<Bang />);
    fireEvent.click(screen.getByText('vào'));
    fireEvent.click(screen.getByText('đóng'));
    await waitFor(() => expect(khoa()).toBeUndefined());
    expect((window.history.state as { goc?: number }).goc).toBe(1);
  });
});
