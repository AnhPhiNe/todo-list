import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useStore } from '../store/store';
import { GoalsPage } from './GoalsPage';

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/muc-tieu?t=915');
  useStore.getState().resetDemo();
});

describe('GoalsPage', () => {
  it('cho phép thu gọn và mở lại chặng đang làm hiện tại', () => {
    render(
      <MemoryRouter initialEntries={['/muc-tieu']}>
        <GoalsPage />
      </MemoryRouter>,
    );

    const header = screen.getByRole('button', { name: /Luyện 8 đề Listening/i });
    expect(header).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByPlaceholderText('Thêm việc…')).toBeInTheDocument();

    fireEvent.click(header);
    expect(header).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByPlaceholderText('Thêm việc…')).not.toBeInTheDocument();
    // nhãn "Đang làm" đã bỏ (chặng đang làm tự mở sẵn); các chặng sau vẫn có tiêu đề riêng
    expect(screen.queryByText('Đang làm')).not.toBeInTheDocument();
    expect(screen.getByText('Các chặng sau')).toBeInTheDocument();

    fireEvent.click(header);
    expect(header).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByPlaceholderText('Thêm việc…')).toBeInTheDocument();
  });
});
