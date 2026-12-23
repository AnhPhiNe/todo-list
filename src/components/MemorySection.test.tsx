import { act, fireEvent, render, screen } from '@testing-library/react';
import { useStore } from '../store/store';
import { MemorySection } from './MemorySection';

const TODAY = '2026-11-22';

beforeEach(() => {
  useStore.getState().resetDemo();
  useStore.setState((s) => ({
    data: {
      ...s.data,
      memories: [
        { id: 'm1', text: 'Không xếp việc sau 21:00', kind: 'rule', rule: { type: 'no_after', end: 1260 }, createdAt: TODAY },
        { id: 'm2', text: 'Học tốt nhất buổi sáng', kind: 'pref', createdAt: TODAY },
      ],
    },
    history: [],
  }));
});

describe('Nhịp nhớ gì về bạn', () => {
  it('liệt kê, quên từng điều và hoàn tác được', () => {
    render(<MemorySection />);
    expect(screen.getByRole('region', { name: 'Luôn làm theo' })).toHaveTextContent('Không xếp việc sau 21:00');
    expect(screen.getByRole('region', { name: 'Sở thích của bạn' })).toHaveTextContent('Học tốt nhất buổi sáng');
    fireEvent.click(screen.getByRole('button', { name: 'Quên “Không xếp việc sau 21:00”' }));
    expect(useStore.getState().data.memories.map((m) => m.id)).toEqual(['m2']);
    act(() => {
      useStore.getState().undo();
    });
    expect(useStore.getState().data.memories).toHaveLength(2);
  });

  it('quên hết cần bấm hai lần', () => {
    render(<MemorySection />);
    fireEvent.click(screen.getByRole('button', { name: 'Quên hết' }));
    expect(useStore.getState().data.memories).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Bấm lần nữa để quên hết' }));
    expect(useStore.getState().data.memories).toHaveLength(0);
  });

  it('bản lưu cũ chưa có trí nhớ vẫn đọc được', async () => {
    const { appDataSchema } = await import('../store/types');
    const { memories: _drop, ...old } = useStore.getState().data;
    void _drop;
    expect(appDataSchema.parse(old).memories).toEqual([]);
  });

  it('đặt lại dữ liệu mẫu vẫn giữ điều đã nhớ', () => {
    useStore.getState().resetDemoUndoable();
    expect(useStore.getState().data.memories).toHaveLength(2);
  });
});
