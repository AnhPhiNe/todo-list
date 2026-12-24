import { beforeEach, describe, expect, it } from 'vitest';
import { chonTay, docMay, ganMayYeu, haBac, mucThat, useMay } from './mayYeu';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  useMay.setState({ bac: 0, ep: false });
});

describe('máy yếu', () => {
  it('chỉ hạ chứ không tự nâng, và nhớ cho lần mở sau', () => {
    expect(haBac(1)).toBe(true);
    expect(haBac(1)).toBe(false);
    expect(haBac(2)).toBe(true);
    expect(haBac(1)).toBe(false);
    expect(docMay()).toEqual({ bac: 2, ep: false });
  });

  it('đóng app mở lại thì về đầy đủ, mức tự hạ của bản cũ cũng bỏ', () => {
    localStorage.setItem('nhip-may', JSON.stringify({ bac: 2, ep: false, den: Date.now() + 864e5 }));
    haBac(2);
    sessionStorage.clear();
    expect(docMay()).toEqual({ bac: 0, ep: false });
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

  it('dữ liệu nhớ bị hỏng thì coi như chưa biết', () => {
    sessionStorage.setItem('nhip-may-bac', '{hỏng');
    expect(docMay()).toEqual({ bac: 0, ep: false });
  });

  it('máy rất yếu thì đánh dấu lên trang, bật lại thì gỡ', () => {
    ganMayYeu();
    haBac(2);
    expect(document.documentElement.dataset.may).toBe('yeu');
    chonTay('full');
    expect(document.documentElement.dataset.may).toBeUndefined();
  });
});
