const KEY = 'nhip-agent-request';
const RETRY_WINDOW = 15 * 60_000;

export async function beginAgentRequest(scope: string, message: string): Promise<{ id: string; repeated: boolean; finish: () => void }> {
  const key = `${KEY}:${scope}`;
  const id = crypto.randomUUID();
  try {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(message));
    const fingerprint = Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
    const previous = JSON.parse(sessionStorage.getItem(key) ?? 'null') as { id?: string; fingerprint?: string; until?: number } | null;
    const previousId = previous && previous.fingerprint === fingerprint && (previous.until ?? 0) > Date.now() ? previous.id : undefined;
    const requestId = previousId || id;
    sessionStorage.setItem(key, JSON.stringify({ id: requestId, fingerprint, until: Date.now() + RETRY_WINDOW }));
    return {
      id: requestId,
      repeated: Boolean(previousId),
      finish: () => {
        try {
          const active = JSON.parse(sessionStorage.getItem(key) ?? 'null') as { id?: string } | null;
          if (active?.id === requestId) sessionStorage.removeItem(key);
        } catch { /* Lượt đã kết thúc dù không truy cập được sessionStorage. */ }
      },
    };
  } catch {
    return { id, repeated: false, finish: () => {} };
  }
}

/**
 * Lỗi chưa rõ máy chủ đã nhận lượt hay chưa: giữ mã yêu cầu để gửi lại không trừ lượt hai lần. Quá giờ (turn_timeout) thì máy chủ
 * đã đóng lượt; giữ mã cũ sẽ khiến lần gửi lại bị từ chối vì lượt đó đã xử lý.
 */
export function shouldKeepAgentRequest(code?: string) {
  return code === 'network_uncertain' || code === 'quota_unavailable' || code === 'turn_in_progress';
}
