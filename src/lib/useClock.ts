import { useEffect, useState } from 'react';
import { nowMinutes, today, type IsoDate } from './time';

/** Ngày và giờ hiện tại, tự cập nhật mỗi 30 giây và khi tab được mở lại. */
export function useClock(): { today: IsoDate; now: number } {
  const [, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    const id = setInterval(bump, 30000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') bump();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  return { today: today(), now: nowMinutes() };
}
