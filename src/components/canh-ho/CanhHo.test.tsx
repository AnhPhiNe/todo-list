import { act, fireEvent, render, screen } from '@testing-library/react';
import { __datLaiNhac, daHoiNhac, useNhac } from '../../lib/nhac';
import { emptyData } from '../../store/seed';
import type { FocusSession } from '../../store/types';
import { HopKet } from '../../pages/focus/HopKet';
import { DOI_MOI_MS, LoiMoiNhac } from '../am-thanh/AmThanh';

const phien = { id: 'p1', date: '2026-12-25', start: 540, minutes: 25, title: 'Viết báo cáo' } as unknown as FocusSession;
const ve = (tong: number, dich: number) =>
  render(
    <HopKet
      ket={{ id: 'p1', goc: 25, title: 'Viết báo cáo', cau: 0, luc: Date.now() }}
      phien={phien} data={{ ...emptyData(), focus: [phien] }} tomTat={`Hôm nay ${tong}/${dich} phút`} mucTieu={{ tong, dich }}
      coVu={['Mai']} buoc={[{ chu: 'Nghỉ tiếp', lam: () => {} }]} onXemHang={() => {}} onDong={() => {}}
    />,
  );

describe('hộp hết phiên', () => {
  it('có tên việc, còn bao nhiêu phút, bạn cổ vũ, và vẫn sửa giờ được', () => {
    ve(100, 120);
    expect(screen.getByRole('dialog', { name: 'Xong 25 phút' })).toBeInTheDocument();
    expect(screen.getByText('Viết báo cáo')).toBeInTheDocument();
    expect(screen.getByText('Còn 20 phút nữa là đủ mục tiêu.')).toBeInTheDocument();
    expect(screen.getByText('Mai đã cổ vũ bạn')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sửa giờ' }));
    expect(screen.getByRole('dialog', { name: 'Sửa giờ' })).toBeInTheDocument();
    expect(document.querySelector('.canh-ho')).toBeNull();
  });

  it('đủ hoặc vượt mục tiêu thì báo đã đủ, đường sóng không tràn', () => {
    ve(150, 120);
    expect(screen.getByText('Đủ mục tiêu hôm nay rồi!')).toBeInTheDocument();
    expect(document.querySelector<HTMLElement>('.song-td')!.style.getPropertyValue('--b')).toBe('1');
  });
});

it('lời mời nhạc: bấm Bật nhạc thì nán lại báo có nhạc rồi mới lui', () => {
  vi.useFakeTimers();
  localStorage.clear();
  __datLaiNhac();
  const xong = vi.fn();
  render(<LoiMoiNhac onXong={xong} />);
  act(() => void vi.advanceTimersByTime(DOI_MOI_MS));
  fireEvent.click(screen.getByRole('button', { name: 'Bật nhạc' }));
  expect(daHoiNhac()).toBe(true);
  expect(xong).not.toHaveBeenCalled();
  act(() => useNhac.setState({ phat: true, cho: false }));
  expect(screen.getByText('Có nhạc rồi!')).toBeInTheDocument();
  act(() => void vi.advanceTimersByTime(3100));
  expect(xong).toHaveBeenCalledTimes(1);
  __datLaiNhac();
  vi.useRealTimers();
});
