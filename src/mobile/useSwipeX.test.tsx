import { act, fireEvent, render } from '@testing-library/react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { decideSwipe, lockAxis, SWIPE_EDGE_PX, useHorizontalSwipe } from './useSwipeX';

function Harness({ enabled = true, onSwipe, onClick }: { enabled?: boolean; onSwipe: (d: -1 | 1) => void; onClick?: () => void }) {
  const h = useHorizontalSwipe({ enabled, onSwipe });
  return (
    <div data-testid="root" {...h}>
      <button type="button" data-testid="btn" onClick={onClick}>Một hàng</button>
      <input data-testid="input" />
      <div data-testid="rail" style={{ overflowX: 'auto' }}><span data-testid="chip">chip</span></div>
      <div data-testid="scroller"><p data-testid="inner">nội dung</p></div>
      <div data-no-swipe><span data-testid="noswipe">x</span></div>
      {createPortal(<div data-testid="portal">bảng</div>, document.body)}
    </div>
  );
}

const tp = (el: Element, x: number, y: number, id = 1) => ({ identifier: id, clientX: x, clientY: y, target: el });

function touchSwipe(el: Element, x1: number, y1: number, x2: number, y2: number, steps = 6) {
  fireEvent.touchStart(el, { touches: [tp(el, x1, y1)], changedTouches: [tp(el, x1, y1)] });
  for (let i = 1; i <= steps; i++) {
    const x = x1 + ((x2 - x1) * i) / steps;
    const y = y1 + ((y2 - y1) * i) / steps;
    fireEvent.touchMove(el, { touches: [tp(el, x, y)], changedTouches: [tp(el, x, y)] });
  }
  fireEvent.touchEnd(el, { touches: [], changedTouches: [tp(el, x2, y2)] });
}

describe('decideSwipe / lockAxis', () => {
  it('chốt trục sau 10px theo chiều trội', () => {
    expect(lockAxis(6, 3)).toBeNull();
    expect(lockAxis(12, 4)).toBe('x');
    expect(lockAxis(-4, 12)).toBe('y');
  });

  it('trục dọc đã chốt thì không bao giờ đổi, dù cuối cùng lệch ngang nhiều', () => {
    expect(decideSwipe(-120, 20, 'y')).toBe(0);
    expect(decideSwipe(-120, 20, 'x')).toBe(1);
    expect(decideSwipe(90, 10, 'x')).toBe(-1);
  });

  it('lướt nhanh ngắn vẫn đổi, chậm và ngắn thì không', () => {
    expect(decideSwipe(-30, 4, 'x', 0.1)).toBe(0);
    expect(decideSwipe(-30, 4, 'x', 0.6)).toBe(1);
    expect(decideSwipe(-20, 2, 'x', 2)).toBe(0);
  });
});

