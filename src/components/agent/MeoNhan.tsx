import { useEffect, useRef, useState } from 'react';
import { Sheet } from '../../ui/Sheet';
import { Icon } from '../Icon';
import { Duck } from '../duck/Duck';
import { cauTron, Demo, type CauMau } from './Demo';
import './tro-ly.css';

interface Meo extends CauMau {
  ten: string;
  /** cách nhắn làm Nhịp phải đoán, để so */
  chua?: string;
  luuY: string;
}

/** Cách nhắn để một lượt được việc: mỗi mẹo một câu mẫu dùng được ngay, hình kết quả và điều cần lưu ý. */
const MEO: ReadonlyArray<Meo> = [
  { ten: 'Gộp nhiều việc vào một câu', luuY: 'Mỗi lần gửi tốn một lượt. Gộp ba việc vẫn chỉ tốn một.', cau: 'Mai [9h] nộp hồ sơ, [14h] gọi khách, [tối] học guitar 1 tiếng', tranh: { kieu: 'ngay', ten: 'Ngày mai', viec: [['9:00', 'Nộp hồ sơ'], ['14:00', 'Gọi khách'], ['19:00', 'Học guitar']] } },
  { ten: 'Nói rõ làm bao lâu', luuY: 'Không nói thì Nhịp phải đoán độ dài.', chua: 'Mai ôn thi', cau: 'Mai ôn thi [từ 14h đến 16h]', tranh: { kieu: 'ngay', ten: 'Ngày mai', viec: [['14:00', 'Ôn thi', '16:00']] } },
  { ten: 'Nêu hạn chót', luuY: 'Có hạn thì Nhịp tìm giờ trước hạn.', chua: 'Làm slide nhóm', cau: 'Làm slide nhóm [2 tiếng], xong [trước thứ 6]', tranh: { kieu: 'tuan', ten: 'Làm slide nhóm', o: { 3: '19:00' }, han: 4 } },
  { ten: 'Gõ cả lịch học, lịch ca', luuY: 'Cần đủ thứ, giờ bắt đầu và giờ kết thúc.', cau: 'Lịch của mình: [thứ 2 và thứ 4] học Toán [7h đến 9h]', tranh: { kieu: 'tuan', ten: 'Học Toán, lặp lại hằng tuần', o: { 0: '7:00', 2: '7:00' } } },
  { ten: 'Dặn một lần, Nhịp nhớ', luuY: 'Muốn đổi hay xóa thì mở “Điều đã nhớ”.', cau: '[Từ giờ] đừng xếp việc [sau 21h]', tranh: { kieu: 'trong', ten: 'Từ nay, tối nào cũng vậy' } },
  { ten: 'Đổi giờ thì khỏi nhắn lại', luuY: 'Sửa ngay trên đề xuất, không tốn thêm lượt.', cau: '[Chiều mai] đi chợ [một tiếng]', tranh: { kieu: 'cham', ten: 'Chạm vào giờ để đổi', viec: 'Đi chợ', tu: '16:00', den: '17:00' } },
];

/** Vịt con bơi qua hồ, mỗi mẹo đã xem thành một chiếc thuyền theo sau. */
function DuongBoi({ i }: { i: number }) {
  return (
    <div className="meo-ho" aria-hidden="true">
      <div className="meo-doan" style={{ left: `${10 + i * 13.5}%` }}>
        {Array.from({ length: i }, (_, k) => (
          <i key={i - k} />
        ))}
        <Duck state="idle" size={64} />
      </div>
    </div>
  );
}

/** Bảng "Cách nhắn hiệu quả", xem từng mẹo. `onDung`: điền câu mẫu vào ô nhắn, người dùng sửa rồi mới gửi. */
export function MeoNhan({ open, onClose, onDung }: { open: boolean; onClose: () => void; onDung: (cau: string) => void }) {
  const [i, setI] = useState(0);
  const m = MEO[i]!;
  const than = useRef<HTMLDivElement>(null);
  // sang mẹo khác thì đọc lại từ đầu (đừng trả về kết quả scrollTo: trình duyệt mới trả Promise, React tưởng là hàm dọn dẹp)
  useEffect(() => {
    than.current?.parentElement?.scrollTo?.({ top: 0 });
  }, [i]);
  return (
    <Sheet
      tall
      open={open}
      onClose={onClose}
      title="Cách nhắn hiệu quả"
      className="tro-meo"
      mid={540}
      footer={
        <div className="tro-meo-chan">
          <div className="tro-meo-di">
            <button type="button" className="tro-link" disabled={i === 0} onClick={() => setI(i - 1)}>
              Mẹo trước
            </button>
            <span>
              {i + 1} trên {MEO.length}
            </span>
            <button type="button" className="tro-link" onClick={() => setI((i + 1) % MEO.length)}>
              {i === MEO.length - 1 ? 'Xem lại' : 'Mẹo tiếp'}
            </button>
          </div>
          <button type="button" className="u-btn u-btn--primary" onClick={() => onDung(cauTron(m.cau))}>
            Dùng thử câu này
          </button>
        </div>
      }
    >
      <div ref={than} className="tro-meo-than" aria-live="polite">
        <DuongBoi i={i} />
        <h3>{m.ten}</h3>
        <p className="meo-luu">
          <Icon name="bell" size={20} />
          <span>
            <b>Lưu ý:</b> {m.luuY}
          </span>
        </p>
        {m.chua && (
          <p className="meo-chua">
            <b>Chưa rõ</b>
            <span>{m.chua}</span>
          </p>
        )}
        <div className="meo-ro">
          <b>{m.chua ? 'Rõ hơn' : 'Nhắn thế này'}</b>
          <Demo key={i} mau={m} />
        </div>
      </div>
    </Sheet>
  );
}
