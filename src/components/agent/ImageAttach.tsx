import { memo, useRef, useState, type ReactNode } from 'react';
import { compressImage, ImageAttachError } from '../../lib/imageAttach';
import { IMAGE_TURN_CREDITS } from '../../lib/plans';
import type { Msg } from '../../store/assistant';

/** Ảnh đang chờ gửi kèm câu hỏi: đã thu nhỏ, nén trên máy; chỉ giữ trong bộ nhớ của ô soạn. */
export function useImageAttachment() {
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  // chọn ảnh mới hoặc bỏ ảnh trong lúc đang nén: kết quả cũ không được ghi đè
  const seq = useRef(0);

  const pick = async (file: File | null | undefined) => {
    if (!file) return;
    const mine = ++seq.current;
    setError(null);
    setWorking(true);
    try {
      const url = await compressImage(file);
      if (mine === seq.current) setImage(url);
    } catch (e) {
      if (mine === seq.current) {
        setImage(null);
        setError(e instanceof ImageAttachError ? e.message : 'Không đọc được ảnh này. Bạn thử ảnh khác nhé.');
      }
    } finally {
      if (mine === seq.current) setWorking(false);
    }
  };

  const clear = () => {
    seq.current++;
    setImage(null);
    setError(null);
    setWorking(false);
  };

  return { image, error, working, pick, clear };
}

/** Ảnh trong khay nhớ khi dán (Ctrl V ảnh chụp màn hình thời khóa biểu); không có ảnh thì để dán chữ như thường. */
export function pastedImage(e: { clipboardData: DataTransfer | null; preventDefault: () => void }): File | undefined {
  const file = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'));
  if (file) e.preventDefault();
  return file;
}

/** Nút chọn ảnh. accept="image/*": trên điện thoại cho chọn chụp ngay bằng máy ảnh hoặc lấy từ thư viện. */
export function AttachButton({
  onPick,
  disabled,
  className,
  children,
}: {
  onPick: (file: File | undefined) => void;
  disabled?: boolean;
  className: string;
  children: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        tabIndex={-1}
        aria-label="Chọn ảnh gửi kèm"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ''; // chọn lại cùng ảnh vẫn nhận
          onPick(file);
        }}
      />
      <button
        type="button"
        className={className}
        disabled={disabled}
        onClick={() => input.current?.click()}
        aria-label="Gửi kèm ảnh"
        title={`Gửi kèm ảnh (tính ${IMAGE_TURN_CREDITS} lượt): thời khóa biểu, lịch ca, tờ thông báo sự kiện…`}
      >
        {children}
      </button>
    </>
  );
}

/** Ảnh nhỏ của ảnh sắp gửi, nút bỏ ảnh (×) và lời báo lỗi khi không đọc được ảnh. */
export function AttachPreview({
  image,
  working,
  error,
  onRemove,
  disabled,
}: {
  image: string | null;
  working: boolean;
  error: string | null;
  onRemove: () => void;
  disabled?: boolean;
}) {
  if (!image && !working && !error) return null;
  return (
    <div className="ai-attach">
      {working && <span className="ai-attach-note">Đang thu nhỏ ảnh…</span>}
      {image && (
        <>
          <span className="ai-attach-thumb">
            <img src={image} alt="Ảnh sẽ gửi kèm" />
            <button type="button" aria-label="Bỏ ảnh" title="Bỏ ảnh" onClick={onRemove} disabled={disabled}>
              ×
            </button>
          </span>
          <span className="ai-attach-note">
            <b>Gửi kèm ảnh tính {IMAGE_TURN_CREDITS} lượt.</b> Trợ lý đọc ảnh rồi soạn đề xuất để bạn duyệt, ảnh không được lưu lại.
          </span>
        </>
      )}
      {error && (
        <span className="ai-attach-err" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

/** Bong bóng câu người dùng, kèm ảnh nhỏ nếu câu đó có gửi ảnh. */
export const UserBubble = memo(function UserBubble({ m }: { m: Msg }) {
  return (
    <div className="u">
      {m.image && <img className="u-img" src={m.image} alt="Ảnh đã gửi kèm" />}
      {m.text}
    </div>
  );
});
