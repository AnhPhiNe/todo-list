import { create } from 'zustand';
import type { AgentOp } from '../lib/agentClient';
import type { OpResult } from '../lib/agentOps';
import { workspaceKey } from './workspace';

export interface Step {
  tool: string;
  ok?: boolean;
  error?: string | null;
  done: boolean;
}

export interface Proposal {
  threadId: string;
  ops: AgentOp[];
  /** phiên bản dữ liệu lúc Trợ lý đọc */
  version: string;
  state: 'pending' | 'applied' | 'dismissed' | 'undone';
  results?: OpResult[];
  undoIssue?: string;
  contexts?: Record<string, string>;
  proposalMs?: number;
  /** mục không còn duyệt được (id đề xuất -> lý do): thẻ mới thay, Trợ lý rút lại, hoặc đã áp ở thẻ khác */
  superseded?: Record<string, string>;
  /** lúc người dùng duyệt hoặc bỏ qua (ms) */
  decidedAt?: number;
  /** các mục đang tích; chưa có nghĩa là người dùng chưa chạm, dùng lựa chọn sẵn của thẻ */
  picked?: string[];
  /** mục trùng giờ người dùng đã quyết (dời, giữ hoặc bỏ) */
  settled?: string[];
  /** mục gộp từ thẻ cũ lúc duyệt chung (mã trên thẻ này -> tin và mã gốc), xem proposalMerge */
  nguon?: Record<string, { msg: number; op: string }>;
}

export interface Msg {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  steps: Step[];
  streaming?: boolean;
  /** đề xuất đang soạn, chỉ để xem trong lúc chờ (không duyệt được, không giữ lại sau lượt) */
  draft?: AgentOp[];
  /** thẻ duyệt thay cho bản nháp đang hiện: đổi tại chỗ, không trượt vào lại */
  tuNhap?: boolean;
  /** độ dài chữ lúc gọi công cụ gần nhất: dài hơn nghĩa là đang viết câu trả lời */
  textAt?: number;
  error?: string;
  proposal?: Proposal;
  meta?: { tokens: number; ms: number };
  /** máy chủ xác nhận câu lỗi này không trừ lượt */
  refunded?: boolean;
  /** dòng nhỏ phía trên câu trả lời, ví dụ "Xếp nhanh, không dùng AI" */
  note?: string;
}

interface AssistantState {
  msgs: Msg[];
  busy: boolean;
  /** khung Trợ lý trượt ra ở các trang khác trang Trợ lý */
  panelOpen: boolean;
  /** danh sách "Điều Nhịp nhớ" đang mở (hộp thoại desktop hoặc bảng trượt mobile) */
  memoryOpen: boolean;
  /** chữ đang gõ dở, còn nguyên khi đổi trang hay tải lại */
  draft: string;
  /** cuộc trò chuyện vừa đóng, để hoàn tác "Chat mới" */
  prev: Msg[] | null;
  /** cuộc trò chuyện này được mở lại từ lúc nào (ms) */
  restoredAt: number | null;
  setDraft: (text: string) => void;
  newChat: () => void;
  restoreChat: () => void;
  forgetPrev: () => void;
  push: (m: Omit<Msg, 'id'>) => number;
  patch: (id: number, fn: (m: Msg) => Msg) => void;
  setBusy: (b: boolean) => void;
  clear: () => void;
  setPanel: (open: boolean) => void;
  setMemoryOpen: (open: boolean) => void;
}

let seq = 0;

