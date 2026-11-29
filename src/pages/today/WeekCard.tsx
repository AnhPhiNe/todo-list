import { Link } from 'react-router-dom';
import { DeltaArrow } from '../../components/DeltaArrow';
import { focusDeltaText, fmtCompact, type WeekSummary } from '../../lib/insights';

interface Props {
  summary: WeekSummary;
  onDismiss: () => void;
}

/**
 * Thẻ Tuần qua trên Hôm nay (desktop): ba con số tính bằng code, nằm góc trên trái cảnh vườn,
 * chỗ không vướng lời chào, mặt trời hay hàng cây. Đóng thì ẩn đến hết tuần ISO này.
 */
export function WeekCard({ summary, onDismiss }: Props) {
  const { bloomed, focusMinutes, focusDelta, bestHabit } = summary;
  return (
    <section className="wk-card" aria-label="Tuần qua">
      <div className="wk-h">
        <h2>Tuần qua</h2>
        <button type="button" className="wk-x" onClick={onDismiss} aria-label="Ẩn thẻ Tuần qua đến hết tuần này" title="Ẩn đến hết tuần này">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <ul className="wk-list">
        <li>
          <span className="wk-ic" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M12 21v-9" />
              <circle cx="12" cy="8" r="3" />
              <path d="M12 5c0-2 1.2-3 2.6-3 0 1.8-.8 3-2.6 3zM9 8c-2 0-3 1.2-3 2.6 1.8 0 3-.8 3-2.6zM15 8c2 0 3 1.2 3 2.6-1.8 0-3-.8-3-2.6z" />
            </svg>
          </span>
          <span>
            <b>{bloomed}</b> hoa nở <small>việc xong 7 ngày qua</small>
          </span>
        </li>
        <li>
          <span className="wk-ic" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <circle cx="12" cy="13" r="8" />
              <path d="M12 9v4l2.5 2M9 2h6" />
            </svg>
          </span>
          <span>
            <b>{fmtCompact(focusMinutes)}</b> tập trung
            {focusDelta !== null && (
              <small className={'wk-d ' + (focusDelta > 0 ? 'up' : focusDelta < 0 ? 'dn' : '')}>
                {focusDelta !== 0 && <DeltaArrow up={focusDelta > 0} />}
                {focusDeltaText(focusDelta)}
              </small>
            )}
          </span>
        </li>
        {bestHabit && (
          <li>
            <span className="wk-ic" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M12 21v-9" />
                <path d="M12 12c0-4-3-6-8-6 0 4 3 6 8 6zM12 14c0-3 2-5 8-5 0 3-2 5-8 5z" />
              </svg>
            </span>
            <span className="wk-grow">
              <b>{bestHabit.days}/7</b> ngày <small className="wk-nm" title={`${bestHabit.name}, thói quen giữ tốt nhất`}>
                <span>{bestHabit.name}</span>
                <span className="wk-best">giữ tốt nhất</span>
              </small>
            </span>
          </li>
        )}
      </ul>
      <Link className="wk-more" to="/thong-ke?r=7">
        Xem chi tiết
      </Link>
    </section>
  );
}
