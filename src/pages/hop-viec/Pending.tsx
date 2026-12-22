import { Link } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { useFreshKeys, flyToToday } from '../../lib/feedback';
import { fmtDuration } from '../../lib/time';
import { nextAvail } from '../../lib/hopViec';
import { doneTask } from '../../store/hopViec';
import type { Task } from '../../store/types';
import { dong, VatForm } from '../../components/task-form/moi';
import { TaskRow } from './TaskRow';
import { HI } from './icons';
import type { CaptureApi } from './Capture';
import type { Hop } from './useHop';
import { useState, type RefObject } from 'react';

const SEEDS: Array<[string, string]> = [['Gửi email cho thầy về đề cương #đồán', 'Gửi email cho thầy #đồán'], ['Mua quà sinh nhật Mai trước thứ 5', 'Mua quà sinh nhật Mai'], ['Học 20 từ vựng 20 phút', 'Học 20 từ vựng 20 phút']];

interface Props {
  h: Hop;
  cap: RefObject<CaptureApi | null>;
  cur: string | null;
  onPlan: (t: Task) => void;
  onFocus: (t: Task) => void;
  onMenu: (t: Task) => void;
  onLongPress: (t: Task) => void;
  onKeo: (e: React.PointerEvent, t: Task) => void;
  vuaKeo: () => boolean;
  nhac: string | null;
}

/** Danh sách nhóm của "Đang chờ" kèm trạng thái trống. */
export function Pending({ h, cap, cur, onPlan, onFocus, onMenu, onLongPress, onKeo, vuaKeo, nhac }: Props) {
  const { groups, filtered, pending, filter, today, now, data } = h;
  const fresh = useFreshKeys(pending.map((t) => t.id));
  const [leaving, setLeaving] = useState<string | null>(null);
  const label = (t: Task) => data.labels.find((l) => l.id === t.labelId);

  const done = (t: Task, from: Element | null) => {
    from?.closest('.hv-row')?.querySelector('.hv-name')?.classList.add('song-gach');
    flyToToday(from);
    // dòng vừa xong khép lại, các dòng dưới dồn lên êm
    const row = from?.closest<HTMLElement>('.hv-row');
    if (row) dong(row, [{ height: `${row.offsetHeight}px`, overflow: 'hidden' }, { height: '0px', paddingBlock: '0px', marginBlock: '0px', overflow: 'hidden' }], { duration: 220, delay: 300, easing: 'ease-in-out', fill: 'forwards' });
    // gợn sóng gạch tên xong rồi dòng mới trôi đi
    setTimeout(() => setLeaving(t.id), 300);
    setTimeout(() => {
      setLeaving(null);
      doneTask(t);
    }, 520);
  };

  if (!pending.length) {
    const sch = data.tasks.filter((t) => t.status === 'scheduled' && t.date && t.date >= today).length;
    const doneToday = data.tasks.filter((t) => t.status === 'done' && t.doneAt === today).length;
    if (sch || doneToday) {
      return (
        <div className="hv-empty clean">
          <VatForm qua={1} yen />
          <h3>Mặt hồ trong veo.</h3>
          <p>Mọi việc đã có chỗ của nó. Giờ chỉ cần làm từng việc, hoặc nghỉ một chút.</p>
          <p className="hv-tally">
            {doneToday > 0 && <span>{doneToday} việc xong hôm nay</span>}
            {sch > 0 && <span>{sch} việc đã xếp lịch</span>}
          </p>
          <Link to="/hom-nay" className="u-btn u-btn--primary">Về Hôm nay</Link>
        </div>
      );
    }
    return (
      <div className="hv-empty">
        <VatForm qua={0.6} yen />
        <h3>Mặt hồ đang lặng.</h3>
        <p>
          <span className="hv-lg">Chợt nhớ ra việc gì, cứ thả vào ô phía trên. Chưa cần biết làm lúc nào, xếp lịch sau cũng được.</span>
          <span className="hv-sm">Nhớ việc gì, thả vào ô trên. Xếp giờ sau cũng được.</span>
        </p>
        <div className="hv-seeds">
          {SEEDS.map(([s, short]) => (
            <button key={s} type="button" onClick={() => cap.current?.fill(s)}>
              <HI name="plus" size={16} />
              <span className="hv-lg">{s}</span>
              <span className="hv-sm">{short}</span>
            </button>
          ))}
        </div>
        <p className="hv-q">Mẹo: dán cả danh sách từ ghi chú, mỗi dòng thành một việc.</p>
      </div>
    );
  }

  return (
    <div className="hv-list">
      {!filtered.length && (
        <div className="hv-none">
          <p>Không có việc nào{filter.avail ? ` vừa ${fmtDuration(filter.avail)}` : ' hợp bộ lọc này'}.</p>
          {nextAvail(filter.avail) ? (
            <Button variant="text" onClick={() => h.patchFilter({ avail: nextAvail(filter.avail) })}>Thử {fmtDuration(nextAvail(filter.avail) as number)}</Button>
          ) : (
            <Button variant="text" onClick={h.clearFilter}>Bỏ lọc</Button>
          )}
        </div>
      )}
      {groups.map((g) => (
        <section key={g.key} className={`hv-grp g-${g.key}`} aria-label={g.name}>
          <h3>
            {g.name}
            <small>{g.tasks.length}</small>
          </h3>
          <ul>
            {g.tasks.map((t) => (
              <TaskRow
                key={t.id}
                t={t}
                label={label(t)}
                today={today}
                now={now}
                selecting={h.isSelecting}
                selected={h.sel.has(t.id)}
                cur={cur === t.id}
                fresh={fresh.has(t.id)}
                leaving={leaving === t.id}
                mobile={h.mobile}
                onDone={done}
                onPlan={onPlan}
                onFocus={onFocus}
                onMenu={onMenu}
                onToggleSel={(x) => h.toggleSel(x.id)}
                onSwipePlan={onPlan}
                onLongPress={onLongPress}
                onKeo={onKeo}
                vuaKeo={vuaKeo}
                nhac={nhac === t.id}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
