import { useEffect } from 'react';
import { applyAppBadge, countTodayOpen } from '../lib/appBadge';
import { useClock } from '../lib/useClock';
import { useStore } from '../store/store';

/** Giữ số việc hôm nay chưa xong trên biểu tượng app (tắt được trong Cài đặt thông báo, mặc định bật). */
export function AppBadge() {
  const tasks = useStore((s) => s.data.tasks);
  const enabled = useStore((s) => s.data.settings.notify?.badge !== false);
  const { today } = useClock();
  const count = enabled ? countTodayOpen(tasks, today) : 0;
  useEffect(() => {
    void applyAppBadge(count);
  }, [count]);
  return null;
}
