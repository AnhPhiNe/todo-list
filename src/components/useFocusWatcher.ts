import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import {
  FLOW_PING_SEC,
  flowCapAt,
  isFlowCapped,
  isGraceOver,
  isInGrace,
  isOver,
  isOvertime,
  isTryRun,
  isPaused,
  overtimeSeconds,
  tabTitleForRun,
  type FocusRun,
} from '../lib/focus';
import { laApp } from '../lib/laApp';
import { langNhac } from '../lib/nhac';
import { showLocalNotification } from '../lib/notify';
import { notifyOf, reminderIconFor, skyBannerForHour } from '../lib/reminders';
import { breakChime, chime, flowPing } from '../pages/focus/audio';
import {
  completeWorkToBreak,
  enterGrace,
  enterOvertime,
  finishGrace,
  finishRun,
  loadPrefs,
  loadRun,
  markFlowPing,
  RUN_EVENT,
  RUN_KEY,
} from '../store/focus';
import { AM_KEY } from '../lib/amNen/khoa';
import { useStore } from '../store/store';
import { workspaceKey } from '../store/workspace';

/** Quá ngưỡng này thì coi như người dùng không còn ở đó nữa, không đổ chuông muộn hoặc tự bật nghỉ/đếm dư nhầm. */
const CHIME_WINDOW_MS = 120000;
const BASE_TITLE = 'Nhịp';
/** Chỉ phát chuông khi người dùng chưa tắt loa trên trang Tập trung. */
const sound = (fn: () => void) => {
  if (loadPrefs().chime) fn();
};

/** Đang nghỉ, đang chờ sang nghỉ hoặc đã hết phiên. */
const dangNghi = (run: FocusRun | null) => Boolean(run && (run.ended || run.phase === 'break' || isInGrace(run)));
/** Lựa chọn "Nhỏ dần khi hết phiên" ở trang Tập trung, mặc định bật. */
const nhoDan = () => {
  try {
    return (JSON.parse(localStorage.getItem(AM_KEY) ?? '{}') as { fade?: unknown } | null)?.fade !== false;
  } catch {
    return true;
  }
};

/**
 * Theo dõi phiên tập trung ở mọi trang: hết giờ thì ghi phiên hoặc mở 10s chờ / đếm dư flow,
 * đổ chuông và báo dù người dùng đang ở trang khác hoặc tab nằm nền. Trên các trang khác, tiêu đề tab hiện đồng hồ.
 */
