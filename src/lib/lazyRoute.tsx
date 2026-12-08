import { Component, Suspense, lazy, useEffect, useState, type ComponentType, type ErrorInfo, type LazyExoticComponent, type ReactNode } from 'react';
import { useInRouterContext, useNavigate } from 'react-router-dom';
import { useStore } from '../store/store';
import { today } from './time';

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

const CHUNK_ERROR_RE = /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk|Unable to preload CSS/i;

function downloadEmergencyBackup(): void {
  try {
    const blob = new Blob([JSON.stringify({ app: 'nhip', version: 1, data: useStore.getState().data }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nhip-sao-luu-${today()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    /* bỏ qua nếu trình duyệt chặn tải tệp */
  }
}

function RouterHomeButton({ onReset }: { onReset: () => void }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className="chunk-retry"
      onClick={() => {
        navigate('/hom-nay');
        onReset();
      }}
    >
      Về Hôm nay
    </button>
  );
}

function HomeRecoveryButton({ onReset }: { onReset: () => void }) {
  const inRouter = useInRouterContext();
  if (inRouter) return <RouterHomeButton onReset={onReset} />;
  return (
    <button
      type="button"
      className="chunk-retry"
      onClick={() => {
        window.location.assign('/hom-nay');
        onReset();
      }}
    >
      Về Hôm nay
    </button>
  );
}

/** Chặn lỗi tải chunk hoặc lỗi render bất ngờ thay vì để trang trắng; cho về Hôm nay, tải sao lưu hoặc tải lại. */
export class ChunkBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Nhịp] Lỗi giao diện:', error, info);
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (CHUNK_ERROR_RE.test(error.message)) {
      return (
        <div className="skel-page chunk-fail" role="alert">
          <p>Chưa tải được trang này. Kiểm tra kết nối rồi thử lại nhé.</p>
          <button type="button" className="chunk-retry" onClick={() => window.location.reload()}>
            Tải lại
          </button>
        </div>
      );
    }
    return (
      <div className="skel-page chunk-fail" role="alert">
        <p>Trang này vừa gặp trục trặc nhỏ. Dữ liệu của bạn trên máy vẫn an toàn.</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <HomeRecoveryButton onReset={() => this.setState({ error: null })} />
          <button
            type="button"
            className="chunk-retry"
            style={{ background: 'rgba(255,255,255,0.14)', color: '#fff', border: '1px solid rgba(255,255,255,0.2)' }}
            onClick={downloadEmergencyBackup}
          >
            Tải bản sao lưu
          </button>
          <button
            type="button"
            className="chunk-retry"
            style={{ background: 'rgba(255,255,255,0.14)', color: '#fff', border: '1px solid rgba(255,255,255,0.2)' }}
            onClick={() => window.location.reload()}
          >
            Tải lại
          </button>
        </div>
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
