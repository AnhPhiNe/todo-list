import { create } from 'zustand';
import type { AgentOp } from '../lib/agentClient';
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
  state: 'pending' | 'applied' | 'dismissed';
  results?: OpResult[];
}

export interface Msg {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  steps: Step[];
  streaming?: boolean;
  error?: string;
  proposal?: Proposal;
  meta?: { tokens: number; ms: number };
}

interface AssistantState {
  msgs: Msg[];
  busy: boolean;
  push: (m: Omit<Msg, 'id'>) => number;
  patch: (id: number, fn: (m: Msg) => Msg) => void;
  setBusy: (b: boolean) => void;
  clear: () => void;
}

let seq = 0;

/** Cuộc trò chuyện của phiên này. Không lưu lại khi tải trang: Trợ lý không giữ lịch sử của bạn. */
export const useAssistant = create<AssistantState>()((set) => ({
  msgs: [],
  busy: false,
  push: (m) => {
    const id = ++seq;
    set((s) => ({ msgs: [...s.msgs, { ...m, id }] }));
    return id;
  },
  patch: (id, fn) => set((s) => ({ msgs: s.msgs.map((m) => (m.id === id ? fn(m) : m)) })),
  setBusy: (busy) => set({ busy }),
  clear: () => set({ msgs: [], busy: false }),
}));
