import { PageHeader } from '../components/PageHeader';

/** Trang giữ chỗ cho tới khi được chuyển từ mockup sang app thật. */
export function Placeholder({ title, mockup }: { title: string; mockup: string }) {
  return (
    <>
      <PageHeader title={title} />
      <div style={{ padding: '8px 26px', color: 'var(--tx2)', fontSize: 15, lineHeight: 1.6 }}>
        Trang này sẽ được chuyển từ <code>mockups/{mockup}</code>. Khung, thanh bên, Hỏi Nhịp (Ctrl K) và kho dữ liệu đã sẵn sàng.
      </div>
    </>
  );
}
