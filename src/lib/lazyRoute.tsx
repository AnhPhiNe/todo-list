import { Component, Suspense, lazy, useEffect, useState, type ComponentType, type LazyExoticComponent, type ReactNode } from 'react';

export type LazyPage<T extends ComponentType<any> = ComponentType> = LazyExoticComponent<T> & { preload: () => void };

/** React.lazy có thêm preload(): tải trước chunk khi rảnh hoặc khi rê chuột vào link, lỗi mạng được thử lại lần sau. */
export function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>): LazyPage<T> {
  let pending: Promise<{ default: T }> | null = null;
  const run = () =>
    (pending ??= load().catch((e) => {
      pending = null;
      throw e;
    }));
  const Comp = lazy(run) as LazyPage<T>;
  Comp.preload = () => {
    void run().catch(() => undefined);
  };
  return Comp;
}

/** Chỉ hiện sau `delay` ms: tải nhanh thì không nhấp nháy khung chờ. */
export function DelayedSkeleton({ delay = 150, label = 'Đang tải trang…' }: { delay?: number; label?: string }) {
  const [show, setShow] = useState(delay <= 0);
  useEffect(() => {
    if (delay <= 0) return;
    const id = setTimeout(() => setShow(true), delay);
    return () => clearTimeout(id);
  }, [delay]);
  if (!show) return null;
  return (
    <div className="skel-page" role="status" aria-busy="true" aria-label={label}>
      <div className="skel skel-title" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="skel skel-row" />
      ))}
    </div>
  );
}

/** Khung xám dạng danh sách cho lúc dữ liệu đám mây đang kéo về lần đầu. */
export function ListSkeleton({ rows = 4, label = 'Đang tải dữ liệu của bạn…' }: { rows?: number; label?: string }) {
  return (
    <div className="skel-list" role="status" aria-busy="true" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skel skel-row" />
      ))}
    </div>
  );
}

/** Chunk không tải được (mất mạng khi chưa cache, bản mới vừa thay) thì cho thử lại thay vì trang trắng. */
export class ChunkBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="skel-page chunk-fail" role="alert">
        <p>Chưa tải được trang này. Kiểm tra kết nối rồi thử lại nhé.</p>
        <button type="button" className="chunk-retry" onClick={() => window.location.reload()}>
          Tải lại
        </button>
      </div>
    );
  }
}

/** Một trang lazy trong Suspense có khung chờ trễ 150ms và chặn lỗi tải chunk. */
export function Lazy({ page: Page, fallback }: { page: ComponentType; fallback?: ReactNode }) {
  return (
    <ChunkBoundary>
      <Suspense fallback={fallback ?? <DelayedSkeleton />}>
        <Page />
      </Suspense>
    </ChunkBoundary>
  );
}

/** Gọi fn khi trình duyệt rảnh (hoặc sau ~1,5s nếu không có requestIdleCallback). */
export function whenIdle(fn: () => void, timeout = 3000): () => void {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
  if (typeof w.requestIdleCallback === 'function') {
    const id = w.requestIdleCallback(fn, { timeout });
    return () => w.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(fn, 1500);
  return () => window.clearTimeout(id);
}
