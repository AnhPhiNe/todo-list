import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CONTACT_THREADS_URL, PLAN_UNIT_NOTE, REFUND_NOTE } from '../lib/plans';
import { MOBILE_Q, useMedia } from '../lib/useMedia';
import { FREE_DAILY_TURNS } from '../store/auth';
import { DELETE_CONFIRM_WORD } from './AccountPrivacy';
import { PageHeader } from './PageHeader';

function LegalShell({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  const isMobile = useMedia(MOBILE_Q);
  const article = (
    <article
      style={{
        maxWidth: 720,
        width: '100%',
        margin: '0 auto',
        display: 'grid',
        gap: 16,
        lineHeight: 1.65,
        fontSize: 14,
        color: 'rgba(255,255,255,0.9)',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <Link to="/hom-nay" style={{ color: '#FFD2A1', fontWeight: 700, textDecoration: 'none' }}>
          ← Quay lại Nhịp
        </Link>
        <span style={{ fontSize: 12.5, opacity: 0.72 }}>{updated}</span>
      </div>
      {children}
    </article>
  );

  if (isMobile) {
    return (
      <>
        <header className="m-topbar">
          <h1 className="m-topbar-title">{title}</h1>
        </header>
        <div className="m-scroll-area m-no-sb">{article}</div>
      </>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <PageHeader title={title} />
      <div className="body" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', padding: '0 26px 32px' }}>
        {article}
      </div>
    </div>
  );
}

function LegalSection({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <section
      style={{
        display: 'grid',
        gap: 8,
        paddingTop: 14,
        borderTop: '1px solid rgba(255,255,255,0.12)',
      }}
    >
      <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, fontFamily: 'var(--fd, inherit)', color: '#fff' }}>{heading}</h2>
      {children}
    </section>
  );
}

/** Trang Chính sách riêng tư công khai (/chinh-sach-rieng-tu). */
export function PrivacyPolicyPage() {
  return (
    <LegalShell title="Chính sách riêng tư" updated="Cập nhật: 12/2026">
      <p style={{ margin: 0 }}>
        Nhịp tôn trọng sự riêng tư của bạn. Trang này giải thích rõ dữ liệu nào được lưu trên máy bạn, dữ liệu nào được đồng bộ lên đám mây, và cách Trợ lý AI xử lý thông tin.
      </p>

      <LegalSection heading="1. Chế độ Khách (chỉ lưu trên thiết bị)">
        <p style={{ margin: 0 }}>
          Khi bạn chưa đăng nhập, toàn bộ việc cần làm, lịch, thói quen, mục tiêu, phiên tập trung và Nhật ký chỉ được lưu cục bộ trong trình duyệt này (<code>localStorage</code>). Dữ liệu chế độ Khách không tự động gửi lên máy chủ của Nhịp.
        </p>
      </LegalSection>

      <LegalSection heading="2. Đăng nhập Google & đồng bộ đám mây Supabase">
        <p style={{ margin: 0 }}>
          Khi bạn đăng nhập bằng tài khoản Google thông qua Supabase Auth, Nhịp lưu các thông tin hồ sơ cơ bản (tên hiển thị, ảnh đại diện, email xác thực) và đồng bộ việc, lịch, thói quen, mục tiêu, phiên tập trung cùng Nhật ký lên cơ sở dữ liệu Supabase để bạn dùng xuyên suốt giữa máy tính và điện thoại.
        </p>
        <p style={{ margin: 0 }}>
          Lưu ý minh bạch: dữ liệu đồng bộ được truyền qua kết nối mã hóa HTTPS và bảo vệ theo quyền truy cập tài khoản (RLS), nhưng hiện <b>chưa được mã hóa đầu-cuối (E2EE)</b>. Bạn luôn có thể tải bản sao lưu JSON về máy trong phần Cài đặt.
        </p>
      </LegalSection>

      <LegalSection heading="Hạng tập trung">
        <p style={{ margin: 0 }}>
          Hạng và sao được tính ngay trên máy từ số phút bạn đã tập trung, chỉ mình bạn thấy, trừ khi bạn vào phòng học cùng bạn bè hoặc tham gia bảng xếp hạng. Khi đăng nhập, hạng cao nhất và công tắc ẩn hạng đồng bộ cùng phần Cài đặt của bạn. Thẻ khoe hạng được vẽ trên máy và chỉ rời khỏi máy khi bạn tự lưu hoặc chia sẻ.
        </p>
      </LegalSection>

      <LegalSection heading="Phòng học cùng bạn bè">
        <p style={{ margin: 0 }}>
          Khi bạn vào một phòng, người trong phòng thấy: tên bạn tự đặt cho phòng, hạng và sao (nếu bạn không ẩn), đang học hay đang nghỉ và còn bao lâu, số phút học hôm nay và tuần này. <b>Không ai thấy tên việc, lịch, Nhật ký, email hay ảnh đại diện của bạn.</b>
        </p>
        <p style={{ margin: 0 }}>
          Người có link mời xem được tên phòng, tên người mời và số người bên trong trước khi vào. Phòng không có nhắn tin, chỉ có ba câu cổ vũ soạn sẵn. Chủ phòng có thể mời một người ra hoặc đổi link. Rời phòng hoặc xóa tài khoản là thông tin của bạn trong phòng bị xóa ngay.
        </p>
        <p style={{ margin: 0 }}>
          Khi bạn bấm "Vào học ngay", bạn ngồi cùng những người dùng Nhịp khác. Họ chỉ thấy: một tên do app đặt và đổi mỗi lần vào, hạng và sao (nếu bạn không ẩn), đang học hay đang nghỉ và còn bao lâu. <b>Họ không thấy tên thật, số phút học của bạn hay bất cứ thứ gì khác.</b> Rời trang là chỗ của bạn bị xóa; đóng app thì chỗ tự hết sau vài phút hoặc khi hết phiên đang chạy.
        </p>
      </LegalSection>

      <LegalSection heading="Bảng xếp hạng">
        <p style={{ margin: 0 }}>
          Bạn chỉ có tên trên bảng khi tự bấm Tham gia. Lúc đó Nhịp gửi lên máy chủ thời điểm và số phút các phiên tập trung trong 4 tuần gần đây và các phiên về sau. Mọi người dùng đã đăng nhập thấy: tên bạn đặt cho bảng, khung hạng (nếu bạn không ẩn), thứ hạng và điểm. <b>Không ai thấy tên việc, email hay ảnh đại diện của bạn.</b>
        </p>
        <p style={{ margin: 0 }}>
          Khi bạn báo một tên, Nhịp lưu tài khoản đã báo để tránh báo trùng và không cho người bị báo biết là ai. Rời bảng là tên và các phiên đã gửi bị xóa ngay. Xóa tài khoản thì mọi thứ trên bảng cũng bị xóa.
        </p>
      </LegalSection>

      <LegalSection heading="3. Nhật ký là không gian riêng tư tuyệt đối">
        <p style={{ margin: 0 }}>
          <b>Nhật ký không bao giờ được gửi cho Trợ lý AI.</b> Dữ liệu Nhật ký chỉ nằm trên trình duyệt của bạn (ở chế độ Khách) hoặc đồng bộ vào kho riêng của tài khoản bạn trên Supabase (khi đã đăng nhập).
        </p>
      </LegalSection>

      <LegalSection heading="4. Trợ lý AI, OpenAI & LangSmith">
        <p style={{ margin: 0 }}>
          Chỉ khi bạn chủ động hỏi Trợ lý, Nhịp mới gửi câu hỏi cùng việc, lịch, thói quen, mục tiêu, số liệu tập trung và sở thích đã nhớ tới máy chủ Trợ lý và <b>OpenAI</b> để trả lời. Nhật ký không nằm trong số đó.
        </p>
        <p style={{ margin: 0 }}>
          Mỗi lượt hỏi được ghi lại ở <b>LangSmith</b> (dịch vụ theo dõi lỗi AI) trong <b>14 ngày</b> để Nhịp kiểm tra khi Trợ lý trả lời sai. Bản ghi có nội dung lượt hỏi nhưng không kèm email hay tên của bạn. Xóa tài khoản không xóa các bản ghi này; chúng tự hết hạn sau 14 ngày.
        </p>
      </LegalSection>

      <LegalSection heading="5. Đo lường Vercel Analytics & góp ý">
        <p style={{ margin: 0 }}>
          Nhịp sử dụng Vercel Analytics để đếm lượt truy cập theo trang mà <b>không dùng cookie theo dõi</b>, không ghi lại tên công việc hay nội dung cá nhân bạn nhập. Khi bạn gửi góp ý, Nhịp chỉ lưu thông tin liên hệ (email hoặc @Threads) nếu bạn tự nguyện nhập để phản hồi.
        </p>
      </LegalSection>

      <LegalSection heading="6. Xóa tài khoản vĩnh viễn">
        <p style={{ margin: 0 }}>
          Bạn có thể xóa tài khoản bất kỳ lúc nào trong Cài đặt bằng cách gõ xác nhận chữ <b>{DELETE_CONFIRM_WORD}</b>. Toàn bộ việc, lịch, thói quen, mục tiêu, Nhật ký đã đồng bộ và hồ sơ trên Supabase sẽ bị xóa vĩnh viễn. Nhịp chỉ giữ lại một mã băm một chiều (không lưu email hay tên) để tránh cấp lại lượt dùng thử miễn phí nếu tạo lại tài khoản.
        </p>
      </LegalSection>

      <p style={{ margin: '8px 0 0', fontSize: 13, opacity: 0.8 }}>
        Xem thêm:{' '}
        <Link to="/dieu-khoan" style={{ color: '#FFD2A1' }}>
          Điều khoản sử dụng
        </Link>
      </p>
    </LegalShell>
  );
}

/** Trang Điều khoản sử dụng công khai (/dieu-khoan). */
export function TermsPage() {
  return (
    <LegalShell title="Điều khoản sử dụng" updated="Cập nhật: 12/2026">
      <p style={{ margin: 0 }}>
        Khi sử dụng Nhịp, bạn đồng ý với các nguyên tắc đơn giản và minh bạch dưới đây.
      </p>

      <LegalSection heading="1. Phạm vi dịch vụ">
        <p style={{ margin: 0 }}>
          Nhịp là ứng dụng lập kế hoạch hằng ngày gồm quản lý việc, lịch, thói quen, mục tiêu, đồng hồ tập trung, Nhật ký và Trợ lý AI hỗ trợ sắp xếp lịch. Các tính năng cốt lõi trên máy hoạt động miễn phí, không bắt buộc đăng nhập.
        </p>
      </LegalSection>

      <LegalSection heading="2. Tài khoản & dữ liệu của bạn">
        <p style={{ margin: 0 }}>
          Bạn giữ toàn quyền sở hữu dữ liệu bạn tạo ra trong Nhịp. Bạn có thể xuất bản sao lưu JSON bất kỳ lúc nào. Vui lòng không sử dụng công cụ tự động gây quá tải hoặc lạm dụng máy chủ Trợ lý và hệ thống góp ý.
        </p>
      </LegalSection>

      <LegalSection heading="3. Trợ lý AI & lượt dùng">
        <p style={{ margin: 0 }}>
          Mỗi tài khoản có <b>{FREE_DAILY_TURNS} lượt Trợ lý miễn phí mỗi ngày</b>, làm mới lúc 0 giờ (giờ Việt Nam); lượt chưa dùng
          không cộng dồn. {PLAN_UNIT_NOTE}
        </p>
        <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 4 }}>
          <li>Lượt thêm nhận bằng mã (khi bạn nhắn xin) chỉ dùng sau khi hết lượt trong ngày và không hết hạn.</li>
          <li>Để giữ chi phí AI trong tầm, Nhịp có thể đổi số lượt miễn phí hoặc tạm dừng Trợ lý khi chạm trần chi phí.</li>
          <li>Mỗi thiết bị và mỗi mạng có giới hạn số tài khoản và số lượt để chống lạm dụng.</li>
        </ul>
      </LegalSection>

      {REFUND_NOTE.length > 0 && (
        <LegalSection heading="4. Chính sách hoàn tiền">
          <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 4 }}>
            {REFUND_NOTE.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </LegalSection>
      )}

      <LegalSection heading="5. Xóa tài khoản & liên hệ">
        <p style={{ margin: 0 }}>
          Bạn có thể ngừng sử dụng hoặc xóa vĩnh viễn tài khoản trong Cài đặt bằng xác nhận <b>{DELETE_CONFIRM_WORD}</b>. Nếu có thắc mắc về gói lượt, hoàn tiền hoặc quyền riêng tư, hãy liên hệ{' '}
          {CONTACT_THREADS_URL ? (
            <a href={CONTACT_THREADS_URL} target="_blank" rel="noopener noreferrer" style={{ color: '#FFD2A1' }}>
              Threads của Nhịp
            </a>
          ) : (
            'qua mục Góp ý trong ứng dụng'
          )}
          .
        </p>
      </LegalSection>

      <p style={{ margin: '8px 0 0', fontSize: 13, opacity: 0.8 }}>
        Xem thêm:{' '}
        <Link to="/chinh-sach-rieng-tu" style={{ color: '#FFD2A1' }}>
          Chính sách riêng tư
        </Link>
      </p>
    </LegalShell>
  );
}
