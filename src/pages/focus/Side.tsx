import { Link } from 'react-router-dom';
import { Icon } from '../../components/Icon';
import { fitSessions, goalDots } from '../../lib/focus';
import { fmtClock, fmtDuration } from '../../lib/time';
import type { FocusSession, Label, Task } from '../../store/types';

/** Cột phải: tiến độ hôm nay, việc kế tiếp trên lịch, các phiên đã làm. */
export function Side({
  sessions,
  total,
  goal,
  labels,
  now,
  next,
  running,
  onPickNext,
  onStart,
}: {
  sessions: FocusSession[];
  total: number;
  goal: number;
  labels: Label[];
  now: number;
  next: Task | null;
  running: boolean;
  onPickNext: (t: Task) => void;
  onStart: () => void;
}) {
  const colorOf = (id: string) => labels.find((l) => l.id === id)?.color ?? labels[labels.length - 1]?.color ?? '#fff';
  const dots = goalDots(total, goal);
  const gap = next ? (next.start as number) - now : 0;
  const fit = fitSessions(gap);

  return (
    <aside className="side" aria-label="Hôm nay">
      <section className="blk">
        <div className="k">
          <span>Hôm nay</span>
          <span>Mục tiêu {fmtDuration(goal)}</span>
        </div>
        <div className="big">
          {fmtDuration(total)}
          <small>{sessions.length} phiên</small>
        </div>
        <div className="dots" role="img" aria-label={`${dots.filled} trên ${dots.count} chấm, mỗi chấm là một phiên 25 phút`}>
          {Array.from({ length: dots.count }, (_, i) => (
            <i key={i} className={'dot' + (i < dots.filled ? ' on' : '')} />
          ))}
        </div>
        <div className="gnote">
          {total >= goal ? `Đã vượt mục tiêu ${fmtDuration(goal)} hôm nay ✓` : `Còn ${fmtDuration(goal - total)} nữa để chạm mục tiêu · mỗi chấm là một phiên 25 phút`}
        </div>
      </section>

      <section className="blk nxcard">
        <div className="k">
          <span>Tiếp theo trên lịch</span>
        </div>
        {next ? (
          <>
            <div className="nx-t">
              {fmtClock(next.start as number)} · {next.title}
            </div>
            <div className="nx-s">
              Còn {fmtDuration(gap)} nữa. {fit >= 1 ? `Vừa đẹp cho ${fit} phiên 25 phút.` : 'Sắp tới giờ rồi.'}
            </div>
            <button className="b sm w" type="button" disabled={running} title={running ? 'Đang có phiên chạy' : undefined} onClick={() => onPickNext(next)}>
              Tập trung cho việc này
            </button>
          </>
        ) : (
          <div className="empty">
            <Icon name="cal" />
            <span>Hôm nay không còn việc nào trên lịch.</span>
            <Link className="b sm" to="/lich">
              Mở Lịch
            </Link>
          </div>
        )}
      </section>

      <section className="blk" style={{ flex: 1, minHeight: 0, borderBottom: 0 }}>
        <div className="k">
          <span>Các phiên</span>
          <span>{sessions.length} phiên</span>
        </div>
        {sessions.length ? (
          <div className="ses">
            {sessions.map((s) => (
              <div className="se" key={s.id}>
                <i className="sdot" style={{ background: colorOf(s.labelId) }} aria-hidden="true" />
                <b>{fmtClock(s.start)}</b>
                <span title={s.title}>{s.title}</span>
                <small>{s.minutes} phút</small>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty">
            <Icon name="timer" />
            <span>Chưa có phiên nào hôm nay.</span>
            {!running && (
              <button className="b sm" type="button" onClick={onStart}>
                Bắt đầu phiên đầu tiên
              </button>
            )}
          </div>
        )}
      </section>
    </aside>
  );
}
