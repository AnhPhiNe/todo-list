import { workspaceKey } from '../store/workspace';

const KEY = 'nhip-reminded';
/** giữ dấu một ngày: dài hơn nhiều so với khoảng nhắc muộn cho phép, mà danh sách vẫn ngắn */
const KEEP_MS = 24 * 3600000;

const read = (key: string, now: number): Record<string, number> => {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter(([, at]) => typeof at === 'number' && now - at < KEEP_MS));
  } catch {
    return {};
  }
};

/**
 * Nhận quyền báo các nhắc `keys`: mỗi nhắc chỉ một tab báo, và báo một lần kể cả khi tải lại trang.
 * `then` nhận những khóa chưa nơi nào trên trình duyệt này báo. Khóa Web Locks giữ cho hai tab chạy cùng lúc không cùng nhận;
 * trình duyệt cũ không có thì chỉ dựa vào dấu đã lưu. Không lưu được thì vẫn báo, thà trùng còn hơn mất nhắc.
 */
export function giuNhac(keys: readonly string[], then: (mine: Set<string>) => void): void {
  const store = workspaceKey(KEY);
  let ran = false;
  const claim = () => {
    ran = true;
    const now = Date.now();
    const seen = read(store, now);
    const mine = keys.filter((k) => seen[k] === undefined);
    if (mine.length) {
      try {
        localStorage.setItem(store, JSON.stringify({ ...seen, ...Object.fromEntries(mine.map((k) => [k, now])) }));
      } catch {
        /* bộ nhớ đầy hoặc bị chặn */
      }
    }
    then(new Set(mine));
  };
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks) return claim();
  locks.request(store, claim).catch(() => {
    if (!ran) claim();
  });
}
