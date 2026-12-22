import { MobileAddSheet } from '../../mobile/MobileAddSheet';
import { hitsAt } from '../../lib/lichModel';
import type { IsoDate } from '../../lib/time';
import type { Lich } from './useLich';

/**
 * Điện thoại: bảng Thêm việc dùng chung (mobile/MobileAddSheet) mở từ Lịch (chạm lưới, chạm khoảng trống, phím N, menu ⋯).
 * Lịch lo ngày, giờ của khung; bảng chỉ hỏi tên, thời lượng, nhãn, gấp. Thêm xong bảng còn mở (việc sau nối đuôi việc trước).
 * Khoảng trống (`free`) trên máy tính còn có danh sách "xếp việc đang chờ"; điện thoại dùng khay Chưa xếp có sẵn nên không lặp lại ở đây.
 */
export function LichMobileAdd({ L, date, start, duration }: { L: Lich; date: IsoDate; start: number; duration?: number }) {
  const { api } = L;
  return (
    <MobileAddSheet
      today={L.td}
      slot={{ date, start, ...(duration ? { duration } : {}) }}
      onClose={() => api.setSheet(null)}
      onAddAt={(parsed, at, from, dur) => api.addQuick(parsed, at, from, dur, true)}
      clash={(at, from, dur) => {
        const hit = hitsAt(L.blockedOn(at), { id: '', date: at, start: from, duration: dur });
        return hit.length ? `Đè lên “${hit[0].title}”${hit.length > 1 ? ` và ${hit.length - 1} việc khác` : ''}` : null;
      }}
      onDetails={(init) => {
        const { duration: d, date: _d, start: _s, ...rest } = init;
        // slot do Lịch quyết định: lấy ngày, giờ theo khung (hoặc theo câu nếu có) như bảng ở máy tính
        api.openDraftAt(
          { date, start: Math.min(start, 1435), duration: Math.min(d ?? duration ?? 30, 1440 - Math.min(start, 1435)) },
          false,
          rest.title ? rest : undefined,
        );
      }}
    />
  );
}
