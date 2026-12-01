import { render } from '@testing-library/react';
import { NightDecor } from './NightDecor';

describe('NightDecor', () => {
  it('ban ngày không vẽ gì', () => {
    const { container } = render(<NightDecor night={0} />);
    expect(container.firstChild).toBeNull();
  });

  it('sao chỉ ở nửa phải để không nằm sau chữ tiêu đề; trăng riêng một phần tử', () => {
    const { container } = render(<NightDecor night={1} />);
    const stars = [...container.querySelectorAll<HTMLElement>('.nd-star')];
    expect(stars.length).toBeGreaterThan(5);
    expect(stars.length).toBeLessThanOrEqual(12);
    expect(stars.every((s) => parseFloat(s.style.left) >= 46)).toBe(true);
    expect(stars.every((s) => Number(s.style.opacity) <= 0.5)).toBe(true);
    expect(container.querySelectorAll('.nd-moon')).toHaveLength(1);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('điện thoại chỉ giữ sao ở dải mỏng sát mép trên', () => {
    const { container } = render(<NightDecor night={1} variant="mobile" />);
    const stars = [...container.querySelectorAll<HTMLElement>('.nd-star')];
    expect(stars.length).toBeGreaterThan(0);
    expect(stars.every((s) => parseFloat(s.style.top) <= 11)).toBe(true);
  });
});
