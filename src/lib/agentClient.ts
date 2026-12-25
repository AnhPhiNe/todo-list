import type { AgentSnapshot } from './agentSnapshot';
import { getDeviceId } from './supabase';
import { useAuth } from '../store/auth';

/** Địa chỉ máy chủ Trợ lý. Khi chạy dev, Vite chuyển /agent sang cổng 8000 (vite.config.ts). */
const BASE: string = ((import.meta.env.VITE_AGENT_URL as string | undefined) ?? '').replace(/\/+$/, '');

function authHeaders(): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = useAuth.getState().session?.access_token;
  if (token) h.Authorization = `Bearer ${token}`;
  const devId = getDeviceId();
  if (devId) h['X-Nhip-Device'] = devId;
  return h;
}

/** Lý do từ chối lượt mà máy chủ không kèm câu giải thích. */
/** Số ký tự tối đa của một câu, khớp ChatRequest.message ở agent/app/schemas.py. */
export const MAX_MESSAGE = 4000;

const REFUSAL_FALLBACK: Record<string, string> = {
  trial_full: 'Hôm nay Trợ lý đã nhận đủ người dùng mới, mai bạn quay lại nhé. Phần còn lại của Nhịp vẫn dùng bình thường.',
  device_required: 'Trình duyệt chưa gửi được mã thiết bị nên chưa mở được lượt miễn phí. Hãy tải lại trang rồi thử lại.',
};

/**
 * Xóa tài khoản đang đăng nhập (máy chủ Trợ lý dùng quyền quản trị, bắt buộc có JWT).
 * Chỉ báo kết quả; dọn dữ liệu trên máy do finishAccountDeletion lo.
 */
export async function deleteAccount(): Promise<{ ok: boolean; error?: string }> {
  if (!useAuth.getState().session?.access_token) return { ok: false, error: 'Bạn cần đăng nhập để xóa tài khoản.' };
  try {
    const res = await fetch(`${BASE}/agent/account/delete`, { method: 'POST', headers: authHeaders() });
    if (res.ok) {
      const contentType = res.headers?.get('content-type')?.toLowerCase() ?? '';
      if (contentType.includes('text/html')) {
        return { ok: false, error: 'Chưa kết nối đúng máy chủ Trợ lý nên chưa xóa được tài khoản. Bạn thử lại sau nhé.' };
      }
      return { ok: true };
    }
    let error: string | undefined;
    try {
      const j = (await res.json()) as { error?: unknown };
      if (typeof j.error === 'string' && j.error) error = j.error;
    } catch {
      /* giữ câu mặc định */
    }
    return { ok: false, error: error ?? 'Chưa xóa được tài khoản. Tài khoản của bạn vẫn còn nguyên, bạn thử lại sau nhé.' };
  } catch {
    return { ok: false, error: 'Chưa kết nối được máy chủ nên tài khoản chưa bị xóa. Bạn thử lại sau nhé.' };
  }
}

let lastWarmMs = 0;

/** Đánh thức máy chủ Trợ lý (nếu ngủ trên HF/Render) bằng 1 ping /health nhẹ, tối đa 1 lần mỗi 2 phút. */
export function warmAgent(): void {
  if (!BASE) return;
  const now = Date.now();
  if (now - lastWarmMs < 120_000) return;
  lastWarmMs = now;
  void fetch(`${BASE}/health`, { method: 'GET' }).catch(() => {
    /* im lặng */
  });
}

export interface AgentOp {
  id: string;
  type:
    | 'schedule' | 'add_task' | 'move' | 'complete' | 'update_task' | 'remember' | 'forget'
    | 'add_series' | 'move_series' | 'reschedule_series' | 'update_series';
  args: Record<string, unknown>;
  preview: string;
  risk: 'low' | 'medium';
}

interface AgentQuota {
  plan: string;
  credits: number;
  used: number;
  remaining: number;
  trial_exempt?: boolean;
  paid_credits?: number;
}

type AgentEvent =
  | ({ type: 'quota' } & AgentQuota)
  | { type: 'token'; text: string }
  | { type: 'step'; tool: string; phase: 'start' | 'end'; ok?: boolean; error?: string | null; notes?: string[]; args?: Record<string, unknown> }
  /** bản nháp tới lúc này, chỉ để xem trong lúc chờ; thẻ duyệt vẫn lấy từ 'proposal' */
  | { type: 'draft'; ops: AgentOp[] }
  | { type: 'proposal'; thread_id: string; ops: AgentOp[] }
  | {
      type: 'final'; text: string; thread_id: string; tokens: number; ms: number; pending: boolean;
      /** mã các mục trên thẻ cũ Trợ lý rút lại ("<id tin nhắn>.<op_id>"), chỉ đóng đúng các mục này */
      withdrawn?: string[];
      withdraw_pending?: boolean;
    }
  | { type: 'error'; message: string; code?: string; quota?: AgentQuota };

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

