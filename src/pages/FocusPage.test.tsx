import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FocusPage } from './FocusPage';
import { MobileFocus } from '../mobile/MobileFocus';
import { today } from '../lib/time';
import { seedData } from '../store/seed';
import { useStore } from '../store/store';

beforeEach(() => {
  localStorage.clear();
  const d = seedData(today());
  useStore.setState({ data: { ...d, tasks: [], focus: [] } });
});

describe('Trang Tập trung — Desktop', () => {
  it('trạng thái chờ không lặp nút Bắt đầu ở cột phải và thu gọn khối Tiếp theo khi hết lịch', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/tap-trung']}>
        <FocusPage />
      </MemoryRouter>,
    );
    expect(screen.getAllByRole('button', { name: /Bắt đầu phiên/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Bắt đầu phiên đầu tiên' })).not.toBeInTheDocument();
    expect(screen.getByText('Không còn việc nào trên lịch')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Mở Lịch/ })).toHaveAttribute('href', '/lich');
    expect(container.querySelectorAll('.side .pip').length).toBeGreaterThanOrEqual(4);
  });

  it('phím Space bắt đầu và tạm dừng phiên, nhưng không kích hoạt khi đang gõ ô ghi nhanh', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/tap-trung']}>
        <FocusPage />
      </MemoryRouter>,
    );
    const input = screen.getByLabelText('Ghi nhanh một việc vào Hộp việc');
    fireEvent.keyDown(input, { code: 'Space' });
    expect(screen.getByRole('button', { name: /Bắt đầu phiên/ })).toBeInTheDocument();

    fireEvent.keyDown(document.body, { code: 'Space' });
    expect(screen.getByRole('button', { name: 'Tạm dừng' })).toBeInTheDocument();
    expect(container.querySelector('.pg-focus.act.run')).not.toBeNull();
    expect(container.querySelector('.side .pip.now')).not.toBeNull();

    fireEvent.keyDown(document.body, { code: 'Space' });
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeInTheDocument();
    expect(container.querySelector('.pg-focus.pause')).not.toBeNull();
  });

  it('mở popover Âm thanh nền nổi, chọn Mưa nhẹ bật 3 vạch sóng âm và Esc đóng popover', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/tap-trung']}>
        <FocusPage />
      </MemoryRouter>,
    );
    const toggle = screen.getByRole('button', { name: /Âm thanh nền/ });
    expect(container.querySelector('.sndbox.show')).toBeNull();
    fireEvent.click(toggle);
    expect(container.querySelector('.sndbox.show')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Mưa nhẹ' }));
    expect(container.querySelector('.sndT.on .fc-eq')).not.toBeNull();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(container.querySelector('.sndbox.show')).toBeNull();
  });
});

describe('Trang Tập trung — Mobile', () => {
  it('hiển thị Aura, 5 viên nhịp kính, 3 vạch sóng âm khi bật âm nền và nút Kết thúc dịu mắt', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/tap-trung']}>
        <MobileFocus />
      </MemoryRouter>,
    );
    expect(container.querySelector('.m-fc-aura')).not.toBeNull();
    expect(container.querySelectorAll('.m-fc-pip').length).toBeGreaterThanOrEqual(4);

    fireEvent.click(screen.getByRole('button', { name: /Âm nền:/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Mưa nhẹ' }));
    expect(container.querySelector('.m-fc-snd.is-on .fc-eq')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));

    fireEvent.click(screen.getByRole('button', { name: /Bắt đầu phiên/ }));
    expect(container.querySelector('.m-fc-stage.is-run')).not.toBeNull();
    expect(container.querySelector('.m-btn--stop-calm')).not.toBeNull();
    expect(container.querySelector('.m-fc-pip.now')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Tạm dừng/ }));
    expect(container.querySelector('.m-fc-snd.is-on .fc-eq')).toBeNull();
  });
});
