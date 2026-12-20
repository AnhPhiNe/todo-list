import { create } from 'zustand';
import { submitFeedback, supabase, type FeedbackKind } from './supabase';

/** Một góp ý của chính người dùng, đọc lại từ bảng feedback (migration 20261220090000). */
export interface MyFeedback {
  id: number;
  kind: FeedbackKind;
  mood: number | null;
  message: string;
  created_at: string;
  status: 'new' | 'doing' | 'done';
  reply: string | null;
  replied_at: string | null;
  image_path: string | null;
  updated_at: string;
}

const SEEN_KEY = 'nhip-fb-seen-at';
const COLS = 'id, kind, mood, message, created_at, status, reply, replied_at, image_path, updated_at';

function readSeen(): string {
  try {
    return localStorage.getItem(SEEN_KEY) ?? '';
  } catch {
    return '';
  }
}

/** Góp ý có thay đổi (đổi trạng thái hoặc có trả lời) sau lần xem trước. */
export function isFresh(f: MyFeedback, seenAt: string): boolean {
  return f.updated_at > f.created_at && f.updated_at > seenAt;
}

interface InboxState {
  items: MyFeedback[];
  /** máy chủ chưa có cột trạng thái (migration chưa áp) hoặc không có Supabase: ẩn mục "Góp ý của bạn" */
  unavailable: boolean;
  loadedFor: string | null;
  seenAt: string;
  load: (userId: string | null, force?: boolean) => Promise<void>;
  markSeen: () => void;
  prepend: (f: MyFeedback) => void;
}

export const useFeedbackInbox = create<InboxState>((set, get) => ({
  items: [],
  unavailable: false,
  loadedFor: null,
  seenAt: readSeen(),
  load: async (userId, force = false) => {
    if (!userId || !supabase) {
      set({ items: [], unavailable: !supabase, loadedFor: userId });
      return;
    }
    if (!force && get().loadedFor === userId) return;
    set({ loadedFor: userId });
    const { data, error } = await supabase.from('feedback').select(COLS).eq('user_id', userId).order('created_at', { ascending: false }).limit(30);
    if (error) {
      set({ items: [], unavailable: true });
      return;
    }
    set({ items: (data ?? []) as MyFeedback[], unavailable: false });
  },
  markSeen: () => {
    const now = new Date().toISOString();
    try {
      localStorage.setItem(SEEN_KEY, now);
    } catch {
      /* bỏ qua */
    }
    set({ seenAt: now });
  },
  prepend: (f) => set((s) => ({ items: [f, ...s.items] })),
}));

/** Số góp ý vừa có thay đổi chưa xem: chấm báo ở mục Góp ý trong menu. */
export function useFreshFeedbackCount(): number {
  return useFeedbackInbox((s) => s.items.filter((f) => isFresh(f, s.seenAt)).length);
}

/** Thu nhỏ ảnh chụp màn hình trước khi gửi: cạnh dài tối đa 1600px, JPEG, dưới 2 MB. */
export async function shrinkImage(file: File): Promise<Blob> {
  if (typeof createImageBitmap !== 'function') return file;
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d')?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  for (const q of [0.82, 0.68, 0.5]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', q));
    if (blob && blob.size <= 2 * 1024 * 1024) return blob;
  }
  throw new Error('too_big');
}

export interface SendInput {
  kind: FeedbackKind;
  mood: number | null;
  message: string;
  contact?: string;
  page: string;
  viewport: 'desktop' | 'mobile';
  userId: string | null;
  image?: File | null;
}

/**
 * Gửi góp ý từ trang Góp ý. Tài khoản đã đăng nhập: tải ảnh (nếu có) rồi gọi submit_feedback_v2.
 * Máy chủ chưa có hàm mới thì quay về đường cũ (không kèm ảnh). Khách: đường cũ, không ảnh.
 */
export async function sendFeedback(input: SendInput): Promise<{ ok: boolean; error?: string; item?: MyFeedback; localOnly?: boolean }> {
  const message = input.message.trim();
  if (message.length < 3) return { ok: false, error: 'Bạn viết thêm vài chữ giúp Nhịp hiểu rõ hơn nhé.' };
  const legacy = () =>
    submitFeedback({ kind: input.kind, mood: input.mood, message, contact: input.contact, page: input.page, viewport: input.viewport, userId: input.userId });
  if (!supabase || !input.userId) return legacy();

  let path: string | null = null;
  if (input.image) {
    try {
      const blob = await shrinkImage(input.image);
      path = `${input.userId}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.jpg`;
      const up = await supabase.storage.from('feedback-shots').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (up.error) path = null;
    } catch {
      return { ok: false, error: 'Ảnh lớn quá, bạn chọn ảnh khác hoặc cắt bớt nhé.' };
    }
  }

  const { data, error } = await supabase.rpc('submit_feedback_v2', {
    p_kind: input.kind,
    p_mood: input.mood,
    p_message: message.slice(0, 2000),
    p_contact: input.contact?.trim() ? input.contact.trim().slice(0, 160) : null,
    p_page: input.page.slice(0, 120),
    p_viewport: input.viewport,
    p_image: path,
  });
  if (error) {
    // hàm mới chưa có trên máy chủ: gửi đường cũ, bỏ ảnh
    if (error.code === 'PGRST202' || /submit_feedback_v2/.test(error.message ?? '')) return legacy();
    return { ok: false, error: 'Chưa gửi được lúc này, bạn thử lại sau giây lát nhé.' };
  }
  if (data == null) return { ok: false, error: 'Hôm nay bạn đã gửi nhiều góp ý rồi, mai gửi tiếp nhé.' };
  const now = new Date().toISOString();
  return {
    ok: true,
    item: { id: Number(data), kind: input.kind, mood: input.mood, message, created_at: now, status: 'new', reply: null, replied_at: null, image_path: path, updated_at: now },
  };
}
