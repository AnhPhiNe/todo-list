import { fireEvent, render, screen } from '@testing-library/react';
import { EmptyState, type EmptyArt } from './EmptyState';

describe('EmptyState', () => {
  it('có tiêu đề, mô tả và hành động; hình bị ẩn khỏi trình đọc màn hình', () => {
    const run = vi.fn();
    const { container } = render(
      <EmptyState art="goal" title="Chưa có mục tiêu nào" description="Đặt đích đầu tiên." action={<button onClick={run}>Tạo mục tiêu</button>} />,
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Chưa có mục tiêu nào' })).toBeInTheDocument();
    expect(screen.getByText('Đặt đích đầu tiên.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tạo mục tiêu' }));
    expect(run).toHaveBeenCalled();
    expect(container.querySelector('svg.es-art')).toHaveAttribute('aria-hidden', 'true');
  });

  it('chọn được cấp tiêu đề; mô tả và hành động là tùy chọn', () => {
    const { container } = render(<EmptyState art="inbox" as="h2" title="Hộp việc trống trơn" />);
    expect(screen.getByRole('heading', { level: 2 })).toBeInTheDocument();
    expect(container.querySelector('.es-desc')).toBeNull();
    expect(container.querySelector('.es-act')).toBeNull();
  });

  it.each<EmptyArt>(['goal', 'inbox', 'habit', 'journal'])('vẽ hình %s bằng SVG inline, không dùng emoji', (art) => {
    const { container } = render(<EmptyState art={art} title="x" />);
    expect(container.querySelectorAll('svg.es-art path').length).toBeGreaterThan(2);
    expect(container.textContent).toBe('x');
  });
});
