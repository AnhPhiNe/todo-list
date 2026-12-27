import { Link } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { useFreshKeys, flyToToday } from '../../lib/feedback';
import { fmtDuration } from '../../lib/time';
import { nextAvail } from '../../lib/hopViec';
import { doneTask } from '../../store/hopViec';
import type { Task } from '../../store/types';
import { dong, VatForm } from '../../components/task-form/moi';
import { TaskRow } from './TaskRow';
import { CanhHo } from '../../components/canh-ho/CanhHo';
import type { CaptureApi } from './Capture';
import type { Hop } from './useHop';
import { useEffect, useRef, useState, type RefObject } from 'react';

const SEEDS: Array<[string, string]> = [['Gửi email cho thầy về đề cương #đồán', 'Gửi email cho thầy #đồán'], ['Mua quà sinh nhật Mai trước thứ 5', 'Mua quà sinh nhật Mai'], ['Học 20 từ vựng 20 phút', 'Học 20 từ vựng 20 phút']];

/** Cảnh mừng việc đầu tiên hiện bao lâu */
const DAU_MS = 3200;

interface Props {
  h: Hop;
  cap: RefObject<CaptureApi | null>;
  cur: string | null;
  onPlan: (t: Task) => void;
  onFocus: (t: Task) => void;
  onMenu: (t: Task) => void;
  onSua: (t: Task) => void;
  onXoa: (t: Task) => void;
  onLongPress: (t: Task) => void;
  onKeo: (e: React.PointerEvent, t: Task) => void;
  vuaKeo: () => boolean;
  nhac: string | null;
}

/** Danh sách nhóm của "Đang chờ" kèm trạng thái trống. */
export function Pending({ h, cap, cur, onPlan, onFocus, onMenu, onSua, onXoa, onLongPress, onKeo, vuaKeo, nhac }: Props) {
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

  // các hàm giữ nguyên qua mọi lần vẽ, để hàng nào không đổi thì khỏi dựng lại (TaskRow là memo)
  const moi = { onDone: done, onPlan, onFocus, onMenu, onSua, onXoa, onLongPress, onKeo, vuaKeo, onToggleSel: (t: Task) => h.toggleSel(t.id) };
  const song = useRef(moi);
  song.current = moi;
  const [tay] = useState(() => ({
    onDone: (t: Task, from: Element | null) => song.current.onDone(t, from),
    onPlan: (t: Task) => song.current.onPlan(t),
    onSwipePlan: (t: Task) => song.current.onPlan(t),
    onFocus: (t: Task) => song.current.onFocus(t),
    onMenu: (t: Task) => song.current.onMenu(t),
    onSua: (t: Task) => song.current.onSua(t),
    onXoa: (t: Task) => song.current.onXoa(t),
    onLongPress: (t: Task) => song.current.onLongPress(t),
    onToggleSel: (t: Task) => song.current.onToggleSel(t),
    onKeo: (e: React.PointerEvent, t: Task) => song.current.onKeo(e, t),
    vuaKeo: () => song.current.vuaKeo(),
  }));

  // vừa thêm việc đầu tiên vào hộp trống: thuyền chạy ra với vịt một lát rồi nhường chỗ cho danh sách
  const troi = useRef(false);
  const [dau, setDau] = useState(false);
  useEffect(() => {
    if (!pending.length || !troi.current) return;
    troi.current = false;
    setDau(true);
    const id = setTimeout(() => setDau(false), DAU_MS);
    return () => clearTimeout(id);
  }, [pending.length]);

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
    troi.current = true;
    return (
      <div className="hv-empty moi">
        <CanhHo vit="cho" />
        <h3>Chưa có việc nào ở đây</h3>
        <p>
          <span className="hv-lg">Nhớ ra việc gì thì gõ vào ô phía trên. Chưa cần biết làm lúc nào, xếp giờ sau cũng được.</span>
          <span className="hv-sm">Nhớ ra việc gì thì gõ vào ô trên. Xếp giờ sau cũng được.</span>
        </p>
        <p className="hv-goiy">Hoặc thử một việc</p>
        <div className="hv-seeds">
          {SEEDS.map(([s, short]) => (
            <button key={s} type="button" onClick={() => cap.current?.fill(s)}>
              <i aria-hidden="true" />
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
      {dau && (
        <div className="hv-dau" role="status">
          <CanhHo vit="mung" thuyen />
          <h3>Đã thêm việc đầu tiên</h3>
        </div>
      )}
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
                {...tay}
                nhac={nhac === t.id}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
