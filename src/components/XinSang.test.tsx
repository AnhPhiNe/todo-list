import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const may = vi.hoisted(() => ({ quyen: 'default' as string, duoc: false, moTrang: 0 }));
vi.mock('../lib/laApp', () => ({ laApp: () => true, LINK_DANG_NHAP: '' }));
vi.mock('../lib/nhacApp', () => ({
  xinQuyen: async () => may.quyen,
  Nhip: { quyenKin: async () => ({ duoc: may.duoc }), xinKin: async () => void may.moTrang++, datKin: async () => undefined },
}));

import { useInstall } from '../lib/install';
import { useKin } from '../lib/nhacKin';
import { datQuyenApp } from '../lib/notify';
import { today } from '../lib/time';
import { useStore } from '../store/store';
import { CHO_HEN_MS } from './MoiCai';
import { XinSang } from './XinSang';

const hop = () => screen.queryByRole('region', { name: 'Xin sáng màn hình khi nhắc' });
const cho = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const luuViec = () => act(() => useInstall.setState({ hen: { ten: 'Nộp báo cáo', ngay: today(), gio: 1080, nhac: 1070 } }));
const datNhac = (enabled?: boolean) =>
  useStore.setState((s) => ({ toast: null, data: { ...s.data, settings: { ...s.data.settings, notify: enabled === undefined ? undefined : { enabled, leadMinutes: 10, habits: true } } } }));
const ve = () => render(<MemoryRouter initialEntries={['/hom-nay']}><XinSang /></MemoryRouter>);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  localStorage.setItem('nhip-welcomed', '1');
  Object.assign(may, { quyen: 'default', duoc: false, moTrang: 0 });
  datQuyenApp('default');
  datNhac();
  useInstall.setState({ hen: null });
  useKin.setState({ co: true, duoc: false, moi: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('XinSang', () => {
  it('chỉ hỏi sau khi lưu việc có giờ; Cho phép thì bật nhắc rồi mở trang của máy; không hỏi lại', async () => {
    may.quyen = 'granted';
    const { unmount } = ve();
    await cho(5000);
    expect(hop()).toBeNull();
    luuViec();
    await cho(CHO_HEN_MS + 50);
    expect(hop()).toHaveTextContent('Sáng màn hình lúc 17:50 để nhắc bạn?');
    fireEvent.click(screen.getByRole('button', { name: 'Cho phép' }));
    await cho(50);
    expect(useStore.getState().data.settings.notify?.enabled).toBe(true);
    expect(may.moTrang).toBe(1);
    unmount();
    act(() => useStore.setState({ toast: null }));
    ve();
    luuViec();
    await cho(CHO_HEN_MS + 50);
    expect(hop()).toBeNull();
  });

  it('không cho thông báo thì không mở trang toàn màn hình, không bật nhắc', async () => {
    may.quyen = 'denied';
    ve();
    luuViec();
    await cho(CHO_HEN_MS + 50);
    fireEvent.click(screen.getByRole('button', { name: 'Cho phép' }));
    await cho(50);
    expect(may.moTrang).toBe(0);
    expect(useStore.getState().data.settings.notify?.enabled).not.toBe(true);
  });

  it('Để sau thì thôi hẳn', async () => {
    ve();
    luuViec();
    await cho(CHO_HEN_MS + 50);
    fireEvent.click(screen.getByRole('button', { name: 'Để sau' }));
    act(() => useStore.setState({ toast: null }));
    luuViec();
    await cho(CHO_HEN_MS + 50);
    expect(hop()).toBeNull();
  });

  it('đủ quyền, đã tự tắt nhắc, hay app cũ chưa có chức năng thì không hỏi', async () => {
    datQuyenApp('granted');
    datNhac(true);
    useKin.setState({ duoc: true });
    ve();
    luuViec();
    await cho(CHO_HEN_MS + 50);
    expect(hop()).toBeNull();
    act(() => {
      useKin.setState({ duoc: false });
      datNhac(false);
    });
    await cho(CHO_HEN_MS + 50);
    expect(hop()).toBeNull();
    act(() => {
      datNhac(true);
      useKin.setState({ co: false });
    });
    await cho(CHO_HEN_MS + 50);
    expect(hop()).toBeNull();
    act(() => useKin.setState({ co: true }));
    await cho(CHO_HEN_MS + 50);
    expect(hop()).not.toBeNull();
  });
});