/** Cuộc trò chuyện của phiên này, dùng chung cho trang Trợ lý và khung trượt. Lưu trên máy theo tài khoản (xem loadChat). */
export const useAssistant = create<AssistantState>()((set) => ({
  msgs: [],
  busy: false,
  panelOpen: false,
  memoryOpen: false,
  draft: '',
  prev: null,
  restoredAt: null,
  setDraft: (draft) => set({ draft }),
  newChat: () => set((s) => (s.busy || !s.msgs.length ? s : { prev: s.msgs, msgs: [], restoredAt: null })),
  restoreChat: () => set((s) => (s.prev && !s.msgs.length ? { msgs: s.prev, prev: null } : { prev: null })),
  forgetPrev: () => set((s) => (s.prev ? { prev: null } : s)),
  push: (m) => {
    const id = ++seq;
    set((s) => ({ msgs: [...s.msgs, { ...m, id }] }));
    return id;
  },
  patch: (id, fn) => set((s) => ({ msgs: s.msgs.map((m) => (m.id === id ? fn(m) : m)) })),
  setBusy: (busy) => set({ busy }),
  clear: () => set({ msgs: [], busy: false, draft: '', prev: null, restoredAt: null }),
  setPanel: (panelOpen) => set({ panelOpen }),
  setMemoryOpen: (memoryOpen) => set({ memoryOpen }),
}));

/* ---------- lưu trên máy ---------- */

export const CHAT_KEY = 'nhip-tro-ly';
/** Cuộc trò chuyện cũ hơn chừng này thì mở mới: đề xuất trong đó đã lạc hậu. */
const KEEP_MS = 3 * 86_400_000;
const KEEP_MSGS = 40;
const INTERRUPTED = 'Câu trả lời bị ngắt vì trang vừa tải lại.';

let timer: ReturnType<typeof setTimeout> | null = null;
let pendingKey: string | null = null;
let paused = false;

/** Ghi ngay phần đang chờ. Khóa lấy lúc có thay đổi, nên đổi tài khoản không làm lẫn cuộc trò chuyện. */
export function flushChat(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  const key = pendingKey;
  pendingKey = null;
  if (!key) return;
  const { msgs, draft } = useAssistant.getState();
  try {
    if (!msgs.length && !draft) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify({ msgs: msgs.slice(-KEEP_MSGS), draft, savedAt: Date.now() }));
  } catch {
    /* hết chỗ hay bị chặn lưu trữ: cuộc trò chuyện chỉ còn trong phiên này */
  }
}

useAssistant.subscribe((s, old) => {
  if (paused || (s.msgs === old.msgs && s.draft === old.draft)) return;
  pendingKey = workspaceKey(CHAT_KEY);
  if (!timer) timer = setTimeout(flushChat, 400);
});

/** Dọn cuộc trò chuyện trong bộ nhớ khi đổi tài khoản; bản đã lưu của tài khoản cũ vẫn giữ. */
export function unloadChat(): void {
  flushChat();
  paused = true;
  useAssistant.getState().clear();
  paused = false;
}

const isMsg = (m: unknown): m is Msg => {
  const x = m as Partial<Msg> | null;
  return Boolean(x) && typeof x === 'object' && typeof x!.id === 'number' && typeof x!.text === 'string'
    && (x!.role === 'user' || x!.role === 'assistant') && Array.isArray(x!.steps)
    && (x!.proposal === undefined || Array.isArray(x!.proposal?.ops));
};

/** Mở lại cuộc trò chuyện đã lưu của tài khoản đang dùng. */
export function loadChat(now = Date.now()): void {
  try {
    const raw = JSON.parse(localStorage.getItem(workspaceKey(CHAT_KEY)) ?? 'null') as { msgs?: unknown; draft?: unknown; savedAt?: unknown } | null;
    if (!raw || typeof raw.savedAt !== 'number' || now - raw.savedAt > KEEP_MS) return;
    const msgs = (Array.isArray(raw.msgs) ? raw.msgs.filter(isMsg) : []).map(({ draft: _bo, tuNhap: _cu, ...m }): Msg =>
      m.streaming ? { ...m, streaming: false, ...(m.text || m.proposal || m.error ? {} : { error: INTERRUPTED }) } : m);
    seq = Math.max(seq, ...msgs.map((m) => m.id));
    paused = true;
    useAssistant.setState({ msgs, draft: typeof raw.draft === 'string' ? raw.draft : '', restoredAt: msgs.length ? raw.savedAt : null });
  } catch {
    /* bản lưu hỏng thì bắt đầu cuộc mới */
  } finally {
    paused = false;
  }
}

if (typeof window !== 'undefined') {
  loadChat();
  window.addEventListener('pagehide', flushChat);
}
