import { workspaceKey } from '../store/workspace';

const KEY = 'nhip-beta-plan-interest';

interface Progress {
  plans: string[];
  dismissed: boolean;
}

function readProgress(userId: string): Progress {
  try {
    const raw = JSON.parse(localStorage.getItem(workspaceKey(KEY, userId)) ?? 'null') as Partial<Progress> | null;
    return {
      plans: Array.isArray(raw?.plans) ? raw.plans.filter((id) => typeof id === 'string').slice(0, 2) : [],
      dismissed: raw?.dismissed === true,
    };
  } catch {
    return { plans: [], dismissed: false };
  }
}

function saveProgress(userId: string, progress: Progress) {
  try {
    localStorage.setItem(workspaceKey(KEY, userId), JSON.stringify(progress));
  } catch { /* không làm gián đoạn Trợ lý nếu trình duyệt chặn lưu trữ */ }
}

export function recordAppliedReplan(userId: string, threadId: string) {
  const progress = readProgress(userId);
  if (progress.plans.length >= 2 || progress.plans.includes(threadId)) return;
  saveProgress(userId, { ...progress, plans: [...progress.plans, threadId] });
}

export function shouldAskPlanInterest(userId: string) {
  const progress = readProgress(userId);
  return progress.plans.length >= 2 && !progress.dismissed;
}

export function dismissPlanInterest(userId: string) {
  saveProgress(userId, { ...readProgress(userId), dismissed: true });
}

const CONTACT_KEY = 'nhip-plan-contact-click';

/**
 * Ghi nhận một lần bấm "Liên hệ mua gói" (mở Threads) qua cơ chế góp ý sẵn có, đúng một lần cho mỗi tài khoản.
 * Lời ghi cố ý ngắn (dưới 20 ký tự) để không kích hoạt lượt tặng của góp ý đầu tiên và không ăn hạn mức góp ý trong ngày.
 */
export const PLAN_CLICK_MESSAGE = '[Mua gói] Threads';

export function recordPlanContactClick(userId: string, send: (message: string) => unknown) {
  try {
    const key = workspaceKey(CONTACT_KEY, userId);
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, String(Date.now()));
  } catch {
    return;
  }
  void send(PLAN_CLICK_MESSAGE);
}
