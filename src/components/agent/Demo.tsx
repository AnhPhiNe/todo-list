import { Icon } from '../Icon';

export interface CauMau {
  /** câu người dùng nhắn */
  cau: string;
  /** dòng nhỏ trên kết quả: Nhịp làm gì với câu đó */
  lam: string;
  /** [giờ, việc] */
  ra: ReadonlyArray<readonly [string, string]>;
}

/** Một câu mẫu và kết quả, hiện lần lượt như đoạn chat thật. Đặt `key` khác nhau để chạy lại từ đầu. */
export function Demo({ mau }: { mau: CauMau }) {
  return (
    <div className="tro-demo">
      <div className="tro-me">{mau.cau}</div>
      <div className="tro-kq">
        <small>{mau.lam}</small>
        {mau.ra.map(([gio, viec], i) => (
          <div key={gio + viec} style={{ animationDelay: `${1.05 + i * 0.22}s` }}>
            <b>{gio}</b>
            <span>{viec}</span>
            <Icon name="check" size={16} />
          </div>
        ))}
      </div>
    </div>
  );
}
