import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { ChonLuc, useLuc } from '../../components/task-form/ChonLuc';
import { useGoogleBusy } from '../../lib/googleCalendar';
import { occupiedOn } from '../../lib/taskEdit';
import { fmtClock, type IsoDate } from '../../lib/time';
import { useClock } from '../../lib/useClock';
import { useStore } from '../../store/store';
import '../../components/task-sheets.css';
import { isRealEnter } from '../../lib/keys';
import { deleteGoalTask, scheduleGoalTask, setGoalTaskDuration, unscheduleGoalTask, updateGoalTask } from '../../store/goals';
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
  /** thời lượng thật: việc đã xếp lấy theo Lịch, chưa xếp lấy số người dùng đặt; không có thì không đoán */
  duration?: number;
}

const DURS = [15, 30, 60, 120] as const;
const durLabel = (m: number) => (m < 60 ? `${m}p` : m % 60 === 0 ? `${m / 60} giờ` : `${Math.floor(m / 60)}g${m % 60}`);

/** Hàng thời lượng: 15p · 30p · 1 giờ · 2 giờ · Khác (Khác mở ô số phút ngay trong hàng). `allowNone`: chạm lại mục đang chọn để bỏ. */
export function DurRow({ value, onChange, allowNone, presets = DURS }: { value: number | undefined; onChange: (m: number | undefined) => void; allowNone?: boolean; presets?: readonly number[] }) {
  const isPreset = value !== undefined && presets.includes(value);
  const [other, setOther] = useState(value !== undefined && !isPreset);
  const pick = (m: number) => {
    setOther(false);
    onChange(allowNone && value === m ? undefined : m);
  };
  return (
    <div className="sgm full durRow" role="group" aria-label="Thời lượng">
      {presets.map((m) => (
        <button key={m} type="button" aria-pressed={!other && value === m} onClick={() => pick(m)}>
          {durLabel(m)}
        </button>
      ))}
      {other ? (
        <label className="durIn" aria-pressed="true">
          <input
            autoFocus
            inputMode="numeric"
            aria-label="Số phút"
            value={value ?? ''}
            onChange={(e) => {
              const n = parseInt(e.target.value.replace(/\D/g, ''), 10);
              onChange(Number.isFinite(n) && n > 0 ? Math.min(n, 720) : undefined);
            }}
          />
          <span>phút</span>
        </label>
      ) : (
        <button type="button" aria-pressed={value !== undefined && !isPreset} onClick={() => setOther(true)}>
          Khác
        </button>
      )}
    </div>
  );
}

/** Xếp một việc của mục tiêu vào Lịch: cùng khuôn chọn lúc với Hộp việc; gỡ khỏi Lịch nếu đã xếp. */
export function SchedSheet({ goalId, target, td, onClose }: { goalId: string; target: TaskTarget; td: IsoDate; onClose: () => void }) {
  const { now } = useClock();
  const tasks = useStore((s) => s.data.tasks);
  const series = useStore((s) => s.data.taskSeries);
  const busy = useGoogleBusy();
  const id = useStore((s) => s.data.goals.find((g) => g.id === goalId)?.milestones.find((m) => m.id === target.msId)?.tasks.find((t) => t.id === target.gtId)?.taskId) ?? '';
  const banNgay = (d: IsoDate) => occupiedOn(id, d, tasks, busy, series);
  const { luc, doi, duoc } = useLuc({ date: target.date < td ? td : target.date, start: target.start, dur: target.duration ?? 30 }, banNgay, td, now);
  const save = (start: number | undefined) => {
    scheduleGoalTask(goalId, target.msId, target.gtId, luc.date, start, luc.dur);
    onClose();
  };
  const xep = () => {
    if (duoc) save(luc.start as number);
  };
  return (
    <Sheet
      open
      title="Xếp vào Lịch"
      mid={460}
      className="ts-m hop"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="ts-go" disabled={!duoc} onClick={xep}>
            Xếp lúc {duoc ? fmtClock(luc.start as number) : '--:--'}
          </button>
          {target.isLinked ? (
            <button
              type="button"
              className="ts-cancel"
              onClick={() => {
                unscheduleGoalTask(goalId, target.msId, target.gtId);
                onClose();
              }}
            >
              Gỡ khỏi Lịch
            </button>
          ) : (
            <button type="button" className="ts-cancel" onClick={() => save(undefined)}>
              Chưa cần giờ
            </button>
          )}
        </>
      }
    >
      <p className="hop-ten">{target.title}</p>
      <ChonLuc td={td} now={now} luc={luc} banNgay={banNgay} onChange={doi} onEnter={xep} />
    </Sheet>
  );
}

/** Menu một việc (gọn một bước): tên sửa ngay tại chỗ, dưới là các thao tác có biểu tượng.
 *  Chân bảng (Lưu, Hủy) chỉ hiện khi tên đã đổi; đóng bằng ✕ vẫn giữ tên mới. */
export function TaskSheet({ goalId, target, onClose, onSchedule, onFocus }: { goalId: string; target: TaskTarget; onClose: () => void; onSchedule: () => void; onFocus?: () => void }) {
  const [title, setTitle] = useState(target.title);
  const [dur, setDur] = useState<number | undefined>(target.duration);
  const changed = title.trim() !== '' && title.trim() !== target.title.trim();
  const saveName = () => {
    if (changed) updateGoalTask(goalId, target.msId, target.gtId, title);
  };
  const close = () => {
    saveName();
    onClose();
  };
  return (
    <Sheet
      open
      title="Sửa việc"
      className="s3-sheet"
      onClose={close}
      footer={
        changed ? (
          <div className="s3 s3f">
            <button type="button" className="btn" onClick={close}>
              Lưu
            </button>
            <button type="button" className="tbtn" onClick={onClose}>
              Hủy
            </button>
          </div>
        ) : undefined
      }
    >
      <div className="s3 tskMenu">
        <input
          className="inp big"
          value={title}
          aria-label="Tên việc"
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => isRealEnter(e) && (e.preventDefault(), close())}
        />
        {target.when && <p className="lnote tskWhen">{target.when}</p>}
        <Fld label="Thời lượng" optional>
          <DurRow presets={[15, 30, 45, 60]} allowNone value={dur} onChange={(m) => (setDur(m), setGoalTaskDuration(goalId, target.msId, target.gtId, m))} />
        </Fld>
        <ul className="tlist tskActs">
          {onFocus && (
            <li>
              <button type="button" className="trow" onClick={() => (saveName(), onFocus())}>
                <Icon name="focusPlay" />
                <span className="tx">Tập trung việc này</span>
                <Icon name="chevR" />
              </button>
            </li>
          )}
          <li>
            <button type="button" className="trow" onClick={() => (saveName(), onSchedule())}>
              <Icon name="cal" />
              <span className="tx">{target.isLinked ? 'Đổi lịch hoặc gỡ khỏi Lịch' : 'Xếp vào Lịch'}</span>
              <Icon name="chevR" />
            </button>
          </li>
          <li>
            <button
              type="button"
              className="trow del"
              onClick={() => {
                deleteGoalTask(goalId, target.msId, target.gtId);
                onClose();
              }}
            >
              <Icon name="trash" />
              <span className="tx">Xóa việc</span>
            </button>
          </li>
        </ul>
      </div>
    </Sheet>
  );
}
