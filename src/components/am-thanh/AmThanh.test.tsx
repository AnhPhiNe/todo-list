import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { __datLaiNhac, useNhac } from '../../lib/nhac';
import { HopAmThanh, LoaTrongPhong, NutLoa, useHopAmThanh } from './AmThanh';

beforeEach(() => {
  localStorage.clear();
  __datLaiNhac();
  useHopAmThanh.setState({ mo: false });
});
afterEach(() => {
  __datLaiNhac();
  vi.useRealTimers();
});

describe('Âm thanh', () => {
  it('nút loa mở hộp có tên bài, ghi nguồn SoundCloud và link bài gốc', () => {
    render(<><NutLoa className="x" /><HopAmThanh /></>);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Âm thanh' }));
    expect(screen.getByRole('dialog', { name: 'Âm thanh' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Sao Mình Chưa Nắm Tay Nhau/ })).toBeInTheDocument();
    expect(screen.getByText('Phát từ SoundCloud')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem bài gốc' })).toHaveAttribute('href', expect.stringMatching(/^https:\/\/soundcloud\.com\//));
    expect(document.querySelector('.nhac-khung')).toBeNull();
  });

  it('đang phát: nút loa báo đang bật, trong phòng học cũng có nút', () => {
    const cay = () => <MemoryRouter initialEntries={['/phong']}><LoaTrongPhong /></MemoryRouter>;
    const { rerender } = render(cay());
    expect(screen.queryByRole('button')).toBeNull();
    useNhac.setState({ phat: true });
    rerender(cay());
    expect(screen.getByRole('button', { name: 'Âm thanh, đang bật' })).toBeInTheDocument();
  });
});
