import type { ReactNode } from 'react';

/** Hàng thu gọn: tiêu đề bên trái, tóm tắt giá trị hiện tại bên phải, mũi tên xoay khi mở và tự cuộn vào vùng nhìn thấy. */
export function Disclosure({ title, summary, children }: { title: string; summary?: string; children: ReactNode }) {
  return (
    <details
      className="te-disclosure"
      onToggle={(e) => {
        const el = e.currentTarget;
        if (el.open) {
          requestAnimationFrame(() => el.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }));
        }
      }}
    >
      <summary>
        <span className="te-disc-title">{title}</span>
        {summary && <span className="te-disc-sum">{summary}</span>}
        <svg className="te-disc-chev" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className="te-disclosure-body">{children}</div>
    </details>
  );
}
