import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { fmtTimer, isOver, isPaused, leftSeconds } from '../lib/focus';
import { showLocalNotification } from '../lib/notify';
import { notifyOf, reminderIconFor, skyBannerForHour } from '../lib/reminders';
import { chime } from '../pages/focus/audio';
import { finishRun, loadRun, RUN_EVENT, RUN_KEY } from '../store/focus';
import { useStore } from '../store/store';
import { workspaceKey } from '../store/workspace';

/** Quá ngưỡng này thì coi như người dùng không còn ở đó nữa, không đổ chuông muộn. */
const CHIME_WINDOW_MS = 120000;
const BASE_TITLE = 'Nhịp';

/**
 * Theo dõi phiên tập trung ở mọi trang: hết giờ thì ghi phiên, đổ chuông và báo,
 * dù người dùng đang ở trang khác hoặc tab nằm nền. Trên các trang khác, tiêu đề tab hiện đồng hồ.
 */
export function useFocusWatcher(): void {
  const onFocusPage = useLocation().pathname.startsWith('/tap-trung');

  useEffect(() => {
    let timer: number | undefined;
    let tick: number | undefined;

    const clear = () => {
      window.clearTimeout(timer);
      window.clearInterval(tick);
      timer = tick = undefined;
    };
    const resetTitle = () => {
      if (!onFocusPage) document.title = BASE_TITLE;
    };

    const check = () => {
      clear();
      const run = loadRun();
      if (!run) {
        resetTitle();
        return;
      }
      const now = Date.now();
      if (isOver(run, now)) {
        finishRun(run, now);
        window.dispatchEvent(new Event(RUN_EVENT));
        if (now - run.end < CHIME_WINDOW_MS) {
          chime();
          if (notifyOf(useStore.getState().data).enabled) {
            const img = skyBannerForHour(new Date(now).getHours());
            void showLocalNotification(
              run.phase === 'break'
                ? {
                    title: 'Hết giờ nghỉ',
                    body: 'Khu vườn đã sẵn sàng cho phiên tập trung tiếp theo.',
                    url: '/tap-trung',
                    tag: 'focus-end',
                    icon: reminderIconFor('focus'),
                    image: img,
                    actions: [{ action: 'focus', title: 'Bắt đầu phiên mới' }],
                    actionUrls: { focus: '/tap-trung' },
                  }
                : {
                    title: 'Hết phiên Tập trung',
                    body: run.title ? `Bạn đã hoàn thành phiên “${run.title}”. Nghỉ ngơi vài phút nhé.` : 'Bạn đã xong một phiên trọn vẹn. Nghỉ chút nhé.',
                    url: '/tap-trung',
                    tag: 'focus-end',
                    icon: reminderIconFor('focus'),
                    image: img,
                    actions: [{ action: 'focus', title: 'Nghỉ giải lao' }, { action: 'today', title: 'Về Hôm nay' }],
                    actionUrls: { focus: '/tap-trung', today: '/hom-nay' },
                  },
            );
          }
          if (run.phase === 'break') useStore.getState().say('Hết giờ nghỉ. Sẵn sàng phiên tiếp theo.');
        }
        resetTitle();
        return;
      }
      if (run.ended || isPaused(run)) {
        resetTitle();
        return;
      }
      // hẹn đúng lúc hết giờ; tab nền có thể bị hãm nên còn kiểm lại khi tab hiện ra
      timer = window.setTimeout(check, Math.max(0, run.end - now) + 50);
      if (!onFocusPage) {
        const paint = () => {
          document.title = `${fmtTimer(leftSeconds(run, Date.now()))} · Tập trung`;
        };
        paint();
        tick = window.setInterval(paint, 1000);
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === workspaceKey(RUN_KEY) || e.key === null) check();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    check();
    window.addEventListener(RUN_EVENT, check);
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clear();
      window.removeEventListener(RUN_EVENT, check);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [onFocusPage]);
}