/** Lỗi do nơi đặt máy chủ (Hugging Face, proxy) trả về, không phải Trợ lý: Trợ lý luôn nói tiếng Việt và mã lỗi viết thường. */
const loiNoiDatMayChu = (j: { error?: string; code?: string }) =>
  j.code ? /^[A-Z_]+$/.test(j.code) : Boolean(j.error) && !/[À-ỹĐđ]/.test(j.error!);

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

export async function* chat(
  message: string,
  history: ChatTurn[],
  snapshot: AgentSnapshot,
  requestId: string,
  signal?: AbortSignal,
): AsyncGenerator<AgentEvent> {
  if (snapshot.taskSeries && (snapshot.taskSeries.length > 128 || snapshot.taskSeries.some(s => s.skipped.length > 512))) {
    yield { type: 'error', code: 'series_context_limit', message: 'Lịch có quá nhiều chuỗi hoặc buổi đã bỏ qua để Trợ lý kiểm tra an toàn. Bạn vẫn có thể chỉnh chuỗi trong Lịch.' };
    return;
  }
  let res: Response;
  try {
    res = await fetch(`${BASE}/agent/chat`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ request_id: requestId, message, history, snapshot }),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    yield { type: 'error', code: 'network_uncertain', message: 'Chưa kết nối được máy chủ Trợ lý. Gửi lại cùng câu để Nhịp kiểm tra lượt cũ.' };
    return;
  }
  if (!res.ok || !res.body) {
    let msg = 'Trợ lý đang bận, bạn thử lại sau ít phút nhé.';
    let fromServer = false;
    let code: string | undefined;
    let quota: AgentQuota | undefined;
    try {
      const j = (await res.json()) as { error?: string; code?: string; quota?: AgentQuota };
      if (!loiNoiDatMayChu(j)) {
        if (j.error) {
          msg = j.error;
          fromServer = true;
        }
        code = j.code;
        quota = j.quota;
      }
    } catch {
      /* giữ câu mặc định */
    }
    // nơi đặt máy chủ chặn trước khi câu hỏi tới được Trợ lý: lượt chưa bị tính
    if (!fromServer && [401, 402, 403, 404].includes(res.status)) msg = 'Máy chủ Trợ lý đang tạm nghỉ, không phải do lượt của bạn. Lượt của bạn vẫn còn nguyên, bạn thử lại sau nhé.';
    // không có phản hồi từ máy chủ Trợ lý (máy chủ tắt, proxy báo lỗi)
    if (!fromServer && res.status >= 500) {
      code = 'network_uncertain';
      msg = 'Chưa kết nối được máy chủ Trợ lý. Gửi lại cùng câu để Nhịp kiểm tra lượt cũ.';
    }
    if (res.status === 429 && !fromServer) msg = 'Bạn hỏi hơi nhanh, chờ một phút rồi hỏi tiếp nhé.';
    if (res.status === 413) msg = 'Dữ liệu gửi tới Trợ lý quá lớn.';
    if (!fromServer && code && REFUSAL_FALLBACK[code]) msg = REFUSAL_FALLBACK[code];
    yield { type: 'error', message: msg, code, quota };
    return;
  }
  const contentType = res.headers?.get('content-type')?.toLowerCase() ?? '';
  if (contentType.includes('text/html')) {
    yield {
      type: 'error',
      code: 'network_uncertain',
      message: 'Không kết nối đúng tới máy chủ Trợ lý (nhận về trang HTML thay vì luồng dữ liệu — kiểm tra lại cấu hình kết nối máy chủ).',
    };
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
    yield { type: 'error', code: 'network_uncertain', message: 'Mất kết nối với Trợ lý giữa chừng. Gửi lại cùng câu để Nhịp kiểm tra lượt cũ.' };
  }
}

export async function resume(threadId: string, decisions: Array<{ op_id: string; accept: boolean; applied?: boolean }>, applyMs?: number, proposalMs?: number): Promise<void> {
  try {
    await fetch(`${BASE}/agent/resume`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ thread_id: threadId, decisions, apply_ms: applyMs, proposal_ms: proposalMs }),
    });
  } catch {
    /* chỉ để máy chủ ghi nhận tỉ lệ duyệt; lỗi mạng không ảnh hưởng việc áp đề xuất */
  }
}
