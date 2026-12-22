import { act, fireEvent, render, screen } from '@testing-library/react';
import { useAssistant } from '../store/assistant';
import { useStore } from '../store/store';
import { MemoryBlocks } from './MemoryBlocks';
import { MemoryDialog } from './MemoryDialog';

beforeEach(() => {
  useStore.getState().resetDemo();
  useAssistant.setState({ memoryOpen: false });
  useStore.setState((s) => ({
    data: { ...s.data, memories: [{ id: 'm1', text: 'Đi dạy mỗi ngày 10:00–17:00', kind: 'rule', rule: { type: 'busy', start: 600, end: 1020 }, createdAt: '2026-11-22' }] },
    history: [],
  }));
});

describe('Điều Nhịp đã nhớ', () => {
  it('liệt kê điều đã nhớ, xóa được và hoàn tác được', () => {
    useAssistant.setState({ memoryOpen: true });
    render(<MemoryDialog />);
    expect(screen.getByRole('dialog', { name: 'Điều Nhịp đã nhớ' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Xóa “Đi dạy mỗi ngày 10:00–17:00”' }));
    expect(screen.getByText('Chưa nhớ gì.')).toBeInTheDocument();
    act(() => useStore.getState().undo());
    expect(screen.getByText('Đi dạy mỗi ngày 10:00–17:00')).toBeInTheDocument();
  });

  it('chọn buổi ưu tiên lưu thành trường có cấu trúc, chạm lại thì bỏ', () => {
    useAssistant.setState({ memoryOpen: true });
    render(<MemoryDialog />);
    const evening = screen.getByRole('button', { name: 'Tối' });
    fireEvent.click(evening);
    expect(evening).toHaveAttribute('aria-pressed', 'true');
    expect(useStore.getState().data.memories.at(-1)).toMatchObject({ source: 'schedule_feedback', period: 'toi' });
    fireEvent.click(evening);
    expect(useStore.getState().data.memories).toHaveLength(1);
  });

  it('bấm nhãn khối bận trên Lịch mở danh sách', () => {
    render(<MemoryBlocks date="2026-11-23" hh={64} />);
    const note = screen.getByRole('note');
    expect(note.getAttribute('aria-label')).toContain('Giờ bận cố định Nhịp nhớ');
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Đi dạy/ }));
    });
    expect(useAssistant.getState().memoryOpen).toBe(true);
  });
});
