import { Component, createElement, useEffect, useLayoutEffect, useState, type ComponentProps, type ComponentType, type ErrorInfo, type ReactNode } from 'react';
import { useInRouterContext, useNavigate } from 'react-router-dom';
import { CanhCho } from '../components/BootSplash';
import { useStore } from '../store/store';
import { luuTep } from './luuTep';
import { boMan, giuMan } from './moCanh';
import { today } from './time';

export type LazyPage<T extends ComponentType<any> = ComponentType> = ComponentType<ComponentProps<T>> & {
  preload: () => void;
  /** tải tệp, xong thì báo; lỗi mạng thì ném lỗi */
  tai: () => Promise<unknown>;
  /** tệp đã có, vẽ được ngay */
  san: () => boolean;
};

/**
 * Trang tách tệp riêng, có preload(): tải trước khi rảnh, rê chuột hoặc vừa chạm; lỗi mạng được thử lại lần sau.
 * Không dùng React.lazy: Suspense giữ khung chờ ít nhất 300ms dù tệp đã về, nên lần đầu mở trang nào cũng trống rồi nháy.
 * Ở đây tệp có sẵn thì vẽ ngay, tệp vừa về thì thay ngay. `cho` là thứ hiện trong lúc đợi.
 */
export function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>, cho: ReactNode = <DelayedSkeleton />): LazyPage<T> {
  let pending: Promise<T> | null = null;
  let co: T | null = null;
  const run = () =>
    (pending ??= load().then(
      (m) => (co = m.default),
      (e) => {
        pending = null;
        throw e;
      },
    ));
  function Trang(props: ComponentProps<T>) {
    const [C, setC] = useState<T | null>(() => co);
    const [loi, setLoi] = useState<{ e: unknown } | null>(null);
    useLayoutEffect(() => {
      if (C) return;
      let bo = false;
      const tha = giuMan(); // đang mở app thì màn mở app đợi trang này luôn, khỏi hiện thêm một màn chờ
      run().then(
        (c) => !bo && setC(() => c),
        (e) => !bo && setLoi({ e }),
      );
      return () => {
        bo = true;
        tha();
      };
    }, [C]);
    if (loi) throw loi.e;
    return C ? createElement(C, props) : cho;
  }
  Trang.preload = () => {
    void run().catch(() => undefined);
  };
  Trang.tai = run;
  Trang.san = () => co !== null;
  return Trang;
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
    <div className="tai-trang" role="status" aria-busy="true" aria-label={label}>
      <CanhCho tuDau />
      <p aria-hidden="true">{label}</p>
    </div>
  );
}

const CHUNK_ERROR_RE = /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk|Unable to preload CSS/i;

function downloadEmergencyBackup(): void {
  try {
    const blob = new Blob([JSON.stringify({ app: 'nhip', version: 1, data: useStore.getState().data }, null, 2)], { type: 'application/json' });
    luuTep(blob, `nhip-sao-luu-${today()}.json`);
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
    boMan(); // đang mở app mà lỗi thì phải thấy được lời báo và nút thử lại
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

/** Một trang tách tệp, có chặn lỗi tải. */
export function Lazy({ page: Page }: { page: ComponentType }) {
  return (
    <ChunkBoundary>
      <Page />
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
