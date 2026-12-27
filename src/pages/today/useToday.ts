import { useEffect, useMemo, useState } from 'react';
import { RUN_EVENT, loadRun } from '../../store/focus';
import { stateOf, type DayTask, type TodayResult } from '../../lib/todayState';
import { guideProgress, isEmptyData, useGuideFlags } from '../../lib/onboarding';
import type { FocusTarget } from '../../lib/focus';
import { addDays } from '../../lib/time';
import { useClock } from '../../lib/useClock';
import { useAuth } from '../../store/auth';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';

/** Phiên tập trung đang chạy (chưa hết giờ), cập nhật theo sự kiện của kho phiên. */
export function useFocusSession(): FocusTarget | null {
  const [run, setRun] = useState(loadRun);
  useEffect(() => {
    const on = () => setRun(loadRun());
    window.addEventListener(RUN_EVENT, on);
    window.addEventListener('storage', on);
    return () => {
      window.removeEventListener(RUN_EVENT, on);
      window.removeEventListener('storage', on);
    };
  }, []);
  return run && !run.ended ? { title: run.title, taskId: run.taskId } : null;
}

export const toDayTask = (t: Task): DayTask => ({ id: t.id, title: t.title, start: t.start, duration: t.duration, done: t.status === 'done' });

export interface TodayModel extends TodayResult {
  today: string;
  now: number;
  /** việc của hôm nay (đã xếp ngày), theo giờ rồi theo thứ tự thêm */
  tasks: Task[];
  byId: Map<string, Task>;
  /** hôm nay đã có nhật ký (đã khép ngày) */
  journaled: boolean;
  /** số việc ngày mai */
  tomorrowCount: number;
  /** việc đầu tiên vừa thả, còn ở Hộp việc */
  firstTask: Task | null;
  /** đang có phiên tập trung */
  session: FocusTarget | null;
  /** các bước hướng dẫn đã xong (cho chỗ cần biết "chưa có việc nào") */
  guideDone: ReturnType<typeof guideProgress>;
}

/**
 * Một nguồn duy nhất cho Hôm nay trên máy tính và điện thoại: cùng dữ liệu, cùng giờ, cùng hàm stateOf
 * nên cả hai chọn đúng một việc ở cùng một phút.
 */
export function useToday(pinnedId: string | null, keepPlan: boolean): TodayModel {
  const { today, now } = useClock();
  const data = useStore((s) => s.data);
  const session = useFocusSession();
  const { on: guideOn } = useGuideFlags();
  const signedIn = useAuth((s) => Boolean(s.user));

  return useMemo(() => {
    const tasks = data.tasks
      .filter((t) => t.date === today && (t.status === 'scheduled' || t.status === 'done'))
      .sort((a, b) => (a.start ?? 1e9) - (b.start ?? 1e9));
    const tomorrow = addDays(today, 1);
    const tomorrowCount = data.tasks.filter((t) => t.date === tomorrow && t.status === 'scheduled').length;
    const inbox = data.tasks.filter((t) => t.status === 'inbox');
    const firstTask = data.tasks.length === 1 && inbox.length === 1 ? inbox[0] : null;
    // tài khoản mới đăng nhập còn trống, hướng dẫn đang bật: màn "lần đầu" có ô gõ việc ngay trong trang
    const firstRun = signedIn && guideOn && isEmptyData(data);
    const res = stateOf({
      tasks: tasks.map(toDayTask),
      now,
      pinnedId,
      session,
      firstRun,
      keepPlan,
      tomorrowCount,
      totalTasks: data.tasks.length,
      inboxTitle: firstTask?.title ?? null,
    });
    return {
      ...res,
      today,
      now,
      tasks,
      byId: new Map(data.tasks.map((t) => [t.id, t])),
      journaled: data.journal.some((e) => e.date === today),
      tomorrowCount,
      firstTask,
      session,
      guideDone: guideProgress(data),
    };
  }, [data, today, now, pinnedId, keepPlan, session, guideOn, signedIn]);
}
