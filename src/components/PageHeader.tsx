import type { ReactNode } from 'react';

/** Đầu trang chuẩn: tiêu đề lớn, ghi chú nhỏ, vùng nút bên phải. */
export function PageHeader({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <header className="ph">
      <h1>
        {title}
        {sub && <span className="rg">{sub}</span>}
      </h1>
      {children && <div className="acts">{children}</div>}
    </header>
  );
}
