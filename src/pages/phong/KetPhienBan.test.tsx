import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { today } from '../../lib/time';
import type { KetPhien } from '../../store/focus';
import { emptyData } from '../../store/seed';
import type { FocusSession } from '../../store/types';
import { KetPhienBan } from './KetPhienBan';

const phien: FocusSession = { id: 'p1', date: today(), start: 480, minutes: 25, title: '', labelId: 'hoc' };
const mo = (title: string) => {
  const onTra = vi.fn();
  const nghi = vi.fn();
  const ket: KetPhien = { id: 'p1', goc: 25, title, cau: 0, luc: Date.now() };
  const Thu = () => {
    const [tra, setTra] = useState<boolean | null>(null);
    return (
      <KetPhienBan ket={ket} phien={phien} data={{ ...emptyData(), focus: [phien] }} tong={50} sach={2} dem="4:59" tra={tra}
        onTra={(x) => { onTra(x); setTra(x); }} buoc={[{ chu: 'Nghỉ tiếp', lam: nghi }, { chu: 'Học tiếp 25 phút', lam: vi.fn() }]} onXemHang={vi.fn()} />
    );
  };
  render(<Thu />);
  return { onTra, nghi };
};

it('có ghi việc: hỏi xong chưa trước, trả lời rồi mới tới nghỉ hay học tiếp', () => {
  const { onTra, nghi } = mo('Toán bài 3');
  expect(screen.queryByRole('button', { name: /Nghỉ/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Còn dở' }));
  expect(onTra).toHaveBeenCalledWith(false);
  expect(screen.getByText(/2 phiên/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Nghỉ/ }));
  expect(nghi).toHaveBeenCalledOnce();
});

it('không ghi việc: vào thẳng nghỉ hay học tiếp', () => {
  mo('');
  expect(screen.queryByRole('button', { name: 'Xong rồi' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Học tiếp 25 phút' })).toBeTruthy();
});
