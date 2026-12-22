import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HabitFormModal } from '../pages/habits/HabitForm';
import { clearTaskFormDraft, TaskForm } from '../components/task-form/TaskForm';
import { BangNho } from '../ui/BangNho';
import { useStore } from '../store/store';
import { xoaMoiNhap } from './giuNhap';

afterEach(() => {
  cleanup();
  xoaMoiNhap();
  clearTaskFormDraft();
});

const habit = () => <HabitFormModal habit={null} labels={useStore.getState().data.labels} defaultLabelId="canhan" onSubmit={() => ({ ok: true, id: 'x' })} onClose={() => {}} />;
const oTen = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Tên thói quen' });

describe('giữ phần đang viết', () => {
  it('form Thói quen: Esc giữ chữ và báo, ✕ thì bỏ', () => {
    render(habit());
    fireEvent.change(oTen(), { target: { value: 'Tập đàn' } });
    fireEvent.keyDown(oTen(), { key: 'Escape' });
    expect(useStore.getState().toast?.message).toMatch(/Đã giữ/);
    cleanup();
    render(habit());
    expect(oTen()).toHaveValue('Tập đàn');
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    cleanup();
    render(habit());
    expect(oTen()).toHaveValue('');
  });

  it('form sửa việc: Esc giữ phần đang sửa, mở lại rồi ✕ thì về bản đã lưu', () => {
    const t = useStore.getState().data.tasks[0]!;
    const form = () => render(<TaskForm taskId={t.id} onClose={() => {}} />);
    form();
    fireEvent.change(screen.getByDisplayValue(t.title), { target: { value: 'Tên mới' } });
    fireEvent.keyDown(screen.getByDisplayValue('Tên mới'), { key: 'Escape' });
    cleanup();
    form();
    expect(screen.getByDisplayValue('Tên mới')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    cleanup();
    form();
    expect(screen.getByDisplayValue(t.title)).toBeInTheDocument();
  });
});

describe('BangNho', () => {
  it('đóng khi bấm ra ngoài và khi nhấn Esc, bấm trong bảng thì không', () => {
    const mo = vi.fn();
    render(
      <BangNho open onOpen={mo} title="Bảng" nut={<button type="button">Nút</button>}>
        <button type="button">Trong</button>
      </BangNho>,
    );
    fireEvent.pointerDown(screen.getByText('Trong'));
    expect(mo).not.toHaveBeenCalled();
    fireEvent.pointerDown(document.body);
    expect(mo).toHaveBeenLastCalledWith(false);
    mo.mockClear();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(mo).toHaveBeenCalledWith(false);
    expect(screen.getByText('Nút')).toHaveFocus();
  });
});
