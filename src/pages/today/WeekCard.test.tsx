import { fireEvent, render, renderHook, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { WeekCard } from './WeekCard';
import { useWeekCard } from '../../lib/useWeekCard';
import type { WeekSummary } from '../../lib/insights';
import { useStore } from '../../store/store';
import { emptyData } from '../../store/seed';
import { addDays } from '../../lib/time';

const summary: WeekSummary = {
  bloomed: 12,
  prevBloomed: 8,
  focusMinutes: 380,
  prevFocusMinutes: 310,
  focusDelta: 70,
  bestHabit: { name: 'Thiền', days: 6 },
  hasPrev: true,
};

describe('thẻ Tuần qua', () => {
  it('hiện ba con số, chênh lệch, liên kết Xem chi tiết và nút đóng', () => {
    const onDismiss = vi.fn();
    render(
      <MemoryRouter>
        <WeekCard summary={summary} onDismiss={onDismiss} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Tuần qua' })).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('6g20')).toBeInTheDocument();
    expect(screen.getByText('1g10 nhiều hơn 7 ngày trước')).toBeInTheDocument();
    expect(screen.getByText('6/7')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem chi tiết' })).toHaveAttribute('href', '/thong-ke?r=7');
    fireEvent.click(screen.getByRole('button', { name: /Ẩn thẻ Tuần qua/ }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('không có thói quen hay chênh lệch thì bỏ dòng đó', () => {
    render(
      <MemoryRouter>
        <WeekCard summary={{ ...summary, focusDelta: null, bestHabit: null }} onDismiss={() => undefined} />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/7 ngày trước/)).not.toBeInTheDocument();
    expect(screen.queryByText(/giữ tốt nhất/)).not.toBeInTheDocument();
  });
});

describe('useWeekCard', () => {
  const monday = '2026-11-23';

  beforeEach(() => {
    localStorage.clear();
    const d = emptyData();
    useStore.setState({
      data: {
        ...d,
        focus: [
          { id: 'a', date: monday, start: 540, minutes: 60, title: 't', labelId: 'hoc' },
          { id: 'b', date: addDays(monday, -8), start: 540, minutes: 30, title: 't', labelId: 'hoc' },
        ],
      },
    });
  });

  it('hiện vào thứ hai khi tuần trước có dữ liệu, đóng thì nhớ theo tuần ISO', () => {
    const { result, rerender } = renderHook(({ day }) => useWeekCard(day), { initialProps: { day: monday } });
    expect(result.current.visible).toBe(true);
    act(() => result.current.dismiss());
    expect(result.current.visible).toBe(false);
    expect(localStorage.getItem('nhip.weekcard.dismissed')).toBe('2026-W48');
    rerender({ day: '2026-11-24' });
    expect(result.current.visible).toBe(false);
    rerender({ day: '2026-12-01' }); // thứ ba tuần kế: phiên 23/11 nằm trong 7 ngày trước đó, và tuần mới chưa đóng
    expect(result.current.visible).toBe(true);
  });

  it('ẩn từ thứ tư, kể cả chưa đóng', () => {
    const { result } = renderHook(() => useWeekCard('2026-11-25'));
    expect(result.current.visible).toBe(false);
  });

  it('localStorage bị chặn thì vẫn đóng được trong phiên xem', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(() => useWeekCard(monday));
    act(() => result.current.dismiss());
    expect(result.current.visible).toBe(false);
    spy.mockRestore();
  });
});
