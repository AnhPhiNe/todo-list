let accountId: string | null = null;

export function workspaceAccount() {
  return accountId;
}

export function setWorkspaceAccount(userId: string | null) {
  accountId = userId;
}

export function workspaceKey(key: string, userId = accountId): string {
  return userId ? `${key}:account:${userId}` : key;
}

/** Xóa mọi dữ liệu của một tài khoản còn lại trên máy này (kho việc, nháp, cờ kết nối Google...). Không đụng dữ liệu khách. */
export function clearAccountStorage(userId: string): void {
  const escaped = userId.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
  const owned = new RegExp(`:(?:account:)?${escaped}(?:-hong-\\d+)?$`);
  for (const storage of [localStorage, sessionStorage]) {
    try {
      const doomed: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key && owned.test(key)) doomed.push(key);
      }
      for (const key of doomed) storage.removeItem(key);
    } catch {
      /* trình duyệt chặn lưu trữ thì không có gì để xóa */
    }
  }
}
