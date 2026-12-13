import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSaveHealth } from './saveHealth';
import { useStore } from './store';

function quota() {
  const err = new Error('quota');
  err.name = 'QuotaExceededError';
  return err;
}

describe('báo khi trình duyệt từ chối lưu', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useSaveHealth.setState({ failed: false, pending: null });
  });

  it('ghi bị từ chối thì bật cảnh báo, ghi lại được thì tắt', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key) => {
      if (String(key).includes('nhip-v2')) throw quota();
    });
    useStore.getState().addTask({ title: 'Đi chợ' });
    expect(useSaveHealth.getState().failed).toBe(true);
    expect(useSaveHealth.getState().pending?.value).toContain('Đi chợ');

    // vẫn bị từ chối: Thử lại báo thất bại, cảnh báo còn đó
    expect(useSaveHealth.getState().retry()).toBe(false);
    expect(useSaveHealth.getState().failed).toBe(true);

    spy.mockRestore();
    expect(useSaveHealth.getState().retry()).toBe(true);
    expect(useSaveHealth.getState().failed).toBe(false);
    const saved = Object.keys(localStorage).find((k) => k.includes('nhip-v2') && !k.includes('-hong-'));
    expect(saved && localStorage.getItem(saved)).toContain('Đi chợ');
  });

  it('lần ghi sau thành công cũng tắt cảnh báo', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw quota();
    });
    useStore.getState().addTask({ title: 'Mua hoa' });
    expect(useSaveHealth.getState().failed).toBe(true);
    spy.mockRestore();
    useStore.getState().addTask({ title: 'Tưới cây' });
    expect(useSaveHealth.getState().failed).toBe(false);
  });
});
