import { useEffect, useRef, useState } from 'react';
import { Sheet } from '../../ui/Sheet';
import { Demo, type CauMau } from './Demo';
import './tro-ly.css';

interface Meo extends CauMau {
  ten: string;
  /** cách nhắn làm Nhịp phải đoán, để so */
  chua?: string;
  vi: string;
}

/** Cách nhắn để một lượt được việc: mỗi mẹo một câu mẫu dùng được ngay và kết quả sẽ nhận. */
const MEO: ReadonlyArray<Meo> = [
  { ten: 'Gộp nhiều việc vào một câu', vi: 'Kể hết một lần, cả ba việc chỉ tốn một lượt.', cau: 'Mai 9h nộp hồ sơ, 14h gọi khách, tối học guitar 1 tiếng', lam: 'Xếp cả ba việc cho ngày mai', ra: [['9:00', 'Nộp hồ sơ'], ['14:00', 'Gọi khách'], ['19:00', 'Học guitar']] },
  { ten: 'Nói rõ làm bao lâu', vi: 'Không nói thì Nhịp phải đoán độ dài.', chua: 'Mai ôn thi', cau: 'Mai ôn thi từ 14h đến 16h', lam: 'Đúng khung giờ bạn nói', ra: [['14:00', 'Ôn thi, đến 16:00']] },
  { ten: 'Nêu hạn chót', vi: 'Có hạn thì Nhịp chọn giờ trước hạn.', chua: 'Làm slide nhóm', cau: 'Làm slide nhóm 2 tiếng, xong trước thứ 6', lam: 'Xếp vào ngày trước hạn', ra: [['19:00', 'Làm slide nhóm, thứ 5']] },
  { ten: 'Gõ cả lịch học, lịch ca', vi: 'Gõ thứ và giờ, Nhịp tạo lịch lặp hằng tuần.', cau: 'Lịch của mình: thứ 2 và thứ 4 học Toán 7h đến 9h', lam: 'Lặp lại hằng tuần', ra: [['T2', 'Học Toán, 7:00 đến 9:00'], ['T4', 'Học Toán, 7:00 đến 9:00']] },
  { ten: 'Dặn một lần, Nhịp nhớ', vi: 'Xem hoặc xóa trong “Điều đã nhớ”.', cau: 'Từ giờ đừng xếp việc sau 21h', lam: 'Nhớ cho những lần sau', ra: [['21:00', 'Không xếp việc sau giờ này']] },
  { ten: 'Đổi giờ thì khỏi nhắn lại', vi: 'Chạm vào ô giờ trên đề xuất để sửa, không tốn thêm lượt.', cau: 'Chiều mai đi chợ một tiếng', lam: 'Chạm 16:00 để đổi', ra: [['16:00', 'Đi chợ']] },
];

/** Bảng "Cách nhắn hiệu quả", xem từng mẹo. `onDung`: điền câu mẫu vào ô nhắn, người dùng sửa rồi mới gửi. */
export function MeoNhan({ open, onClose, onDung }: { open: boolean; onClose: () => void; onDung: (cau: string) => void }) {
  const [i, setI] = useState(0);
  const m = MEO[i]!;
  const than = useRef<HTMLDivElement>(null);
  // sang mẹo khác thì đọc lại từ đầu
  useEffect(() => than.current?.parentElement?.scrollTo?.({ top: 0 }), [i]);
  return (
    <Sheet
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
          <button type="button" className="u-btn u-btn--primary" onClick={() => onDung(m.cau)}>
            Dùng thử câu này
          </button>
        </div>
      }
    >
      <div ref={than} className="tro-meo-than" aria-live="polite">
        <h3>{m.ten}</h3>
        <p>{m.vi}</p>
        {m.chua && (
          <p className="tro-meo-chua">
            <b>Chưa rõ:</b> “{m.chua}”
          </p>
        )}
        {m.chua && <p className="tro-meo-ro">Rõ hơn:</p>}
        <Demo key={i} mau={m} />
      </div>
    </Sheet>
  );
}
