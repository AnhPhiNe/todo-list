import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LABEL_CHOICES } from '../store/labelColors';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import { NewLabelSheet } from './NewLabelSheet';

beforeEach(() => {
  localStorage.clear();
  useStore.setState({ data: emptyData(), history: [] } as never);
});

const open = (props: Partial<Parameters<typeof NewLabelSheet>[0]> = {}) => {
  const onClose = vi.fn();
  const onCreated = vi.fn();
  render(<NewLabelSheet onClose={onClose} onCreated={onCreated} {...props} />);
  return { onClose, onCreated, dlg: screen.getByRole('dialog', { name: 'Nhãn mới' }) };
};

describe('bảng Nhãn mới', () => {
  it('chỉ có ô tên và tám chấm màu không chữ; ô tên được focus; nút Tạo nhãn khóa khi trống', () => {
    const { dlg } = open();
    expect(within(dlg).getByLabelText('Tên nhãn')).toHaveFocus();
    expect(within(dlg).getAllByRole('radio')).toHaveLength(8);
    expect(LABEL_CHOICES).toHaveLength(8);
    expect(within(dlg).getAllByRole('radio').filter((r) => r.getAttribute('aria-checked') === 'true')).toHaveLength(1);
    expect(within(dlg).getByRole('button', { name: 'Đặt tên trước' })).toHaveAttribute('aria-disabled', 'true');
    expect(within(dlg).getByRole('button', { name: 'Hủy' })).toBeEnabled();
    expect(within(dlg).queryByRole('alert')).toBeNull();
  });

  it('gõ tên, chọn màu, Tạo nhãn: tạo đúng tên, màu; báo id cho nơi mở rồi đóng', async () => {
    const user = userEvent.setup();
    const { dlg, onCreated, onClose } = open();
    await user.type(within(dlg).getByLabelText('Tên nhãn'), 'đọc sách');
    await user.click(within(dlg).getByRole('radio', { name: LABEL_CHOICES[4].ten }));
    await user.click(within(dlg).getByRole('button', { name: 'Tạo nhãn' }));
    const lb = useStore.getState().data.labels.find((l) => l.name === 'Đọc sách');
    expect(lb).toMatchObject({ color: LABEL_CHOICES[4].hex });
    expect(onCreated).toHaveBeenCalledWith(lb!.id);
    expect(onClose).toHaveBeenCalled();
  });

  it('Enter tạo nhãn', async () => {
    const user = userEvent.setup();
    const a = open();
    await user.type(within(a.dlg).getByLabelText('Tên nhãn'), 'Bếp{Enter}');
    expect(useStore.getState().data.labels.some((l) => l.name === 'Bếp')).toBe(true);
    expect(a.onCreated).toHaveBeenCalledTimes(1);
  });

  it('Esc đóng bảng mà không tạo nhãn', async () => {
    const user = userEvent.setup();
    const { dlg, onClose, onCreated } = open();
    await user.type(within(dlg).getByLabelText('Tên nhãn'), 'Bếp');
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
    expect(useStore.getState().data.labels.some((l) => l.name === 'Bếp')).toBe(false);
  });

  it('trùng tên (không phân biệt hoa thường, dấu) thì một dòng báo, khóa nút và Enter không tạo', async () => {
    const user = userEvent.setup();
    const { dlg, onCreated } = open();
    const count = useStore.getState().data.labels.length;
    await user.type(within(dlg).getByLabelText('Tên nhãn'), 'hoc tap{Enter}');
    expect(within(dlg).getByRole('alert')).toHaveTextContent('Đã có nhãn này.');
    expect(within(dlg).getByRole('button', { name: 'Đặt tên khác' })).toHaveAttribute('aria-disabled', 'true');
    expect(onCreated).not.toHaveBeenCalled();
    expect(useStore.getState().data.labels).toHaveLength(count);
  });

  it('mũi tên đổi màu đang chọn; tên dài bị giới hạn 28 ký tự', async () => {
    const user = userEvent.setup();
    const { dlg } = open();
    const radios = within(dlg).getAllByRole('radio');
    const first = radios.findIndex((r) => r.getAttribute('aria-checked') === 'true');
    radios[first].focus();
    await user.keyboard('{ArrowRight}');
    expect(within(dlg).getAllByRole('radio')[(first + 1) % 8]).toHaveAttribute('aria-checked', 'true');
    expect(within(dlg).getByLabelText('Tên nhãn')).toHaveAttribute('maxlength', '28');
  });
});
