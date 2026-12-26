import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import type { LazyPage } from './lazyRoute';

let xong: () => void = () => undefined;
let hong: (e: Error) => void = () => undefined;
let co = false;
const trang = {
  san: () => co,
  tai: () =>
    new Promise<void>((r, j) => {
      xong = () => {
        co = true;
        r();
      };
      hong = j;
    }),
} as unknown as LazyPage;
vi.mock('./routeChunks', () => ({ trangCua: (p: string) => (p === '/muc-tieu' ? trang : null) }));

import { choHo, kieuTroi, useChuyen, useDuongChon, useGiuTrang } from './chuyenTrang';

let di: (p: string) => void;
function App({ mobile = true }: { mobile?: boolean }) {
  const cho = useGiuTrang(mobile);
  di = useNavigate();
  return (
    <>
      <output>{useDuongChon()}</output>
      <Routes location={cho}>
        <Route path="/hop-viec" element={<p>Hộp việc</p>} />
        <Route path="/lich" element={<p>Lịch</p>} />
        <Route path="/muc-tieu" element={<p>Mục tiêu</p>} />
      </Routes>
    </>
  );
}
const mo = (mobile = true) => render(<MemoryRouter initialEntries={['/hop-viec']}><App mobile={mobile} /></MemoryRouter>);

describe('giữ trang cũ tới khi trang mới có tệp', () => {
  beforeEach(() => {
    co = false;
  });

  it('tệp chưa về thì trang cũ còn nguyên, mục vừa bấm sáng ngay; tệp về thì sang', async () => {
    mo();
    act(() => di('/muc-tieu'));
    expect(screen.getByText('Hộp việc')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('/muc-tieu');
    await act(async () => xong());
    expect(screen.getByText('Mục tiêu')).toBeInTheDocument();
    expect(useChuyen.getState().dich).toBeNull();
  });

  it('đang đợi mà bấm trang khác thì theo trang bấm sau, tệp về muộn không kéo lại', async () => {
    mo();
    act(() => di('/muc-tieu'));
    act(() => di('/lich'));
    expect(screen.getByText('Lịch')).toBeInTheDocument();
    await act(async () => xong());
    expect(screen.getByText('Lịch')).toBeInTheDocument();
  });

  it('điện thoại đổi trang ngay lúc chạm; máy tính thì trang cũ trôi ra trước rồi mới đổi; đổi ý quay về thì trang cũ hiện lại ngay', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const cancel = vi.fn();
    const animate = vi.fn(() => ({ cancel }) as unknown as Animation);
    const khung = document.createElement('div');
    khung.dataset.trangTroi = '';
    khung.animate = animate as never;
    document.body.append(khung);
    const dt = mo();
    act(() => void vi.advanceTimersByTime(1000));
    act(() => di('/lich'));
    expect(screen.getByText('Lịch')).toBeInTheDocument();
    expect(animate).not.toHaveBeenCalled();
    dt.unmount();
    mo(false);
    act(() => void vi.advanceTimersByTime(1000));
    act(() => di('/lich'));
    expect(animate).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Hộp việc')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('/lich');
    act(() => di('/hop-viec'));
    expect(cancel).toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.getByText('Hộp việc')).toBeInTheDocument();
    act(() => di('/lich'));
    act(() => void vi.advanceTimersByTime(120));
    expect(screen.getByText('Lịch')).toBeInTheDocument();
    khung.remove();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('mất mạng thì vẫn sang, để trang báo lỗi và cho tải lại', async () => {
    mo();
    act(() => di('/muc-tieu'));
    await act(async () => hong(new Error('mạng')));
    expect(screen.getByText('Mục tiêu')).toBeInTheDocument();
  });
});

describe('hướng trôi', () => {
  it('sang tab bên phải thì vào từ phải; vào trang con thì tiến lại gần, quay ra thì lùi', () => {
    expect(kieuTroi('/hom-nay', '/lich', true).vao(1)).toBe('translateX(18px)');
    expect(kieuTroi('/khac', '/hop-viec', true).vao(1)).toBe('translateX(-18px)');
    expect(kieuTroi('/khac', '/muc-tieu', true).vao(1)).toContain('scale(0.965)');
    expect(kieuTroi('/muc-tieu', '/khac', true).vao(1)).toContain('scale(1.03)');
    expect(kieuTroi('/hom-nay', '/nhat-ky', false).vao(1)).toBe('translateY(26px)');
  });

  it('trang có thứ bấm được trên mặt hồ thì hồ đứng yên; trang khác dịch nhưng không hở mép', () => {
    for (const p of ['/hom-nay', '/tap-trung', '/xep-hang']) expect(choHo(p)).toBe('none');
    for (const p of ['/hop-viec', '/lich', '/muc-tieu', '/nhat-ky', '/gop-y']) {
      const [, x, s] = /translateX\((-?[\d.]+)%\) scale\(([\d.]+)\)/.exec(choHo(p))!;
      expect(Math.abs(Number(x))).toBeLessThanOrEqual(((Number(s) - 1) * 100) / 2 + 1e-6);
    }
  });
});