describe('useHorizontalSwipe (chạm)', () => {
  it('vuốt trái/phải gọi onSwipe(1/-1), kể cả khi bắt đầu trên nút, và chặn click sau đó', () => {
    const onSwipe = vi.fn();
    const onClick = vi.fn();
    const { getByTestId } = render(<Harness onSwipe={onSwipe} onClick={onClick} />);
    touchSwipe(getByTestId('root'), 300, 200, 150, 215);
    expect(onSwipe).toHaveBeenLastCalledWith(1);
    touchSwipe(getByTestId('btn'), 120, 200, 260, 190);
    expect(onSwipe).toHaveBeenLastCalledWith(-1);
    fireEvent.click(getByTestId('btn'), { detail: 1 });
    expect(onClick).not.toHaveBeenCalled();
    expect(onSwipe).toHaveBeenCalledTimes(2);
  });

  it('pointercancel của ngón tay (trình duyệt bắt đầu cuộn) không nuốt cú vuốt', () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(<Harness onSwipe={onSwipe} />);
    const root = getByTestId('root');
    fireEvent.pointerDown(root, { pointerId: 5, pointerType: 'touch', clientX: 300, clientY: 200, isPrimary: true, button: 0 });
    fireEvent.touchStart(root, { touches: [tp(root, 300, 200)], changedTouches: [tp(root, 300, 200)] });
    fireEvent.pointerCancel(root, { pointerId: 5, pointerType: 'touch' });
    fireEvent.touchMove(root, { touches: [tp(root, 250, 204)], changedTouches: [tp(root, 250, 204)] });
    fireEvent.touchEnd(root, { touches: [], changedTouches: [tp(root, 200, 206)] });
    expect(onSwipe).toHaveBeenCalledWith(1);
  });

  it('bắt đầu dọc thì là cuộn: không đổi dù sau đó trượt ngang', () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(<Harness onSwipe={onSwipe} />);
    const root = getByTestId('root');
    fireEvent.touchStart(root, { touches: [tp(root, 200, 300)], changedTouches: [tp(root, 200, 300)] });
    fireEvent.touchMove(root, { touches: [tp(root, 202, 280)], changedTouches: [tp(root, 202, 280)] });
    fireEvent.touchMove(root, { touches: [tp(root, 90, 270)], changedTouches: [tp(root, 90, 270)] });
    fireEvent.touchEnd(root, { touches: [], changedTouches: [tp(root, 80, 268)] });
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it('bỏ qua cú chạm sát mép (vuốt lùi trang iOS), hai ngón, ô nhập, vùng cuộn ngang, data-no-swipe và cổng', () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(<Harness onSwipe={onSwipe} />);
    const root = getByTestId('root');
    touchSwipe(root, SWIPE_EDGE_PX - 6, 200, 220, 200);
    touchSwipe(root, window.innerWidth - 8, 200, window.innerWidth - 220, 200);
    touchSwipe(getByTestId('input'), 300, 200, 120, 200);
    touchSwipe(getByTestId('noswipe'), 300, 200, 120, 200);
    touchSwipe(getByTestId('portal'), 300, 200, 120, 200);

    const rail = getByTestId('rail');
    Object.defineProperty(rail, 'scrollWidth', { configurable: true, value: 600 });
    Object.defineProperty(rail, 'clientWidth', { configurable: true, value: 300 });
    touchSwipe(getByTestId('chip'), 300, 200, 120, 200);

    // hai ngón (thu phóng)
    fireEvent.touchStart(root, { touches: [tp(root, 300, 200), tp(root, 200, 200, 2)], changedTouches: [tp(root, 200, 200, 2)] });
    fireEvent.touchMove(root, { touches: [tp(root, 120, 200), tp(root, 260, 200, 2)], changedTouches: [] });
    fireEvent.touchEnd(root, { touches: [], changedTouches: [tp(root, 120, 200)] });

    expect(onSwipe).not.toHaveBeenCalled();
  });

  it('vùng cuộn dọc bên trong đã cuộn thật thì không đổi', () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(<Harness onSwipe={onSwipe} />);
    const scroller = getByTestId('scroller');
    Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 900 });
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 300 });
    const inner = getByTestId('inner');
    fireEvent.touchStart(inner, { touches: [tp(inner, 300, 200)], changedTouches: [tp(inner, 300, 200)] });
    fireEvent.touchMove(inner, { touches: [tp(inner, 280, 196)], changedTouches: [tp(inner, 280, 196)] });
    scroller.scrollTop = 40;
    fireEvent.touchEnd(inner, { touches: [], changedTouches: [tp(inner, 150, 210)] });
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it('bị tắt giữa cú vuốt (vd vào giữ-kéo) thì bỏ hẳn cú vuốt đó', () => {
    const onSwipe = vi.fn();
    function Toggle() {
      const [on, setOn] = useState(true);
      return (
        <>
          <button type="button" data-testid="off" onClick={() => setOn(false)} />
          <button type="button" data-testid="on" onClick={() => setOn(true)} />
          <Harness enabled={on} onSwipe={onSwipe} />
        </>
      );
    }
    const { getByTestId } = render(<Toggle />);
    const root = getByTestId('root');
    fireEvent.touchStart(root, { touches: [tp(root, 300, 200)], changedTouches: [tp(root, 300, 200)] });
    fireEvent.touchMove(root, { touches: [tp(root, 280, 200)], changedTouches: [tp(root, 280, 200)] });
    act(() => getByTestId('off').click());
    act(() => getByTestId('on').click());
    fireEvent.touchEnd(root, { touches: [], changedTouches: [tp(root, 120, 200)] });
    expect(onSwipe).not.toHaveBeenCalled();
  });
});

describe('useHorizontalSwipe (chuột/bút)', () => {
  it('kéo ngang bằng chuột đổi và chặn click; pointer loại touch không tính hai lần', () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(<Harness onSwipe={onSwipe} />);
    const root = getByTestId('root');
    fireEvent.pointerDown(root, { pointerId: 1, pointerType: 'mouse', clientX: 300, clientY: 200, button: 0, isPrimary: true });
    fireEvent.pointerMove(root, { pointerId: 1, pointerType: 'mouse', clientX: 280, clientY: 202 });
    fireEvent.pointerUp(root, { pointerId: 1, pointerType: 'mouse', clientX: 180, clientY: 205 });
    expect(onSwipe).toHaveBeenCalledTimes(1);

    fireEvent.pointerDown(root, { pointerId: 2, pointerType: 'touch', clientX: 300, clientY: 200, button: 0, isPrimary: true });
    fireEvent.touchStart(root, { touches: [tp(root, 300, 200)], changedTouches: [tp(root, 300, 200)] });
    fireEvent.touchMove(root, { touches: [tp(root, 200, 200)], changedTouches: [tp(root, 200, 200)] });
    fireEvent.pointerUp(root, { pointerId: 2, pointerType: 'touch', clientX: 150, clientY: 200 });
    fireEvent.touchEnd(root, { touches: [], changedTouches: [tp(root, 150, 200)] });
    expect(onSwipe).toHaveBeenCalledTimes(2);
  });
});
