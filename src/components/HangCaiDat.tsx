import type { ReactNode } from 'react';

/** Các hàng dùng chung trong Cài đặt (mẫu xin-sang-thong-bao và tai-khoan-du-lieu, duyệt 30/12). Kiểu ở settings-v2.css, lớp `tb-`. */

export function Nhom({ ten, children }: { ten: string; children: ReactNode }) {
  return (
    <div className="tb-nhom" role="group" aria-label={ten}>
      <h4 className="st-h4">{ten}</h4>
      <div className="tb-the">{children}</div>
    </div>
  );
}

/** Cả hàng là một công tắc, chạm đâu cũng được. */
export function Gat({ ten, chu, bat, khoa, onBam }: { ten: string; chu?: string; bat: boolean; khoa?: boolean; onBam: () => void }) {
  return (
    <button type="button" role="switch" className="tb-h" aria-checked={bat} aria-label={ten} disabled={khoa} onClick={onBam}>
      <span><b>{ten}</b>{chu && <small>{chu}</small>}</span>
      <span className={`nsw${bat ? ' on' : ''}`} aria-hidden="true"><i /></span>
    </button>
  );
}

/** Hàng mở ra phần bên dưới; `gia` là giá trị đang chọn, `nguy` cho việc không lấy lại được. */
export function Mo({ ten, chu, gia, mo, nguy, onBam }: { ten: string; chu?: string; gia?: string; mo: boolean; nguy?: boolean; onBam: () => void }) {
  return (
    <button type="button" className={`tb-h${nguy ? ' tb-h--nguy' : ''}`} aria-expanded={mo} onClick={onBam}>
      <span><b>{ten}</b>{chu && <small>{chu}</small>}</span>
      <span className="tb-gia">{gia}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></span>
    </button>
  );
}

/** Hàng làm một việc ngay; `lam` là chữ nói rõ bấm vào thì gì xảy ra. */
export function Viec({ ten, chu, lam, ban, bao, onBam }: { ten: string; chu?: string; lam?: string; ban?: boolean; /** chữ phụ đổi theo kết quả thì đọc lên */ bao?: boolean; onBam: () => void }) {
  return (
    <button type="button" className="tb-h" disabled={ban} aria-busy={ban} onClick={onBam}>
      <span><b>{ten}</b>{chu && <small role={bao ? 'status' : undefined}>{chu}</small>}</span>
      {lam && <span className="tb-gui">{lam}</span>}
    </button>
  );
}

/** Hỏi lại ngay dưới hàng vừa bấm: nút giữ nguyên nổi hơn nút xóa. */
export function HoiLai({ children, giu, lam, onGiu, onLam }: { children: ReactNode; giu: string; lam: string; onGiu: () => void; onLam: () => void }) {
  return (
    <div className="tb-xo">
      <p role="status">{children}</p>
      <div className="tb-hoi">
        <button type="button" className="giu" autoFocus onClick={onGiu}>{giu}</button>
        <button type="button" className="chac" onClick={onLam}>{lam}</button>
      </div>
    </div>
  );
}
