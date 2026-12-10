import type { TaskLink } from '../store/types';

export const MAX_TASK_LINKS = 5;

const KNOWN_HOSTS: Array<[RegExp, string]> = [
  [/^meet\.google\.com$/i, 'Google Meet'],
  [/^docs\.google\.com$/i, 'Google Docs'],
  [/^sheets\.google\.com$/i, 'Google Sheets'],
  [/^slides\.google\.com$/i, 'Google Slides'],
  [/^drive\.google\.com$/i, 'Google Drive'],
  [/^maps\.google\.com$/i, 'Google Maps'],
  [/^(www\.)?figma\.com$/i, 'Figma'],
  [/^(www\.)?notion\.(so|site)$/i, 'Notion'],
  [/^(www\.)?github\.com$/i, 'GitHub'],
  [/^([a-z0-9-]+\.)?zoom\.us$/i, 'Zoom'],
  [/^(www\.)?(youtube\.com|youtu\.be)$/i, 'YouTube'],
  [/^(www\.)?canva\.com$/i, 'Canva'],
  [/^(www\.)?trello\.com$/i, 'Trello'],
  [/^(www\.)?miro\.com$/i, 'Miro'],
];

/** Chuẩn hóa đường dẫn người dùng dán vào; chỉ nhận http/https để tránh URL không an toàn. */
export function normalizeTaskUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(candidate);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** Tạo nhãn hiển thị gọn đẹp từ đường dẫn (vd: "Google Meet", "Figma", "example.com"). */
export function labelForUrl(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./i, '');
    for (const [pattern, name] of KNOWN_HOSTS) {
      if (pattern.test(u.hostname)) return name;
    }
    return host || 'Đường dẫn';
  } catch {
    return 'Đường dẫn';
  }
}

export function makeTaskLink(rawUrl: string, customTitle?: string): TaskLink | null {
  const url = normalizeTaskUrl(rawUrl);
  if (!url) return null;
  const title = customTitle?.trim() || labelForUrl(url);
  return { title, url };
}

export function displayLinkTitle(link: TaskLink): string {
  return link.title?.trim() || labelForUrl(link.url);
}
