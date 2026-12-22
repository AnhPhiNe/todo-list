import { addDays, fmtDateShort, type IsoDate } from '../lib/time';
import type { Task } from '../store/types';

/** Hạn của việc bằng chữ: "Hạn hôm nay", "Hạn ngày mai", "Quá hạn T2 7/12"; không có hạn thì rỗng. */
export const hanCua = (t: Pick<Task, 'due'>, today: IsoDate) =>
  !t.due ? '' : t.due < today ? `Quá hạn ${fmtDateShort(t.due)}` : t.due === today ? 'Hạn hôm nay' : t.due === addDays(today, 1) ? 'Hạn ngày mai' : `Hạn ${fmtDateShort(t.due)}`;

/** Thẻ nhỏ cho biết vì sao việc được ưu tiên: gấp, quá hạn, tới hạn hôm nay. Hạn xa hơn chỉ là chữ thường. */
export function UuTien({ t, today }: { t: Pick<Task, 'due' | 'urgent'>; today: IsoDate }) {
  const han = hanCua(t, today);
  return (
    <>
      {t.urgent && <span className="ut nong">Gấp</span>}
      {han && <span className={t.due! <= today ? 'ut nong' : 'ut'}>{han}</span>}
    </>
  );
}
