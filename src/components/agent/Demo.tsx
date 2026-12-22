import type { CSSProperties } from 'react';
import { Icon } from '../Icon';

/** Hình minh họa kết quả: mỗi kiểu câu một hình, nhìn là hiểu Nhịp làm gì. */
export type Tranh =
  /** các việc xếp vào một ngày: [giờ, việc, giờ kết thúc] */
  | { kieu: 'ngay'; ten: string; viec: ReadonlyArray<readonly [string, string, string?]> }
  /** việc chuyển từ buổi này sang ngày khác */
  | { kieu: 'doi'; tu: string; den: string; viec: ReadonlyArray<readonly [string, string]> }
  /** một tuần: ngày nào có việc, ngày nào là hạn */
  | { kieu: 'tuan'; ten: string; o: Readonly<Record<number, string>>; han?: number }
  /** buổi tối dừng ở giờ đã dặn, sau đó không có việc nào */
  | { kieu: 'trong'; ten: string }
  /** chạm vào giờ để đổi */
  | { kieu: 'cham'; ten: string; viec: string; tu: string; den: string };

export interface CauMau {
  /** câu người dùng nhắn; phần trong [ngoặc vuông] là chỗ đáng chú ý, được tô màu */
  cau: string;
  tranh: Tranh;
}

/** Câu để gửi thật: bỏ dấu ngoặc đánh dấu. */
export const cauTron = (cau: string) => cau.replace(/[[\]]/g, '');

const THU = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const MAU = ['#ffb3a2', '#a9b8ff', '#8fdcc0'];
const sau = (i: number, mau = i): CSSProperties => ({ animationDelay: `${0.7 + i * 0.22}s`, ['--c' as string]: MAU[mau % MAU.length] });

export function Cau({ cau }: { cau: string }) {
  return (
    <>
      {cau.split(/(\[[^\]]+\])/).map((s, i) => (s.startsWith('[') ? <mark key={i}>{s.slice(1, -1)}</mark> : s))}
    </>
  );
}

function Hinh({ t }: { t: Tranh }) {
  switch (t.kieu) {
    case 'ngay':
      return (
        <div className="trh-ngay">
          <small>{t.ten}</small>
          {t.viec.map(([gio, ten, het], i) => (
            <div key={gio + ten}>
              <b>{gio}</b>
              <span className={'trh-khoi' + (het ? ' dai' : '')} style={sau(i)}>
                {ten}
                {het && <i>đến {het}</i>}
              </span>
            </div>
          ))}
        </div>
      );
    case 'doi':
      return (
        <div className="trh-doi">
          <div>
            <small>{t.tu}</small>
            {t.viec.map(([gio, ten]) => (
              <span key={gio} className="trh-cu">
                {ten}
              </span>
            ))}
          </div>
          <Icon name="chevR" size={20} />
          <div>
            <small>{t.den}</small>
            {t.viec.map(([gio, ten], i) => (
              <span key={gio} className="trh-khoi qua" style={sau(i)}>
                {ten}
              </span>
            ))}
          </div>
        </div>
      );
    case 'tuan':
      return (
        <div>
          <small>{t.ten}</small>
          <div className="trh-tuan">
            {THU.map((thu, i) => (
              <div key={thu}>
                {thu}
                {t.o[i] ? (
                  <span className="trh-khoi" style={sau(i / 2, 1)}>
                    {t.o[i]}
                  </span>
                ) : (
                  <span className={t.han === i ? 'han' : ''}>{t.han === i && 'Hạn'}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      );
    case 'trong':
      return (
        <div className="trh-ngay">
          <small>{t.ten}</small>
          <div>
            <b>20:00</b>
            <span className="trh-khoi" style={sau(0, 1)}>
              Ôn bài
              <i>đến 21:00</i>
            </span>
          </div>
          <div>
            <b>21:00</b>
            <span className="trh-nghi" style={sau(1)}>
              <Icon name="moon" size={20} />
              Nghỉ, không xếp việc
            </span>
          </div>
        </div>
      );
    case 'cham':
      return (
        <div>
          <small>{t.ten}</small>
          <div className="trh-cham">
            <span className="o">
              <b>{t.tu}</b>
              <b>{t.den}</b>
            </span>
            {t.viec}
          </div>
        </div>
      );
  }
}

/** Một câu mẫu và hình kết quả, hiện lần lượt. Đặt `key` khác nhau để chạy lại từ đầu. */
export function Demo({ mau }: { mau: CauMau }) {
  return (
    <div className="tro-demo">
      <p className="tro-me">
        <Cau cau={mau.cau} />
      </p>
      <div className="trh">
        <Hinh t={mau.tranh} />
      </div>
    </div>
  );
}
