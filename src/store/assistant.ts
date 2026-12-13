import { create } from 'zustand';
import type { AgentOp, ConfirmRecord } from '../lib/agentClient';
import type { OpResult } from '../lib/agentOps';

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
}

export interface Msg {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  /** ảnh người dùng gửi kèm (data URL đã nén); chỉ trong bộ nhớ của phiên, không lưu lại */
  image?: string;
  steps: Step[];
  streaming?: boolean;
  error?: string;
  proposal?: Proposal;
  /** câu hỏi chờ xác nhận của câu trả lời này; còn mở khi đây là câu trả lời mới nhất và thẻ (nếu có) chưa duyệt/bỏ qua */
  confirm?: ConfirmRecord;
  meta?: { tokens: number; ms: number };
}

/** Phương án dự phòng khi Trợ lý không trả lời được, ví dụ xếp nhanh bằng thuật toán có sẵn. */
export interface Fallback {
  label: string;
  run: () => void;
  /** câu trả lời mà phương án này thuộc về; chỉ hiện dưới đúng câu đó */
  msgId?: number;
}

interface AssistantState {
  msgs: Msg[];
  busy: boolean;
  /** khung Trợ lý trượt ra ở các trang khác trang Trợ lý */
  panelOpen: boolean;
  fallback: Fallback | null;
  /** danh sách "Điều Nhịp nhớ" đang mở (hộp thoại desktop hoặc bảng trượt mobile) */
  memoryOpen: boolean;
  push: (m: Omit<Msg, 'id'>) => number;
  patch: (id: number, fn: (m: Msg) => Msg) => void;
  setBusy: (b: boolean) => void;
  clear: () => void;
  setPanel: (open: boolean) => void;
  setFallback: (f: Fallback | null) => void;
  setMemoryOpen: (open: boolean) => void;
}

let seq = 0;

/** Cuộc trò chuyện của phiên này, dùng chung cho trang Trợ lý và khung trượt. Không lưu lại khi tải trang. */
export const useAssistant = create<AssistantState>()((set) => ({
  msgs: [],
  busy: false,
  panelOpen: false,
  fallback: null,
  memoryOpen: false,
  push: (m) => {
    const id = ++seq;
    set((s) => ({ msgs: [...s.msgs, { ...m, id }] }));
    return id;
  },
  patch: (id, fn) => set((s) => ({ msgs: s.msgs.map((m) => (m.id === id ? fn(m) : m)) })),
  setBusy: (busy) => set({ busy }),
  clear: () => set({ msgs: [], busy: false, fallback: null }),
  setPanel: (panelOpen) => set({ panelOpen }),
  setFallback: (fallback) => set({ fallback }),
  setMemoryOpen: (memoryOpen) => set({ memoryOpen }),
}));
