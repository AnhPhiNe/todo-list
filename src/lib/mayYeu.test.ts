import { beforeEach, describe, expect, it, vi } from 'vitest';
import { __datLaiMay, chonTay, docMay, ganMayYeu, haBac, mucThat, THU_LAI_MS, useMay } from './mayYeu';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  __datLaiMay();
});

describe('máy yếu', () => {
  it('hạ từng bậc, báo lại bậc cũ thì bỏ qua', () => {
    expect(haBac(1)).toBe(true);
    expect(haBac(1)).toBe(false);
    expect(haBac(2)).toBe(true);
    expect(haBac(1)).toBe(false);
  });

  it('tải lại trang thì về đầy đủ, mức nhớ của các bản cũ cũng bỏ', () => {
    localStorage.setItem('nhip-may', JSON.stringify({ bac: 2, ep: false, den: Date.now() + 864e5 }));
    sessionStorage.setItem('nhip-may-bac', '2');
    expect(docMay()).toEqual({ bac: 0, ep: false });
    haBac(2);
    expect(docMay()).toEqual({ bac: 0, ep: false });
    expect(sessionStorage.getItem('nhip-may-bac')).toBeNull();
  });

  it('một lát sau tự thử lên lại, vẫn chậm mãi thì thôi', () => {
    vi.useFakeTimers();
    haBac(2);
    vi.advanceTimersByTime(THU_LAI_MS[0]!);
    expect(useMay.getState().bac).toBe(1);
    haBac(2);
    vi.advanceTimersByTime(THU_LAI_MS[1]!);
    expect(useMay.getState().bac).toBe(1);
    haBac(2);
    vi.advanceTimersByTime(3600_000);
    expect(useMay.getState().bac).toBe(2);
    vi.useRealTimers();
  });

  it('người dùng tự bật lại thì không hạ nữa', () => {
    haBac(2);
    chonTay('full');
    expect(useMay.getState().bac).toBe(0);
    expect(haBac(2)).toBe(false);
    sessionStorage.clear();
    expect(docMay()).toEqual({ bac: 0, ep: true });
  });

  it('mức đang chạy là mức nhẹ hơn giữa ý người dùng và sức máy', () => {
    expect(mucThat({}, 0)).toBe('full');
    expect(mucThat({ hieuUng: 'full' }, 1)).toBe('light');
    expect(mucThat({ hieuUng: 'off' }, 1)).toBe('off');
    expect(mucThat({ hieuUng: 'light' }, 2)).toBe('off');
  });

  it('máy rất yếu thì đánh dấu lên trang, bật lại thì gỡ', () => {
    ganMayYeu();
    haBac(2);
    expect(document.documentElement.dataset.may).toBe('yeu');
    chonTay('full');
    expect(document.documentElement.dataset.may).toBeUndefined();
    useMay.setState({ mem: true });
    expect(document.documentElement.dataset.may).toBe('mem');
  });
});
