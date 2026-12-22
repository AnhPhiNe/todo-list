import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { TimeInput } from '../../components/DateTimeFields';
import { addDays, fmtClock, type IsoDate } from '../../lib/time';

/** Thứ của ngày chọn — ô ngày đã hiện số, nên bên cạnh chỉ cần cho biết là thứ mấy. */
const THU = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const weekdayOf = (d: IsoDate) => THU[new Date(d + 'T12:00:00').getDay()];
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

const parseClockInput = (hhmm: string): number | undefined => {
  if (!hhmm) return undefined;
  const [h, m] = hhmm.split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : undefined;
};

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

/** Xếp một việc của mục tiêu vào Lịch: ngày (hôm nay / mai / chọn), giờ bắt đầu (không bắt buộc), thời lượng; gỡ khỏi Lịch nếu đã xếp. */
export function SchedSheet({ goalId, target, td, onClose }: { goalId: string; target: TaskTarget; td: IsoDate; onClose: () => void }) {
  const tomorrow = addDays(td, 1);
  const [date, setDate] = useState<IsoDate>(target.date);
  const [pickDay, setPickDay] = useState(target.date !== td && target.date !== tomorrow);
  const [time, setTime] = useState(target.start !== undefined ? fmtClock(target.start) : '');
  const [dur, setDur] = useState<number>(target.duration ?? 30);
  const start = parseClockInput(time);
  const dayKey = pickDay ? 'pick' : date === td ? 'td' : 'tm';
  const save = () => {
    if (!date || !dur) return;
    scheduleGoalTask(goalId, target.msId, target.gtId, date, start, dur);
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
          <button type="button" className="btn" disabled={!date || !dur} onClick={save}>
            {start !== undefined ? `Xếp lúc ${fmtClock(start)}` : 'Xếp lịch'}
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
        <Fld label="Ngày">
          <div className="sgm full" role="group" aria-label="Ngày">
            <button type="button" aria-pressed={dayKey === 'td'} onClick={() => (setPickDay(false), setDate(td))}>
              Hôm nay
            </button>
            <button type="button" aria-pressed={dayKey === 'tm'} onClick={() => (setPickDay(false), setDate(tomorrow))}>
              Ngày mai
            </button>
            <button type="button" aria-pressed={dayKey === 'pick'} onClick={() => setPickDay(true)}>
              Chọn ngày
            </button>
          </div>
          {pickDay && (
            <div className="inpRow" style={{ marginTop: 10 }}>
              <input type="date" lang="vi" className="inp" style={{ width: '11em' }} value={date} onChange={(e) => setDate(e.target.value)} aria-label="Chọn ngày làm" />
              <span className="lnote">{date ? weekdayOf(date) : ''}</span>
            </div>
          )}
        </Fld>
        <Fld label="Giờ bắt đầu" optional>
          <div className="inpRow">
            <TimeInput className="inp t" value={time} onChange={setTime} placeholder="--:--" aria-label="Giờ bắt đầu (không bắt buộc)" />
            {start !== undefined && <span className="lnote num">đến {fmtClock(start + dur)}</span>}
          </div>
        </Fld>
        <Fld label="Thời lượng">
          <DurRow value={dur} onChange={(m) => m && setDur(m)} />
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
