import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';

const EXAMPLES = ['Xếp giúp mình việc hôm nay vào các khoảng trống', 'Tuần này mình đã tập trung được bao nhiêu?', 'Mai có gì cần chuẩn bị không?'];

/** Trợ lý Nhịp: chưa có phiên bản thật, nên trang này nói rõ điều đó và chỉ lối dùng được ngay bây giờ. */
export function AssistantPage() {
  return (
    <>
      <PageHeader title="Trợ lý Nhịp" sub="sắp ra mắt" />
      <div style={{ flex: 1, minHeight: 0, display: 'grid', placeItems: 'center', padding: '8px 26px 40px' }}>
        <div style={{ maxWidth: 460, textAlign: 'center' }}>
          <div
            style={{
              width: 64,
              height: 64,
              margin: '0 auto 18px',
              borderRadius: 20,
              display: 'grid',
              placeItems: 'center',
              background: 'linear-gradient(135deg,rgba(154,135,255,.32),rgba(255,210,122,.22))',
              border: '1px solid rgba(196,184,255,.35)',
              color: '#FFD27A',
            }}
          >
            <Icon name="spark" size={28} />
          </div>
          <h2 style={{ font: '800 24px var(--fd)', letterSpacing: '-.02em', marginBottom: 8 }}>Trợ lý Nhịp đang được chuẩn bị</h2>
          <p style={{ color: 'var(--tx2)', fontSize: 15, lineHeight: 1.6, marginBottom: 18 }}>
            Sắp tới bạn sẽ nhờ Nhịp xếp lịch, nhìn lại tuần và nhắc việc bằng lời thường. Trong lúc chờ, hộp Hỏi Nhịp đã thêm việc nhanh và đi tới mọi trang.
          </p>
          <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 22px', display: 'grid', gap: 8 }}>
            {EXAMPLES.map((e) => (
              <li key={e} style={{ padding: '10px 14px', borderRadius: 14, background: 'rgba(255,255,255,.06)', border: '1px solid var(--line)', color: 'var(--tx2)', fontSize: 14 }}>
                “{e}”
              </li>
            ))}
          </ul>
          <button className="b w" type="button" onClick={() => window.dispatchEvent(new Event('nhip:ask'))}>
            <Icon name="spark" size={15} />
            Mở Hỏi Nhịp <kbd style={{ background: 'rgba(0,0,0,.12)', color: '#13221A' }}>Ctrl K</kbd>
          </button>
        </div>
      </div>
    </>
  );
}
