import type { CSSProperties } from 'react';
import { moodDef } from '../../lib/journal';
import type { JournalEntry } from '../../store/types';
import { BACK, EDIT, Face, Glyph } from './parts';

const LABELS = ['Vui', 'Vướng', 'Mai'] as const;

interface Props {
  entry: JournalEntry;
  /** "Thứ Sáu 11/12" */
  title: string;
  hasDraft: boolean;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

/** Trang ký ức của một ngày đã qua, chỉ đọc. Sửa hoặc xóa bằng nút rõ ràng (xóa có Hoàn tác). */
export function ReadView({ entry, title, hasDraft, onBack, onEdit, onDelete }: Props) {
  const md = moodDef(entry.mood);
  const answered = entry.answers.some((a) => a.trim());
  const parts: Array<[string, string | undefined]> = [];
  if (answered) LABELS.forEach((l, i) => parts.push([l, entry.answers[i]?.trim()]));
  if (entry.free?.trim()) parts.push(['Viết thêm', entry.free.trim()]);
  return (
    <article className="nkCompose nkRead" style={{ '--mc': `var(--m${Math.min(4, Math.max(0, entry.mood))})` } as CSSProperties}>
      <button type="button" className="nkBack" onClick={onBack}>
        <Glyph d={BACK} />
        Hôm nay
      </button>
      <div className="nkTitle">
        <h2>{title}</h2>
      </div>
      <div className="nkRM">
        <Face mood={entry.mood} />
        <b>{md.name}</b>
      </div>
      <div>
        {parts.map(([l, t]) => (
          <div className="nkF" key={l}>
            <div className="nkLb">
              <span>{l}</span>
            </div>
            <p className={t ? undefined : 'nul'}>{t || 'Không ghi'}</p>
          </div>
        ))}
        {!parts.length && (
          <div className="nkF">
            <p className="nul">Hôm đó bạn chỉ ghi lại cảm xúc.</p>
          </div>
        )}
      </div>
      <div className="nkAct2">
        <button type="button" className="vLink" onClick={onEdit}>
          <Glyph d={EDIT} />
          {hasDraft ? 'Tiếp tục sửa' : 'Sửa trang này'}
        </button>
        <button type="button" className="vLink nkDel" onClick={onDelete}>
          Xóa trang này
        </button>
      </div>
    </article>
  );
}
