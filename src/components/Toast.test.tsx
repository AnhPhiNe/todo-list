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
  it('mở bảng thì thông báo cũ biến mất, thông báo mới trong lúc bảng mở bị ẩn, đóng bảng rồi hiện', () => {
    render(<Host />);
    act(() => useStore.getState().say('Đã thêm “Học”'));
    expect(screen.getByText('Đã thêm “Học”')).toBeInTheDocument();
    act(() => screen.getByText('mở').click());
    expect(useStore.getState().toast).toBeNull();
    act(() => useStore.getState().say('Đổi nhãn'));
    expect(screen.queryByText('Đổi nhãn')).toBeNull();
    act(() => screen.getByRole('dialog'));
    act(() => screen.getByText('đóng và báo').click());
    expect(screen.getByText('Đã xếp xong')).toBeInTheDocument();
  });
});
