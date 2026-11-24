import type { AgentSnapshot } from './agentSnapshot';

/** Địa chỉ máy chủ Trợ lý. Khi chạy dev, Vite chuyển /agent sang cổng 8000 (vite.config.ts). */
const BASE: string = (import.meta.env.VITE_AGENT_URL as string | undefined) ?? '';

export interface AgentOp {
  id: string;
  type: 'schedule' | 'add_task' | 'move' | 'complete' | 'remember' | 'forget';
  args: Record<string, unknown>;
  preview: string;
  risk: 'low' | 'medium';
}

export type AgentEvent =
  | { type: 'token'; text: string }
  | { type: 'step'; tool: string; phase: 'start' | 'end'; ok?: boolean; error?: string | null; notes?: string[]; args?: Record<string, unknown> }
  | { type: 'proposal'; thread_id: string; ops: AgentOp[] }
  | { type: 'final'; text: string; thread_id: string; tokens: number; ms: number; pending: boolean }
  | { type: 'error'; message: string };

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

/** Đọc luồng SSE từ một phản hồi fetch (EventSource không gửi được POST). */
export async function* readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<{ event: string; data: string }> {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  const parseBlock = (block: string) => {
    let event = 'message';
    const data: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
    }
    return data.length ? { event, data: data.join('\n') } : null;
  };
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) {
        buf = (buf + dec.decode()).replace(/\r\n/g, '\n');
        break;
      }
      buf = (buf + dec.decode(value, { stream: true })).replace(/\r\n/g, '\n');
      let i: number;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const item = parseBlock(buf.slice(0, i));
        buf = buf.slice(i + 2);
        if (item) yield item;
      }
    }
    let i: number;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const item = parseBlock(buf.slice(0, i));
      buf = buf.slice(i + 2);
      if (item) yield item;
    }
    if (buf.trim()) {
      const item = parseBlock(buf);
      if (item) yield item;
    }
  } finally {
    reader.releaseLock();
  }
}

export async function* chat(message: string, history: ChatTurn[], snapshot: AgentSnapshot, signal?: AbortSignal): AsyncGenerator<AgentEvent> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/agent/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, history, snapshot }),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    yield { type: 'error', message: 'Chưa kết nối được máy chủ Trợ lý. Kiểm tra máy chủ đang chạy rồi thử lại nhé.' };
    return;
  }
  if (!res.ok || !res.body) {
    let msg = 'Trợ lý đang bận, bạn thử lại sau ít phút nhé.';
    let fromServer = false;
    try {
      const j = (await res.json()) as { error?: string };
      if (j.error) {
        msg = j.error;
        fromServer = true;
      }
    } catch {
      /* giữ câu mặc định */
    }
    // không có phản hồi từ máy chủ Trợ lý (máy chủ tắt, proxy báo lỗi)
    if (!fromServer && res.status >= 500) msg = 'Chưa kết nối được máy chủ Trợ lý. Kiểm tra máy chủ đang chạy rồi thử lại nhé.';
    if (res.status === 429 && !msg.includes('hạn mức')) msg = 'Bạn hỏi hơi nhanh, chờ một phút rồi hỏi tiếp nhé.';
    yield { type: 'error', message: msg };
    return;
  }
  let terminated = false;
  for await (const { event, data } of readSse(res.body)) {
    try {
      const ev = { type: event, ...JSON.parse(data) } as AgentEvent;
      if (ev.type === 'final' || ev.type === 'error') terminated = true;
      yield ev;
    } catch {
      /* bỏ qua sự kiện hỏng */
    }
  }
  if (!terminated && !signal?.aborted) {
    yield { type: 'error', message: 'Mất kết nối với Trợ lý giữa chừng. Bạn thử lại nhé.' };
  }
}

export async function resume(threadId: string, decisions: Array<{ op_id: string; accept: boolean }>): Promise<void> {
  try {
    await fetch(`${BASE}/agent/resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ thread_id: threadId, decisions }),
    });
  } catch {
    /* chỉ để máy chủ ghi nhận tỉ lệ duyệt; lỗi mạng không ảnh hưởng việc áp đề xuất */
  }
}
