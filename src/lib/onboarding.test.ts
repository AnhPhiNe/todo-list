import { act, renderHook } from '@testing-library/react';
import { GUIDE_STEPS, closeGuide, guideDecided, guideProgress, isEmptyData, markAskedAssistant, startGuide, useGuideFlags } from './onboarding';
import type { Task } from '../store/types';

const task = (over: Partial<Task>): Task => ({ id: 'a', title: 'Việc', labelId: 'hoc', duration: 30, status: 'inbox', createdAt: '2026-12-08', ...over });

describe('Bắt đầu với Nhịp', () => {
  beforeEach(() => localStorage.clear());

  it('đủ 5 bước, mỗi bước có đường dẫn và chỗ chỉ cho cả máy tính lẫn điện thoại', () => {
    expect(GUIDE_STEPS.map((s) => s.id)).toEqual(['add', 'schedule', 'done', 'habit', 'ask']);
    for (const s of GUIDE_STEPS) {
      expect(s.path.desktop.startsWith('/') && s.path.mobile.startsWith('/')).toBe(true);
      expect(s.target.desktop && s.target.mobile && s.tip.desktop && s.tip.mobile).toBeTruthy();
    }
  });

  it('tự đánh dấu bước theo dữ liệu', () => {
    const none = guideProgress({ tasks: [], habits: [] }, false);
    expect(Object.values(none).every((v) => !v)).toBe(true);
    const p = guideProgress(
      {
        tasks: [task({ id: 'x' }), task({ id: 'y', status: 'scheduled', date: '2026-12-08', start: 540 }), task({ id: 'z', status: 'done' })],
        habits: [{ id: 'h', name: 'Chạy', labelId: 'sk', perWeek: 3, log: {} } as never],
      },
      true,
    );
    expect(p).toEqual({ add: true, schedule: true, done: true, habit: true, ask: true });
    // khối nhắc thói quen có giờ không tính là tự xếp giờ
    expect(guideProgress({ tasks: [task({ status: 'scheduled', date: '2026-12-08', start: 420, habitId: 'h' })], habits: [] }, false).schedule).toBe(false);
  });

  it('bật, tắt, nhớ đã hỏi Trợ lý; hook cập nhật ngay', () => {
    const { result } = renderHook(() => useGuideFlags());
    expect(result.current).toEqual({ on: false, asked: false });
    expect(guideDecided()).toBe(false);
    act(() => startGuide());
    expect(result.current.on).toBe(true);
    act(() => markAskedAssistant());
    expect(result.current.asked).toBe(true);
    act(() => closeGuide());
    expect(result.current.on).toBe(false);
    expect(guideDecided()).toBe(true);
  });

  it('dữ liệu trống là tài khoản mới', () => {
    expect(isEmptyData({ tasks: [], habits: [], goals: [] })).toBe(true);
    expect(isEmptyData({ tasks: [task({})], habits: [], goals: [] })).toBe(false);
  });
});
