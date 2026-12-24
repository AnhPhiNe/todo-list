import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bangGia } from '../../lib/xepHangGia';
import { today } from '../../lib/time';
import { emptyData } from '../../store/seed';
import { useStore } from '../../store/store';
import { datMayBang, guiPhien, roiBang, taiToi, thamGia, useXepHang, type GoiBang } from '../../store/xepHang';
import { Khung, XepHangPage } from './XepHangPage';

const phien = (id: string, minutes: number) => ({ id, date: today(), start: 0, minutes, title: 'Việc bí mật', labelId: 'canhan' });
/** Máy chủ giả có ghi lại các lần gọi. */
function may(kieu: string) {
  const m = bangGia(kieu);
  const goi: Array<[string, Record<string, unknown> | undefined]> = [];
  const f: GoiBang = (h, t) => {
    goi.push([h, t]);
    return m.goi(h, t);
  };
  datMayBang(f);
  return { m, goi, gui: () => goi.filter(([h]) => h === 'leaderboard_sync').map(([, t]) => t!) };
}
const mo = () => render(<MemoryRouter><XepHangPage /></MemoryRouter>);

beforeEach(() => {
  localStorage.clear();
  useStore.setState({ data: { ...emptyData(), focus: [phien('fthat1234', 25)] }, toast: null });
});
afterEach(() => {
  cleanup();
  datMayBang(null);
});

describe('bảng xếp hạng', () => {
  it('chưa tham gia thì không gửi giờ học; tham gia rồi mới gửi, không kèm tên việc', async () => {
    const { gui } = may('chua');
    await taiToi();
    expect(await guiPhien()).toBe(false);
    expect(gui()).toHaveLength(0);
    mo();
    fireEvent.click(await screen.findByRole('button', { name: /Tham gia/ }));
    const o = screen.getByLabelText('Mọi người thấy bạn là');
    fireEvent.change(o, { target: { value: 'zalo 09' } });
    fireEvent.submit(o.closest('form')!);
    expect(await screen.findByText(/không được có link/)).toBeTruthy();
    expect(useXepHang.getState().toi?.joined).toBe(false);
    fireEvent.change(o, { target: { value: ' Mèo  Ngủ ' } });
    fireEvent.submit(o.closest('form')!);
    await waitFor(() => expect(useStore.getState().toast?.message).toBe('Bạn đã lên bảng với tên Mèo Ngủ.'));
    expect(gui()[0].p_sessions).toMatchObject([{ id: 'fthat1234', minutes: 25 }]);
    expect(JSON.stringify(gui())).not.toContain('bí mật');
  });

  it('gửi một lần, bớt giờ thì gửi lại, hoàn tác thì bỏ; mất mạng thì để dành', async () => {
    const { m, gui } = may('co');
    await taiToi();
    await guiPhien();
    await guiPhien();
    expect(gui()).toHaveLength(1);
    m.mang = false;
    useStore.setState((s) => ({ data: { ...s.data, focus: [phien('fthat1234', 15)] } }));
    expect(await guiPhien()).toBe(false);
    m.mang = true;
    expect(await guiPhien()).toBe(true);
    expect(gui().at(-1)!.p_sessions).toMatchObject([{ minutes: 15 }]);
    useStore.setState((s) => ({ data: { ...s.data, focus: [] } }));
    await guiPhien();
    expect(gui().at(-1)!.p_remove).toEqual(['fthat1234']);
  });

  it('rời rồi tham gia lại thì gửi lại từ đầu', async () => {
    const { gui } = may('co');
    await taiToi();
    await guiPhien();
    expect(await roiBang()).toBe('ok');
    expect(await guiPhien()).toBe(false);
    expect(await thamGia('Sao Sớm')).toBe('ok');
    expect(gui().at(-1)!.p_sessions).toHaveLength(1);
  });

  it('bị cấm thì không gửi và có đường nhắn lại', async () => {
    const { gui } = may('cam');
    mo();
    expect(await screen.findByRole('button', { name: /Bạn bị cấm lên bảng/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tên của bạn' })).toBeNull();
    await guiPhien();
    expect(gui()).toHaveLength(0);
  });

  it('báo tên một lần; mất mạng thì giữ bảng cũ và nói giờ', async () => {
    const { m } = may('co');
    mo();
    fireEvent.click((await screen.findAllByRole('button', { name: /Mây Trôi/ }))[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Báo tên không phù hợp' }));
    expect(await screen.findByText(/Đã báo/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Đóng' }).at(-1)!);
    m.mang = false;
    window.dispatchEvent(new Event('online'));
    expect(await screen.findByText(/Mất mạng. Đây là bảng lúc/)).toBeTruthy();
    expect(screen.getAllByText('Mây Trôi').length).toBeGreaterThan(0);
  });

  it('máy chủ chưa có bảng thì báo chưa mở', async () => {
    datMayBang(async () => ({ data: null, error: { code: 'PGRST202' } }));
    mo();
    expect(await screen.findByText('Bảng xếp hạng chưa mở')).toBeTruthy();
  });
});

describe('ảnh trên bảng', () => {
  it('có ảnh thì ảnh nằm trong khung hạng; không có thì là huy hiệu', () => {
    const { container, rerender } = render(<Khung r={{ name: 'Lan', rank: 3, photo: 'https://lh3.googleusercontent.com/a/x=s96-c' }} co={52} />);
    expect(container.querySelector('.hg-ten s img')).toHaveAttribute('src', 'https://lh3.googleusercontent.com/a/x=s256-c');
    rerender(<Khung r={{ name: 'Lan', rank: 3 }} co={52} />);
    expect(container.querySelector('.hg-ten')).toBeNull();
  });
});
