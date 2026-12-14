import { act, renderHook } from '@testing-library/react';
import { GUIDE_AUTOHIDE_MS, GUIDE_STEPS, closeGuide, guideDecided, guideFinishedAt, guideProgress, guideVisible, isEmptyData, markAskedAssistant, markGuideFinished, startGuide, useGuideFlags } from './onboarding';
import type { Task } from '../store/types';

const task = (over: Partial<Task>): Task => ({ id: 'a', title: 'Việc', labelId: 'hoc', duration: 30, status: 'inbox', createdAt: '2026-12-08', ...over });

describe('Bắt đầu với Nhịp', () => {
  beforeEach(() => localStorage.clear());

  it('đủ 4 bước (không còn bước hỏi Trợ lý), mỗi bước có đường dẫn và chỗ chỉ cho cả máy tính lẫn điện thoại', () => {
    expect(GUIDE_STEPS.map((s) => s.id)).toEqual(['add', 'schedule', 'done', 'habit']);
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
    // cờ "đã hỏi Trợ lý" không còn được tính
    expect(p).toEqual({ add: true, schedule: true, done: true, habit: true });
    // khối nhắc thói quen có giờ không tính là tự xếp giờ
    expect(guideProgress({ tasks: [task({ status: 'scheduled', date: '2026-12-08', start: 420, habitId: 'h' })], habits: [] }, false).schedule).toBe(false);
  });

  it('bật, tắt, nhớ đã hỏi Trợ lý; hook cập nhật ngay', () => {
    const { result } = renderHook(() => useGuideFlags());
    expect(result.current).toEqual({ on: false, asked: false, finishedAt: null });
    expect(guideDecided()).toBe(false);
    act(() => startGuide());
    expect(result.current.on).toBe(true);
    act(() => markAskedAssistant());
    expect(result.current.asked).toBe(true);
    act(() => closeGuide());
    expect(result.current.on).toBe(false);
    expect(guideDecided()).toBe(true);
  });

  it('xong cả 4 bước thì ghi lúc xong một lần, sau 24 giờ dải tự ẩn, bật lại thì đếm lại', () => {
    expect(guideFinishedAt()).toBeNull();
    act(() => startGuide());
    markGuideFinished(1000);
    markGuideFinished(9999);
    expect(guideFinishedAt()).toBe(1000);
    expect(localStorage.getItem('nhip-start-xong')).toBe('1000');
    expect(guideVisible(true, true, 1000, 1000 + GUIDE_AUTOHIDE_MS)).toBe(true);
    expect(guideVisible(true, true, 1000, 1001 + GUIDE_AUTOHIDE_MS)).toBe(false);
    // chưa xong 4 bước thì không tự ẩn; tắt thì không hiện
    expect(guideVisible(true, false, 1000, 1001 + GUIDE_AUTOHIDE_MS)).toBe(true);
    expect(guideVisible(false, false, null, 0)).toBe(false);
    act(() => startGuide());
    expect(guideFinishedAt()).toBeNull();
  });

  it('dữ liệu trống là tài khoản mới', () => {
    expect(isEmptyData({ tasks: [], habits: [], goals: [] })).toBe(true);
    expect(isEmptyData({ tasks: [task({})], habits: [], goals: [] })).toBe(false);
  });
});
