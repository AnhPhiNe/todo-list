import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Field, Input } from './Field';

describe('Field', () => {
  it('nhãn gắn với ô nhập, hiện "không bắt buộc" và lỗi bên dưới', () => {
    render(
      <Field label="Xong khi…" optional error="Đặt cho mục tiêu một cái tên nhé">
        {(c) => <Input {...c} placeholder="Nộp bản hoàn chỉnh" />}
      </Field>,
    );
    const input = screen.getByLabelText(/Xong khi/);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText(/không bắt buộc/)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Đặt cho mục tiêu một cái tên nhé');
    expect(input.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id);
  });

  it('Enter thật gọi onEnter, Enter của bộ gõ tiếng Việt (isComposing, keyCode 229) thì không', async () => {
    const onEnter = vi.fn();
    render(<Field label="Tên">{(c) => <Input {...c} onEnter={onEnter} />}</Field>);
    const input = screen.getByLabelText('Tên');
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
    expect(onEnter).not.toHaveBeenCalled();
    await userEvent.setup().type(input, 'xin{Enter}');
    expect(onEnter).toHaveBeenCalledTimes(1);
  });
});