export function useFocusWatcher(): void {
  const onFocusPage = useLocation().pathname.startsWith('/tap-trung');

  // nhạc nhỏ dần rồi nghỉ khi hết phiên, vào phiên mới thì phát lại; chỉ làm lúc chuyển, nên bật nhạc giữa giờ nghỉ vẫn nghe được
  useEffect(() => {
    let nghi = dangNghi(loadRun());
    const xem = () => {
      const run = loadRun();
      const nay = dangNghi(run);
      if (!run || nay === nghi) return;
      nghi = nay;
      langNhac(nay && nhoDan());
    };
    window.addEventListener(RUN_EVENT, xem);
    return () => window.removeEventListener(RUN_EVENT, xem);
  }, []);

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
    const notifyEnd = (run: FocusRun, now: number, subtitle?: string) => {
      if (!notifyOf(useStore.getState().data).enabled) return;
      if (laApp()) return; // app đã hẹn sẵn với điện thoại (AppMay), báo nữa là đôi
      const img = skyBannerForHour(new Date(now).getHours());
      void showLocalNotification(
        run.phase === 'break'
          ? {
              title: 'Hết giờ nghỉ',
              body: 'Bạn có thể bắt đầu phiên tập trung tiếp theo.',
              url: '/tap-trung',
              tag: 'focus-end',
              icon: reminderIconFor('focus'),
              image: img,
              actions: [{ action: 'focus', title: 'Bắt đầu phiên mới' }],
              actionUrls: { focus: '/tap-trung' },
            }
          : {
              title: 'Hết phiên Tập trung',
              body: subtitle ?? (run.title ? `Bạn đã hoàn thành phiên “${run.title}”. Nghỉ ngơi vài phút nhé.` : 'Bạn đã xong một phiên trọn vẹn. Nghỉ chút nhé.'),
              url: '/tap-trung',
              tag: 'focus-end',
              icon: reminderIconFor('focus'),
              image: img,
              actions: [{ action: 'focus', title: 'Mở Tập trung' }, { action: 'today', title: 'Về Hôm nay' }],
              actionUrls: { focus: '/tap-trung', today: '/hom-nay' },
            },
      );
    };

    const startTitleLoop = (run: FocusRun) => {
      if (onFocusPage) return;
      const paint = () => {
        document.title = tabTitleForRun(run, Date.now()) ?? BASE_TITLE;
      };
      paint();
      tick = window.setInterval(paint, 1000);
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
        const fresh = now - run.end < CHIME_WINDOW_MS;
        if (run.phase === 'break') {
          const prevEnded = run.ended;
          const ended = finishRun(run, now);
          if (!prevEnded && ended.ended && fresh) {
            sound(breakChime);
            notifyEnd(run, now);
            useStore.getState().say('Hết giờ nghỉ. Sẵn sàng phiên tiếp theo.');
          }
          resetTitle();
          return;
        }
        if (!fresh) {
          finishRun(run, now);
          resetTitle();
          return;
        }
        // phiên thử 10 phút: dừng lại hỏi làm tiếp hay nghỉ, không tự sang giờ nghỉ hay đếm thêm
        if (isTryRun(run)) {
          finishRun(run, now);
          sound(chime);
          notifyEnd(run, now, 'Xong 10 phút rồi. Làm tiếp chứ?');
          resetTitle();
          return;
        }
        const prefs = loadPrefs();
        if (!prefs.autoBreak) {
          if (enterOvertime(run, now)) {
            sound(chime);
            notifyEnd(run, now, run.title ? `Đã hết giờ dự kiến cho “${run.title}”. Đồng hồ đang đếm thêm thời gian flow.` : 'Đã hết giờ dự kiến, đồng hồ đang đếm thêm thời gian flow.');
          }
          return;
        }
        if (run.brk > 0) {
          if (enterGrace(run, now)) {
            sound(chime);
            notifyEnd(run, now, run.title ? `Xong “${run.title}”. Nghỉ ${run.brk} phút sẽ bắt đầu sau 10 giây.` : `Nghỉ ${run.brk} phút sẽ bắt đầu sau 10 giây.`);
          }
          return;
        }
        finishRun(run, now);
        sound(chime);
        notifyEnd(run, now);
        resetTitle();
        return;
      }

      if (isInGrace(run)) {
        if (isGraceOver(run, now)) {
          const freshGrace = now - (run.graceEnd as number) < CHIME_WINDOW_MS;
          if (freshGrace) completeWorkToBreak(run, now);
          else {
            finishGrace(run);
            resetTitle();
          }
          return;
        }
        timer = window.setTimeout(check, Math.max(0, (run.graceEnd as number) - now) + 50);
        startTitleLoop(run);
        return;
      }

      if (isOvertime(run)) {
        if (isPaused(run)) {
          resetTitle();
          return;
        }
        if (isFlowCapped(run, now)) {
          const cap = flowCapAt(run);
          finishRun(run, now);
          if (now - cap < CHIME_WINDOW_MS) {
            sound(chime);
            notifyEnd(run, now, 'Đã chạm giới hạn 5 giờ cho một phiên tập trung.');
          }
          resetTitle();
          return;
        }
        const overSec = overtimeSeconds(run, now);
        const pings = Math.floor(overSec / FLOW_PING_SEC);
        if (pings > (run.flowPing ?? 0)) {
          const pingAt = run.end + pings * FLOW_PING_SEC * 1000;
          if (markFlowPing(run, pings) && now - pingAt < CHIME_WINDOW_MS) sound(flowPing);
          return;
        }
        const nextMilestone = Math.min(flowCapAt(run), run.end + (pings + 1) * FLOW_PING_SEC * 1000);
        timer = window.setTimeout(check, Math.max(50, nextMilestone - now) + 50);
        startTitleLoop(run);
        return;
      }

      if (run.ended || isPaused(run)) {
        resetTitle();
        return;
      }
      // hẹn đúng lúc hết giờ; tab nền có thể bị hãm nên còn kiểm lại khi tab hiện ra
      timer = window.setTimeout(check, Math.max(0, run.end - now) + 50);
      startTitleLoop(run);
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
