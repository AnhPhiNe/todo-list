import type { CSSProperties } from 'react';
import { dayFull, dayLabel, moodDef } from '../../lib/journal';
import type { JournalEntry } from '../../store/types';

const LABELS = ['Điều bạn làm tốt', 'Điều khiến bạn chững lại', 'Việc quan trọng nhất hôm sau'] as const;

interface Props {
  entry: JournalEntry;
  hasDraft: boolean;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

/** Trang ký ức của một ngày đã qua, chỉ đọc. Sửa hoặc xóa bằng nút rõ ràng (xóa có Hoàn tác). */
export function ReadView({ entry, hasDraft, onBack, onEdit, onDelete }: Props) {
  const md = moodDef(entry.mood);
  const answered = entry.answers.some((a) => a.trim());
  const style = { '--wash': md.wash, '--mc': md.color, '--mbg': md.bg } as CSSProperties;
  return (
    <article className="sheet ro" style={style}>
      <div className="sh-top">
        <div>
          <div className="sh-date">{dayFull(entry.date)}</div>
          <h2 className="sh-title">
            Trang ký ức <em>{dayLabel(entry.date)}</em>
          </h2>
        </div>
        <span className="sh-mood">{md.name}</span>
      </div>
      <div className="prompts">
        {entry.free && (
          <div className="pentry">
            <label>
              <em>GHI CHÉP</em>Tự sự trong ngày
            </label>
            <p>{entry.free}</p>
          </div>
        )}
        {answered &&
          LABELS.map((label, i) => {
            const text = entry.answers[i]?.trim();
            const body = <p className={text ? undefined : 'nul'}>{text || '(chưa ghi)'}</p>;
            const head = (
              <label>
                <em>0{i + 1}</em>
                {label}
              </label>
            );
            return i === 2 ? (
              <div className="nextcard" key={i}>
                {head}
                {body}
              </div>
            ) : (
              <div className="pentry" key={i}>
                {head}
                {body}
              </div>
            );
          })}
        {!answered && !entry.free && (
          <div className="pentry">
            <p className="nul">Hôm đó bạn chỉ ghi lại cảm xúc.</p>
          </div>
        )}
      </div>
      <div className="foot">
        <button type="button" className="b w" onClick={onBack}>
          Quay về trang hôm nay
        </button>
        <button type="button" className="b" onClick={onEdit}>
          {hasDraft ? 'Tiếp tục sửa' : 'Sửa trang này'}
        </button>
        <button type="button" className="wm del" onClick={onDelete}>
          Xóa trang này
        </button>
      </div>
    </article>
  );
}
