import { useCallback, useMemo, useState } from 'react';
import { isoWeekKey, weekCardVisible, weekSummary, type WeekSummary } from './insights';
import type { IsoDate } from './time';
import { useStore } from '../store/store';

const KEY = 'nhip.weekcard.dismissed';

function readDismissed(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/**
 * Thẻ "Tuần qua" của trang Hôm nay (desktop và mobile dùng chung): số liệu 7 ngày qua, có hiện hay không,
 * và đóng đến hết tuần ISO này. Trạng thái đóng nhớ trong localStorage (bị chặn thì chỉ nhớ trong phiên xem).
 */
export function useWeekCard(today: IsoDate): { summary: WeekSummary; visible: boolean; dismiss: () => void } {
  const tasks = useStore((s) => s.data.tasks);
  const focus = useStore((s) => s.data.focus);
  const habits = useStore((s) => s.data.habits);
  const [dismissed, setDismissed] = useState<string | null>(readDismissed);
  const summary = useMemo(() => weekSummary({ tasks, focus, habits }, today), [tasks, focus, habits, today]);
  const dismiss = useCallback(() => {
    const week = isoWeekKey(today);
    setDismissed(week);
    try {
      localStorage.setItem(KEY, week);
    } catch {
      /* không lưu được thì thẻ chỉ ẩn trong lần xem này */
    }
  }, [today]);
  return { summary, visible: weekCardVisible(today, dismissed, summary), dismiss };
}
