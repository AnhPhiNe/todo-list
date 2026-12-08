import { useState } from 'react';
import { deleteAccount } from '../lib/agentClient';
import { finishAccountDeletion } from '../lib/cloudSync';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';

/** Chữ người dùng phải gõ để xác nhận xóa tài khoản. */
export const DELETE_CONFIRM_WORD = 'XÓA';

export const matchesDeleteWord = (value: string) => value.normalize('NFC').trim().toLocaleUpperCase('vi') === DELETE_CONFIRM_WORD;

/** Đoạn "Quyền riêng tư": dữ liệu nào được lưu ở đâu. Dùng chung cho Cài đặt desktop và mobile. */
export function PrivacyNote({ className }: { className?: string }) {
  return (
    <div className={className} aria-label="Quyền riêng tư">
      <b style={{ display: 'block', fontSize: 14 }}>Quyền riêng tư</b>
      <p style={{ margin: '4px 0 0', fontSize: 12.5, lineHeight: 1.5, opacity: 0.8 }}>
        Khi bạn đăng nhập, việc, lịch và Nhật ký được đồng bộ lên Supabase để dùng trên nhiều thiết bị. Dữ liệu này chưa được mã hóa
        đầu-cuối. Nhật ký không được gửi cho Trợ lý AI. Góp ý lưu kèm thông tin liên hệ nếu bạn nhập. Khi bạn xóa tài khoản, Nhịp chỉ
        giữ mã băm một chiều (không lưu email hay tên) để không cấp lại lượt dùng thử nếu tạo lại tài khoản. Nhịp đếm lượt xem trang bằng Vercel Analytics (không cookie, không ghi tên việc hay nội dung bạn nhập). Chưa đăng nhập thì dữ
        liệu chỉ nằm trong trình duyệt này.{' '}
        <a href="/chinh-sach-rieng-tu" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: 3 }}>
          Chính sách riêng tư
        </a>
        {' · '}
        <a href="/dieu-khoan" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: 3 }}>
          Điều khoản sử dụng
        </a>
      </p>
    </div>
  );
}

/**
 * Nút "Xóa tài khoản" kèm bước xác nhận gõ chữ XÓA. Chỉ hiện khi đã đăng nhập.
 * Xóa xong thì đăng xuất và dọn dữ liệu của tài khoản còn lại trên máy này.
 */
export function DeleteAccount({ buttonClass = 'b sm', onDone }: { buttonClass?: string; onDone?: () => void }) {
  const user = useAuth((s) => s.user);
  const say = useStore((s) => s.say);
  const [step, setStep] = useState<'idle' | 'confirm' | 'busy'>('idle');
  const [word, setWord] = useState('');
  const [error, setError] = useState('');
  if (!user) return null;

  const cancel = () => {
    setStep('idle');
    setWord('');
    setError('');
  };

  const confirmDelete = async () => {
    if (step === 'busy' || !matchesDeleteWord(word)) return;
    const userId = user.id;
    setStep('busy');
    setError('');
    const result = await deleteAccount();
    if (useAuth.getState().user?.id !== userId) return;
    if (!result.ok) {
      setStep('confirm');
      setError(result.error ?? 'Chưa xóa được tài khoản. Bạn thử lại sau nhé.');
      return;
    }
    await finishAccountDeletion(userId);
    say('Đã xóa tài khoản và dữ liệu đồng bộ của bạn.');
    onDone?.();
  };

  if (step === 'idle') {
    return (
      <div className="nset-row" style={{ flexWrap: 'wrap' }}>
        <div>
          <b>Xóa tài khoản</b>
          <span>Xóa vĩnh viễn tài khoản và dữ liệu đồng bộ trên máy chủ.</span>
        </div>
        <div className="nset-acts">
          <button type="button" className={buttonClass} style={{ color: '#FFB4A4' }} onClick={() => setStep('confirm')}>
            Xóa tài khoản…
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-warn" role="alertdialog" aria-label="Xác nhận xóa tài khoản">
      <p>
        Việc, lịch, thói quen, mục tiêu và Nhật ký đã đồng bộ, cùng hồ sơ và lượt dùng Trợ lý của tài khoản này sẽ bị xóa vĩnh viễn
        và không thể khôi phục. Các câu hỏi Trợ lý đã được ghi ở LangSmith trong 14 ngày gần nhất không xóa theo, chúng tự hết hạn.
        Dữ liệu của chế độ khách trên máy này không bị ảnh hưởng. Hãy tải bản sao lưu trước nếu cần.
      </p>
      <label style={{ display: 'grid', gap: 6, width: '100%', fontSize: 12.5 }}>
        <span>Gõ {DELETE_CONFIRM_WORD} để xác nhận</span>
        <input
          type="text"
          value={word}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          disabled={step === 'busy'}
          aria-label={`Gõ ${DELETE_CONFIRM_WORD} để xác nhận xóa tài khoản`}
          onChange={(e) => setWord(e.target.value)}
          style={{ minHeight: 44, borderRadius: 12, border: '1px solid rgba(255,255,255,.2)', background: 'rgba(255,255,255,.08)', color: 'inherit', padding: '0 12px', fontFamily: 'inherit', fontSize: 16 }}
        />
      </label>
      {error && <div className="auth-err" role="alert">{error}</div>}
      <div className="nset-acts">
        <button type="button" className={buttonClass} style={{ color: '#FFB4A4' }} disabled={step === 'busy' || !matchesDeleteWord(word)} aria-busy={step === 'busy'} onClick={() => void confirmDelete()}>
          {step === 'busy' ? 'Đang xóa…' : 'Xóa vĩnh viễn'}
        </button>
        <button type="button" className={buttonClass} disabled={step === 'busy'} onClick={cancel}>
          Hủy
        </button>
      </div>
    </div>
  );
}
