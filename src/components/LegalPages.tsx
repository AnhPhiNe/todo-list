import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CONTACT_THREADS_URL, PLAN_UNIT_NOTE, REFUND_NOTE } from '../lib/plans';
import { MOBILE_Q, useMedia } from '../lib/useMedia';
import { FREE_DAILY_TURNS } from '../store/auth';
import { DELETE_CONFIRM_WORD } from './AccountPrivacy';
import { Icon } from './Icon';
import { PageHeader } from './PageHeader';
import './legal.css';

function LegalShell({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  const isMobile = useMedia(MOBILE_Q);
  const article = (
    <article className="lg">
      <p className="lg-dau">
        <Link to="/hom-nay">← Quay lại Nhịp</Link>
        <span>{updated}</span>
      </p>
      {children}
    </article>
  );

  if (isMobile) {
    return (
      <>
        <header className="m-topbar">
          <h1 className="m-topbar-title lg-ten">{title}</h1>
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

/** Một câu hỏi: đọc tên và câu trả lời ngắn là đủ hiểu, bấm vào để xem kỹ. */
function Muc({ hoi, dap, children }: { hoi: string; dap: ReactNode; children: ReactNode }) {
  return (
    <details className="lg-muc">
      <summary>
        <span>
          <h2>{hoi}</h2>
          <span className="dap">{dap}</span>
        </span>
        <Icon name="chevD" size={18} />
      </summary>
      <div className="lg-ky">{children}</div>
    </details>
  );
}

/** Trang Chính sách riêng tư công khai (/chinh-sach-rieng-tu). Đổi câu chữ ở đây phải giữ đúng việc app thật sự làm. */
export function PrivacyPolicyPage() {
  return (
    <LegalShell title="Chính sách riêng tư" updated="Cập nhật: 12/2026">
      <section className="lg-tom" aria-labelledby="lg-tom">
        <h2 id="lg-tom">Nói ngắn gọn</h2>
        <ul>
          <li>Chưa đăng nhập thì dữ liệu chỉ nằm trên máy bạn.</li>
          <li>Nhật ký không bao giờ được gửi cho Trợ lý AI.</li>
          <li>Bạn hỏi Trợ lý thì Nhịp mới gửi lịch của bạn cho AI.</li>
          <li>Bạn xóa tài khoản lúc nào cũng được.</li>
        </ul>
      </section>
      <p className="lg-nhac">Bấm vào từng câu để xem kỹ.</p>

      <div className="lg-ds">
        <Muc hoi="Dữ liệu của tôi nằm ở đâu?" dap="Trên máy bạn. Đăng nhập thì có thêm một bản trên mạng để dùng nhiều máy.">
          <p>
            <b>Chưa đăng nhập:</b> việc, lịch, thói quen, mục tiêu, giờ tập trung và Nhật ký chỉ lưu trong trình duyệt hoặc app trên máy này (<code>localStorage</code>). Nhịp không tự gửi chúng đi đâu.
          </p>
          <p>
            <b>Đã đăng nhập bằng Google:</b> Nhịp lưu tên, ảnh đại diện, email và một bản của các dữ liệu trên ở Supabase, dịch vụ lưu trữ mà Nhịp dùng.
          </p>
          <p>
            Dữ liệu được mã hóa trên đường truyền và mỗi tài khoản chỉ mở được dữ liệu của mình. Nhưng dữ liệu <b>chưa được mã hóa đầu cuối</b>, nghĩa là về mặt kỹ thuật người vận hành máy chủ vẫn có thể đọc được. Bạn tải bản sao lưu về máy được trong phần Cài đặt.
          </p>
        </Muc>

        <Muc hoi="Ai đọc được Nhật ký?" dap="Chỉ tài khoản của bạn mở được. Trợ lý AI không nhận Nhật ký.">
          <p>
            <b>Nhật ký không bao giờ được gửi cho Trợ lý AI.</b> Nhật ký chỉ nằm trên máy bạn, và trong kho riêng của tài khoản bạn nếu bạn đã đăng nhập. Phần lưu trên mạng cũng chưa mã hóa đầu cuối, như nói ở câu trên.
          </p>
        </Muc>

        <Muc hoi="Trợ lý AI nhận được gì?" dap="Câu bạn hỏi và lịch của bạn, chỉ khi bạn hỏi. Bản ghi giữ 14 ngày.">
          <p>
            Khi bạn hỏi, Nhịp gửi câu hỏi cùng việc, lịch, thói quen, mục tiêu, số liệu tập trung và sở thích đã nhớ tới máy chủ Trợ lý và <b>OpenAI</b> để trả lời. Không có Nhật ký.
          </p>
          <p>
            Mỗi lượt hỏi được ghi lại ở <b>LangSmith</b> (dịch vụ theo dõi lỗi AI) trong <b>14 ngày</b> để Nhịp tìm lỗi khi Trợ lý trả lời sai. Bản ghi có nội dung lượt hỏi nhưng không kèm email hay tên tài khoản của bạn. Xóa tài khoản không xóa các bản ghi này, chúng tự hết hạn sau 14 ngày.
          </p>
        </Muc>

        <Muc hoi="Học cùng bạn thì người khác thấy gì?" dap="Bạn bè thấy tên bạn đặt, ảnh Google, hạng và giờ học. Người lạ chỉ thấy biệt danh.">
          <p>
            <b>Trong phòng bạn bè:</b> mọi người thấy tên bạn tự đặt cho phòng, ảnh đại diện Google của bạn, hạng và sao (nếu bạn không ẩn), đang học hay đang nghỉ, còn bao lâu, số phút học hôm nay và tuần này, nhân vật và đồ bạn chọn. Khi bạn rủ cả phòng hoặc hẹn giờ học, mọi người thấy ai rủ, ai vào cùng và giờ hẹn. Không ai thấy tên việc, lịch, Nhật ký hay email của bạn.
          </p>
          <p>
            Người có mã phòng hoặc link mời xem được tên phòng, tên người mời và số người bên trong trước khi vào. Phòng không có nhắn tin, chỉ có ba câu cổ vũ soạn sẵn. Chủ phòng có thể mời một người ra hoặc đổi mã và link. Rời phòng hoặc xóa tài khoản là thông tin của bạn trong phòng bị xóa ngay. Riêng nhân vật và đồ được giữ theo tài khoản để lần sau khỏi chọn lại, xóa tài khoản thì mất.
          </p>
          <p>
            <b>Trong Phòng chung và các phòng ai cũng vào được:</b> bạn ngồi cùng người dùng Nhịp khác. Họ không thấy ảnh Google hay tên thật của bạn, chỉ thấy một biệt danh do app đặt và đổi mỗi lần vào, nhân vật bạn chọn, hạng và sao (nếu bạn không ẩn), đang học hay đang nghỉ và còn bao lâu. Rời trang là chỗ của bạn bị xóa. Đóng app thì chỗ tự hết sau vài phút hoặc khi hết phiên đang chạy.
          </p>
        </Muc>

        <Muc hoi="Hạng và bảng xếp hạng dùng gì của tôi?" dap="Số phút tập trung. Bạn tự bấm Tham gia thì mới có tên trên bảng.">
          <p>
            <b>Hạng và sao</b> được tính ngay trên máy từ số phút bạn đã tập trung. Chỉ mình bạn thấy, trừ khi bạn vào phòng học hoặc tham gia bảng xếp hạng. Khi đăng nhập, hạng cao nhất và lựa chọn ẩn hạng được lưu cùng phần Cài đặt. Thẻ khoe hạng chỉ rời khỏi máy khi bạn tự lưu hoặc chia sẻ.
          </p>
          <p>
            <b>Khi tham gia bảng</b>, Nhịp gửi thời điểm và số phút các phiên tập trung trong 3 ngày gần đây và các phiên về sau. Người dùng đã đăng nhập thấy tên bạn đặt cho bảng, ảnh đại diện Google của bạn, khung hạng (nếu bạn không ẩn), thứ hạng và điểm. Không ai thấy tên việc hay email của bạn. Không muốn hiện ảnh thì tắt trong Cài đặt.
          </p>
          <p>
            Khi bạn báo một tên, Nhịp lưu tài khoản đã báo để tránh báo trùng và không cho người bị báo biết là ai. Rời bảng hoặc xóa tài khoản là tên và các phiên đã gửi bị xóa ngay.
          </p>
        </Muc>

        <Muc hoi="Nghe nhạc thì có gửi gì đi không?" dap="Nhạc phát từ SoundCloud. Nhạc tự phát ở Hôm nay; bấm dừng ở nút loa thì những lần sau không tự phát nữa.">
          <p>
            Khi có nhạc, kể cả lúc tự phát, trình phát của <b>SoundCloud</b> được mở trong Nhịp. Khi đó SoundCloud nhận địa chỉ mạng, loại trình duyệt và có thể lưu cookie của họ theo chính sách riêng của họ. Nhịp không gửi cho SoundCloud tên, email, việc hay Nhật ký của bạn. Bài đang nghe và chỗ nghe dở chỉ lưu trên máy này.
          </p>
        </Muc>

        <Muc hoi="Nhịp có theo dõi tôi không?" dap="Chỉ ghi cách bạn dùng app để cải thiện, không dùng cookie theo dõi.">
          <p>
            Nhịp ghi lại hoạt động sử dụng, như ngày dùng và tính năng đã mở, để cải thiện app (có dùng Vercel Analytics). Tên việc và nội dung bạn nhập không nằm trong đó. Khi bạn gửi góp ý, Nhịp chỉ lưu email hoặc @Threads nếu bạn tự điền để được trả lời.
          </p>
        </Muc>

        <Muc hoi="Muốn xóa hết thì làm sao?" dap="Vào Cài đặt, chọn xóa tài khoản. Xóa rồi không lấy lại được.">
          <p>
            Bạn gõ chữ <b>{DELETE_CONFIRM_WORD}</b> để xác nhận. Toàn bộ việc, lịch, thói quen, mục tiêu, Nhật ký đã đồng bộ và hồ sơ trên Supabase bị xóa vĩnh viễn.
          </p>
          <p>
            Nhịp chỉ giữ lại một mã không dịch ngược được, không có email hay tên, để không cấp lại lượt miễn phí khi tạo lại tài khoản. Bản ghi lượt hỏi Trợ lý tự hết hạn sau 14 ngày.
          </p>
        </Muc>
      </div>

      <p className="lg-them">
        Xem thêm: <Link to="/dieu-khoan">Điều khoản sử dụng</Link>
      </p>
    </LegalShell>
  );
}

/** Trang Điều khoản sử dụng công khai (/dieu-khoan). */
export function TermsPage() {
  return (
    <LegalShell title="Điều khoản sử dụng" updated="Cập nhật: 12/2026">
      <section className="lg-tom" aria-labelledby="lg-tom">
        <h2 id="lg-tom">Nói ngắn gọn</h2>
        <ul>
          <li>Nhịp miễn phí, không bắt buộc đăng nhập.</li>
          <li>Dữ liệu bạn tạo là của bạn.</li>
          <li>
            Mỗi tài khoản có <b>{FREE_DAILY_TURNS} lượt Trợ lý miễn phí mỗi ngày</b>.
          </li>
        </ul>
        <p>Dùng Nhịp nghĩa là bạn đồng ý với các điều dưới đây.</p>
      </section>

      <div className="lg-ds">
        <Muc hoi="Nhịp làm gì?" dap="Giúp bạn sắp xếp việc, lịch và thói quen mỗi ngày.">
          <p>
            Nhịp gồm việc, lịch, thói quen, mục tiêu, đồng hồ tập trung, Nhật ký và Trợ lý AI hỗ trợ xếp lịch. Các tính năng cốt lõi trên máy miễn phí và không cần đăng nhập.
          </p>
        </Muc>

        <Muc hoi="Dữ liệu là của ai?" dap="Của bạn. Bạn tải bản sao lưu về lúc nào cũng được.">
          <p>
            Bạn giữ toàn quyền với dữ liệu bạn tạo ra trong Nhịp. Vui lòng không dùng công cụ tự động gây quá tải hoặc lạm dụng máy chủ Trợ lý và hệ thống góp ý.
          </p>
        </Muc>

        <Muc hoi="Lượt Trợ lý tính thế nào?" dap="Có lượt mới lúc 0 giờ mỗi ngày, lượt chưa dùng không cộng dồn.">
          <p>{PLAN_UNIT_NOTE} Giờ tính theo giờ Việt Nam.</p>
          <ul>
            <li>Lượt thêm nhận bằng mã (khi bạn nhắn xin) chỉ dùng sau khi hết lượt trong ngày và không hết hạn.</li>
            <li>Để giữ chi phí AI trong tầm, Nhịp có thể đổi số lượt miễn phí hoặc tạm dừng Trợ lý khi chạm trần chi phí.</li>
            <li>Mỗi thiết bị và mỗi mạng có giới hạn số tài khoản và số lượt để chống lạm dụng.</li>
          </ul>
        </Muc>

        {REFUND_NOTE.length > 0 && (
          <Muc hoi="Hoàn tiền ra sao?" dap="Dành cho lượt đã nạp trước đây, chưa dùng thì được hoàn.">
            <ul>
              {REFUND_NOTE.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </Muc>
        )}

        <Muc hoi="Muốn ngừng dùng hoặc cần hỏi?" dap="Xóa tài khoản trong Cài đặt, hoặc nhắn cho Nhịp.">
          <p>
            Bạn xóa vĩnh viễn tài khoản trong Cài đặt bằng cách gõ chữ <b>{DELETE_CONFIRM_WORD}</b>. Nếu có thắc mắc về lượt, hoàn tiền hoặc quyền riêng tư, hãy liên hệ{' '}
            {CONTACT_THREADS_URL ? (
              <a href={CONTACT_THREADS_URL} target="_blank" rel="noopener noreferrer">
                Threads của Nhịp
              </a>
            ) : (
              'qua mục Góp ý trong ứng dụng'
            )}
            .
          </p>
        </Muc>
      </div>

      <p className="lg-them">
        Xem thêm: <Link to="/chinh-sach-rieng-tu">Chính sách riêng tư</Link>
      </p>
    </LegalShell>
  );
}
