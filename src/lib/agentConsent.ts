import { workspaceKey } from '../store/workspace';

export const CONSENT_KEY = 'nhip-agent-consent';

/** Tách riêng khỏi agentActions để App đọc được mà không kéo cả khối Trợ lý vào bundle đầu. */
export function hasConsent(): boolean {
  try {
    return localStorage.getItem(workspaceKey(CONSENT_KEY)) === '1';
  } catch {
    return false;
  }
}
