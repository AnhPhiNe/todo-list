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
