/** Hẹn chạy `cb` ở khung hình kế tiếp; tab ẩn (requestAnimationFrame không chạy) thì chậm nhất sau `maxWait` ms. Trả về hàm hủy. */
export function nextFrame(cb: () => void, maxWait = 100): () => void {
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    cancel();
    cb();
  };
  const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(run) : 0;
  const timer = setTimeout(run, maxWait);
  function cancel() {
    if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
    clearTimeout(timer);
  }
  return () => {
    done = true;
    cancel();
  };
}

export interface TokenBuffer {
  /** Thêm một mẩu chữ; hẹn ghi ở khung hình kế tiếp nếu chưa hẹn. */
  push: (text: string) => void;
  /** Ghi ngay phần đang chờ (gọi trước mọi cập nhật khác của câu trả lời để giữ đúng thứ tự). */
  flush: () => void;
}

/**
 * Gom các mẩu chữ Trợ lý gửi về và ghi vào câu trả lời tối đa một lần mỗi khung hình,
 * thay vì dựng lại cả cuộc trò chuyện theo từng mẩu. Chữ cuối cùng giữ nguyên, không mất mẩu nào.
 */
export function createTokenBuffer(write: (text: string) => void, schedule: (cb: () => void) => () => void = nextFrame): TokenBuffer {
  let pending = '';
  let cancel: (() => void) | null = null;
  const flush = () => {
    cancel?.();
    cancel = null;
    if (!pending) return;
    const text = pending;
    pending = '';
    write(text);
  };
  return {
    push: (text) => {
      if (!text) return;
      pending += text;
      cancel ??= schedule(flush);
    },
    flush,
  };
}
