import { act, render, screen } from '@testing-library/react';
import { StrictMode, type ReactElement } from 'react';
import { Lazy, lazyPage } from './lazyRoute';

afterEach(() => vi.useRealTimers());

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('Lazy + khung chờ trễ', () => {
  it('không hiện khung chờ khi tải nhanh, chỉ hiện sau 150ms, rồi thay bằng trang', async () => {
    vi.useFakeTimers();
    const d = deferred<{ default: () => ReactElement }>();
    const Page = lazyPage(() => d.promise);
    render(
      <StrictMode>
        <Lazy page={Page} />
      </StrictMode>,
    );
    expect(screen.queryByRole('status')).toBeNull();
    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    expect(screen.queryByRole('status')).toBeNull();
    await act(async () => {
      vi.advanceTimersByTime(60);
    });
    const skel = screen.getByRole('status');
    expect(skel).toHaveAttribute('aria-busy', 'true');
    expect(skel.querySelector('.boot-canh')).not.toBeNull();
    await act(async () => {
      d.resolve({ default: () => <p>Trang đã tải</p> });
    });
    expect(screen.getByText('Trang đã tải')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('tải nhanh hơn 150ms thì khung chờ không bao giờ hiện', async () => {
    vi.useFakeTimers();
    const d = deferred<{ default: () => ReactElement }>();
    const Page = lazyPage(() => d.promise);
    render(<Lazy page={Page} />);
    await act(async () => {
      vi.advanceTimersByTime(50);
      d.resolve({ default: () => <p>Xong sớm</p> });
    });
    expect(screen.getByText('Xong sớm')).toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('chunk lỗi thì hiện thông báo thử lại thay vì trang trắng, preload lỗi được thử lại lần sau', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let calls = 0;
    const Page = lazyPage(() => {
      calls += 1;
      return Promise.reject(new Error('Failed to fetch dynamically imported module'));
    });
    Page.preload();
    await Promise.resolve();
    await Promise.resolve();
    Page.preload();
    expect(calls).toBe(2);
    render(<Lazy page={Page} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Chưa tải được trang này');
    expect(screen.getByRole('button', { name: 'Tải lại' })).toBeInTheDocument();
    err.mockRestore();
  });

  it('tệp đã tải sẵn thì trang có ngay ở lần vẽ đầu, không trống một nhịp', async () => {
    const Page = lazyPage(() => Promise.resolve({ default: () => <p>Có ngay</p> }));
    await act(async () => Page.preload());
    render(<Lazy page={Page} />);
    expect(screen.getByText('Có ngay')).toBeInTheDocument();
  });
});
