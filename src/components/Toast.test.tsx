import { act, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { Toast } from './Toast';
import { useDialogFocus } from './useDialogFocus';
import { useStore } from '../store/store';

function Dlg({ onClose }: { onClose: () => void }) {
  const ref = useDialogFocus(true, onClose);
  return <div ref={ref} role="dialog" tabIndex={-1}>Bảng</div>;
}
function Host() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>mở</button>
      <button onClick={() => { setOpen(false); useStore.getState().say('Đã xếp xong'); }}>đóng và báo</button>
      {open && <Dlg onClose={() => setOpen(false)} />}
      <Toast />
    </>
  );
}

describe('Toast không đè lên bảng đang mở', () => {
  beforeEach(() => useStore.setState({ toast: null }));
  it('mở bảng thì thông báo cũ biến mất; thông báo do hành động trong/sau bảng vẫn hiện', () => {
    render(<Host />);
    act(() => useStore.getState().say('Đã thêm “Học”'));
    expect(screen.getByText('Đã thêm “Học”')).toBeInTheDocument();
    act(() => screen.getByText('mở').click());
    expect(useStore.getState().toast).toBeNull();
    // thông báo do hành động trong bảng đang mở vẫn hiện (phản hồi cho việc vừa làm)
    act(() => useStore.getState().say('Đổi nhãn'));
    expect(screen.getByText('Đổi nhãn')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveClass('toast--over'); // dời lên đầu màn hình, không che bảng
    act(() => screen.getByText('đóng và báo').click());
    expect(screen.getByText('Đã xếp xong')).toBeInTheDocument();
  });
});
