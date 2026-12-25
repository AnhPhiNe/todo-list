import { act, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { FocusRun } from '../lib/focus';
import { AM_KEY } from '../lib/amNen/khoa';
import * as nhac from '../lib/nhac';
import { saveRun } from '../store/focus';
import { useFocusWatcher } from './useFocusWatcher';

vi.mock('../lib/nhac', () => ({ langNhac: vi.fn() }));
const Khung = () => { useFocusWatcher(); return null; };
const phien = (o: Partial<FocusRun>): FocusRun => {
  const now = Date.now();
  return { phase: 'work', end: now + 1_500_000, total: 1500, title: 'Đọc', labelId: 'hoc', work: 25, brk: 5, ...o };
};
const dat = (o: Partial<FocusRun>) => act(() => saveRun(phien(o)));

beforeEach(() => { localStorage.clear(); vi.mocked(nhac.langNhac).mockClear(); });

describe('nhạc theo phiên tập trung', () => {
  it('sang giờ nghỉ thì lặng nhạc một lần, vào phiên mới thì phát lại', () => {
    render(<MemoryRouter><Khung /></MemoryRouter>);
    dat({});
    expect(nhac.langNhac).not.toHaveBeenCalled();
    dat({ phase: 'break' });
    dat({ phase: 'break', title: 'x' });
    expect(vi.mocked(nhac.langNhac).mock.calls).toEqual([[true]]);
    dat({});
    expect(nhac.langNhac).toHaveBeenLastCalledWith(false);
  });

  it('đã tắt "Nhỏ dần khi hết phiên" thì nhạc cứ phát', () => {
    localStorage.setItem(AM_KEY, JSON.stringify({ fade: false }));
    render(<MemoryRouter><Khung /></MemoryRouter>);
    dat({ phase: 'break' });
    expect(nhac.langNhac).toHaveBeenLastCalledWith(false);
  });
});
