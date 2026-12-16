import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { addDays, fmtClock, fmtDate, type IsoDate } from '../../lib/time';
import { isRealEnter } from '../../lib/keys';
import { deleteGoalTask, scheduleGoalTask, unscheduleGoalTask, updateGoalTask } from '../../store/goals';
import { Sheet } from '../../ui/Sheet';
import { Fld } from '../habits/s3';

export interface TaskTarget {
  msId: string;
  gtId: string;
  title: string;
  /** nhãn "khi nào" hiện có (Hôm nay 09:00, Hộp việc…), rỗng nếu chưa xếp */
  when: string;
  /** việc đã gắn với việc thật chưa xong (đổi lịch / gỡ khỏi lịch được) */
  isLinked: boolean;
  date: IsoDate;
  start?: number;
}

const parseClockInput = (hhmm: string): number | undefined => {
  if (!hhmm) return undefined;
  const [h, m] = hhmm.split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : undefined;
};

/** Xếp một việc của mục tiêu vào Lịch: hôm nay, ngày mai, hoặc ngày giờ khác; gỡ khỏi Lịch nếu đã xếp. */
export function SchedSheet({ goalId, target, td, onClose }: { goalId: string; target: TaskTarget; td: IsoDate; onClose: () => void }) {
  const [date, setDate] = useState<IsoDate>(target.date);
  const [time, setTime] = useState(target.start !== undefined ? fmtClock(target.start) : '');
  const tomorrow = addDays(td, 1);
  const quick = (d: IsoDate) => {
    scheduleGoalTask(goalId, target.msId, target.gtId, d);
    onClose();
  };
  const custom = () => {
    if (!date) return;
    scheduleGoalTask(goalId, target.msId, target.gtId, date, parseClockInput(time));
    onClose();
  };
  return (
    <Sheet
      open
      title="Xếp vào Lịch"
      className="s3-sheet"
      onClose={onClose}
      footer={
        <div className="s3 s3f">
          <button type="button" className="btn" disabled={!date} onClick={custom}>
            Xếp lịch
          </button>
          <button type="button" className="tbtn" onClick={onClose}>
            Hủy
          </button>
        </div>
      }
    >
      <div className="s3" role="group" aria-label={`Xếp lịch cho ${target.title}`}>
        <p className="lnote" style={{ marginTop: 4 }}>
          {target.title}
          {target.when ? ` · đang ở ${target.when}` : ''}
        </p>
        <ul className="tlist" style={{ marginTop: 8 }}>
          <li>
            <button type="button" className="trow" style={{ minHeight: 52 }} onClick={() => quick(td)}>
              <span className="tx">Làm hôm nay</span>
              <span className="val dimv">{fmtDate(td, td)}</span>
            </button>
          </li>
          <li>
            <button type="button" className="trow" style={{ minHeight: 52 }} onClick={() => quick(tomorrow)}>
              <span className="tx">Ngày mai</span>
              <span className="val dimv">{fmtDate(tomorrow, td)}</span>
            </button>
          </li>
        </ul>
        <Fld label="Ngày giờ khác" optional>
          <div className="inpRow">
            <input type="date" lang="vi" className="inp" style={{ width: '11em' }} value={date} onChange={(e) => setDate(e.target.value)} aria-label="Chọn ngày làm" />
            <input type="time" className="inp t" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Giờ bắt đầu (không bắt buộc)" title="Giờ bắt đầu (không bắt buộc)" />
          </div>
        </Fld>
        {target.isLinked && (
          <button
            type="button"
            className="tbtn delLink"
            onClick={() => {
              unscheduleGoalTask(goalId, target.msId, target.gtId);
              onClose();
            }}
          >
            <Icon name="x" />
            Gỡ khỏi Lịch
          </button>
        )}
      </div>
    </Sheet>
  );
}

/** Menu một việc: sửa tên, xếp/đổi lịch, xóa việc. */
export function TaskSheet({ goalId, target, onClose, onSchedule }: { goalId: string; target: TaskTarget; onClose: () => void; onSchedule: () => void }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(target.title);
  const save = () => {
    if (title.trim()) updateGoalTask(goalId, target.msId, target.gtId, title);
    onClose();
  };
  return (
    <Sheet
      open
      title="Việc"
      className="s3-sheet"
      onClose={onClose}
      footer={
        editing ? (
          <div className="s3 s3f">
            <button type="button" className="btn" disabled={!title.trim()} onClick={save}>
              Lưu
            </button>
            <button type="button" className="tbtn" onClick={() => setEditing(false)}>
              Hủy
            </button>
          </div>
        ) : undefined
      }
    >
      <div className="s3">
        {editing ? (
          <Fld label="Tên việc">
            <input className="inp big" autoFocus value={title} aria-label="Sửa tên việc" onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => isRealEnter(e) && (e.preventDefault(), save())} />
          </Fld>
        ) : (
          <>
            <p style={{ marginTop: 4, fontSize: 17, lineHeight: 1.4, overflowWrap: 'anywhere' }}>{target.title}</p>
            {target.when && <p className="lnote" style={{ marginTop: 4 }}>{target.when}</p>}
            <ul className="tlist" style={{ marginTop: 10 }}>
              <li>
                <button type="button" className="trow" style={{ minHeight: 52 }} onClick={() => setEditing(true)}>
                  <span className="tx">Sửa tên việc</span>
                </button>
              </li>
              <li>
                <button type="button" className="trow" style={{ minHeight: 52 }} onClick={onSchedule}>
                  <span className="tx">{target.isLinked ? 'Đổi lịch hoặc gỡ khỏi Lịch' : 'Xếp vào Lịch'}</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="trow lte"
                  style={{ minHeight: 52, color: 'var(--late)' }}
                  onClick={() => {
                    deleteGoalTask(goalId, target.msId, target.gtId);
                    onClose();
                  }}
                >
                  <span className="tx">Xóa việc</span>
                </button>
              </li>
            </ul>
          </>
        )}
      </div>
    </Sheet>
  );
}
