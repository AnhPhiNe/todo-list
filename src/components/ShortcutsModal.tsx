import { modKeyLabel } from '../lib/keys';
import { Icon } from './Icon';
import { startGuide } from '../lib/onboarding';

const GROUPS: Array<{ title: string; rows: Array<[string, string]> }> = [
  {
    title: 'Mọi trang',
    rows: [
      [modKeyLabel('K'), 'Tìm trang và việc, thêm việc nhanh hoặc hỏi Trợ lý'],
      [modKeyLabel('Z'), 'Hoàn tác thay đổi gần nhất'],
      ['?', 'Mở bảng này'],
      ['Esc', 'Đóng cửa sổ'],
    ],
  },
  {
    title: 'Hộp việc',
    rows: [
      ['N', 'Gõ việc mới'],
      ['J  K', 'Chọn việc kế, việc trước'],
      ['T', 'Đưa việc vào Hôm nay'],
      ['L', 'Mở giờ gợi ý, rồi bấm 1 đến 4'],
      ['E', 'Sửa việc đang chọn'],
      ['S', 'Để sau'],
      ['X', 'Bỏ việc'],
      ['← → ↑ ↓', 'Ở chế độ Từng việc: Để sau, Hôm nay, Lên lịch, Bỏ'],
    ],
  },
  {
    title: 'Thói quen',
    rows: [
      ['N', 'Thêm thói quen mới'],
      ['↑ ↓', 'Chọn thói quen kế, trước'],
      ['Delete', 'Xóa thói quen đang chọn (Hoàn tác được)'],
    ],
  },
  {
    title: 'Mục tiêu',
    rows: [['N', 'Tạo mục tiêu mới']],
  },
  {
    title: 'Tập trung',
    rows: [['Esc', 'Thoát chế độ yên tĩnh']],
  },
  {
    title: 'Nhật ký',
    rows: [
      ['1 đến 5', 'Chọn cảm xúc'],
      ['Enter', 'Sang câu kế tiếp, câu cuối thì lưu'],
      ['Shift Enter', 'Xuống dòng'],
      ['Ctrl Enter', 'Lưu khi viết tự do'],
    ],
  },
  {
    title: 'Lịch',
    rows: [
      ['Bấm đúp', 'Tạo việc ở chỗ trống (bấm một lần chỉ chọn)'],
      ['Kéo', 'Dời việc, hoặc kéo mép dưới để đổi thời lượng'],
      ['N', 'Tạo việc ở giờ trống kế tiếp'],
      ['Enter', 'Mở chi tiết việc đang chọn bằng Tab'],
      ['E', 'Sửa việc đang chọn (hoặc bấm đúp vào việc)'],
      ['Delete', 'Xóa việc đang chọn'],
    ],
  },
];

export function ShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return <div className="nscrim" />;
  return (
    <div
      className="nscrim show"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="nmod" role="dialog" aria-modal="true" aria-label="Phím tắt">
        <div className="nmod-h">
          <h3>Phím tắt</h3>
          <button type="button" className="nx" onClick={onClose} aria-label="Đóng">
            <Icon name="x" />
          </button>
        </div>
        <div className="nmod-b">
          <button
            type="button"
            className="nmod-guide"
            onClick={() => {
              startGuide();
              onClose();
            }}
          >
            Xem lại hướng dẫn Bắt đầu với Nhịp
          </button>
          {GROUPS.map((g) => (
            <div key={g.title} className="nmod-sec">
              <div className="nmod-k">{g.title}</div>
              {g.rows.map(([k, d]) => (
                <div key={k + d} className="nset-row" style={{ padding: '7px 8px' }}>
                  <div>
                    <b style={{ fontWeight: 600 }}>{d}</b>
                  </div>
                  <kbd style={{ font: '700 12px var(--fb)', background: 'rgba(255,255,255,.16)', borderRadius: 6, padding: '3px 8px', whiteSpace: 'nowrap' }}>{k}</kbd>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
