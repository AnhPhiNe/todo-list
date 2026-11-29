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
