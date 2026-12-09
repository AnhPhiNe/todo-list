import { Link } from 'react-router-dom';
import { fitSessions, goalDots } from '../../lib/focus';
import { fmtClock, fmtDuration } from '../../lib/time';
import type { FocusSession, Label, Task } from '../../store/types';

/** Cột phải: 3 thẻ kính gọn (Hôm nay với 5 viên nhịp, Tiếp theo thu gọn khi hết lịch, Các phiên không lặp nút Bắt đầu). */
export function Side({
  sessions,
  total,
  goal,
  labels,
  now,
  next,
  running,
  runningWork,
  onPickNext,
}: {
  sessions: FocusSession[];
  total: number;
  goal: number;
  labels: Label[];
  now: number;
  next: Task | null;
  running: boolean;
  runningWork: boolean;
  onPickNext: (t: Task) => void;
}) {
  const colorOf = (id: string) => labels.find((l) => l.id === id)?.color ?? labels[labels.length - 1]?.color ?? '#fff';
  const dots = goalDots(total, goal);
  const gap = next ? (next.start as number) - now : 0;
  const fit = fitSessions(gap);
  const activePip = runningWork && dots.filled < dots.count ? dots.filled : -1;

  return (
    <aside className="side" aria-label="Hôm nay">
      <section className="scard">
        <div className="k">
          <span>Hôm nay</span>
          <span>Mục tiêu {fmtDuration(goal)}</span>
        </div>
        <div className="big">{fmtDuration(total)}</div>
        <div className="dots-row">
          <div className="pips" style={{ gridTemplateColumns: `repeat(${dots.count}, 1fr)` }} role="img" aria-label={`${dots.filled} trên ${dots.count} phiên 25 phút hôm nay`}>
            {Array.from({ length: dots.count }, (_, i) => (
              <i key={i} className={'pip' + (i < dots.filled ? ' on' : i === activePip ? ' now' : '')} />
            ))}
          </div>
          <span className="dots-lb" aria-hidden="true">
            {dots.filled}/{dots.count} phiên
          </span>
        </div>
        <div className="gnote">
          {total >= goal ? `Đã vượt mục tiêu ${fmtDuration(goal)} hôm nay ✓` : `Còn ${fmtDuration(goal - total)} nữa để chạm mục tiêu`}
        </div>
      </section>

      <section className="scard nxcard">
        <div className="k">
          <span>Tiếp theo</span>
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
          <div className="nx-empty">
            <span>Không còn việc nào trên lịch</span>
            <Link className="nx-link" to="/lich">
              Mở Lịch →
            </Link>
          </div>
        )}
      </section>

      <section className="scard grow">
        <div className="k">
          <span>Các phiên</span>
          {sessions.length > 0 && <span>{sessions.length} phiên</span>}
        </div>
        {sessions.length ? (
          <div className="ses">
            {sessions.map((s) => (
              <div className="se" key={s.id}>
                <i className="sdot" style={{ background: colorOf(s.labelId) }} aria-hidden="true" />
                <b>{fmtClock(s.start)}</b>
                <span title={s.title}>{s.title}</span>
                <small>{s.minutes}p</small>
              </div>
            ))}
          </div>
        ) : (
          <p className="ses-empty">Chưa có phiên nào hôm nay — bấm Bắt đầu phiên để khởi động nhịp.</p>
        )}
      </section>
    </aside>
  );
}
