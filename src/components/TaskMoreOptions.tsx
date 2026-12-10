import { useRef, useState } from 'react';
import { fmtRemind } from '../lib/reminders';
import { fmtDateShort } from '../lib/time';
import { DateInput, TimeInput } from './DateTimeFields';
import { Disclosure } from './Disclosure';
import { Icon } from './Icon';
import { PortalMenu } from './PortalMenu';
import { START_OPTIONS } from './ScheduleTimeFields';

interface Props {
  summary: string;
  due: string;
  dueTime: string;
  onDue: (value: string) => void;
  onDueTime: (value: string) => void;
  onDueTimeBlur?: (value: string) => void;
  dueError?: string;
  dueTimeError?: string;
  dueErrorId?: string;
  dueTimeErrorId?: string;
  remind: string;
  remindChoices: number[];
  defaultLeadMinutes: number;
  notifyEnabled: boolean;
  onRemind: (value: string) => void;
  inActiveSeries?: boolean;
  urgent: boolean;
  onUrgent: (checked: boolean) => void;
  showLater?: boolean;
  later?: boolean;
  onLater?: (checked: boolean) => void;
  onStopRepeat?: () => void;
}

const formatRemindLine = (minutes: number, isDefault = false) => {
  const txt = fmtRemind(minutes).toLowerCase();
  const base = minutes === 0 ? 'Nhắc đúng giờ' : `Nhắc ${txt}`;
  return isDefault ? `${base} (mặc định)` : base;
};

/**
 * Phần "Tùy chọn khác" đồng bộ 100% ngôn ngữ Icon-Rail cho cả Thêm lịch mới & Sửa việc:
 * - Nhắc trước: dropdown cổng Portal kính tối (đồng nhất Nhãn & Lặp lại).
 * - Hạn chót: trống = 1 dòng phẳng "Thêm hạn chót"; có ngày = cụm chip [Hạn ...] [+ Giờ hạn / 17:00 ×] kèm nút bỏ đặt ngay sát bên (không phải rê chuột ra mép phải).
 * - Đánh dấu gấp (& Để sau cho việc chưa xếp lịch): hàng công tắc gạt gọn toàn chiều rộng.
 */
export function TaskMoreOptions({
  summary,
  due,
  dueTime,
  onDue,
  onDueTime,
  onDueTimeBlur,
  dueError,
  dueTimeError,
  dueErrorId,
  dueTimeErrorId,
  remind,
  remindChoices,
  defaultLeadMinutes,
  notifyEnabled,
  onRemind,
  inActiveSeries,
  urgent,
  onUrgent,
  showLater,
  later,
  onLater,
  onStopRepeat,
}: Props) {
  const [remindOpen, setRemindOpen] = useState(false);
  const remindTriggerRef = useRef<HTMLButtonElement>(null);

  const remindLabel =
    remind === '' ? formatRemindLine(defaultLeadMinutes, true) : formatRemindLine(Number(remind));

  return (
    <Disclosure title="Tùy chọn khác" summary={summary}>
      <div className="te-gcal-list te-gcal-list--more">
        {/* 1. Nhắc trước */}
        <div className="te-rail-item">
          <button
            ref={remindTriggerRef}
            type="button"
            className={`te-rail-row${remind !== '' ? ' filled' : ''}${remindOpen ? ' open' : ''}`}
            aria-label={`Nhắc trước: ${remindLabel}`}
            aria-haspopup="menu"
            aria-expanded={remindOpen}
            onClick={() => setRemindOpen((v) => !v)}
          >
            <span className="te-rail-row-ic" aria-hidden="true">
              <Icon name="bell" size={15} />
            </span>
            <span className="te-rail-row-main">
              <span className="te-rail-row-txt">{remindLabel}</span>
            </span>
            <span className="te-rail-row-chev" aria-hidden="true">
              <Icon name="chevD" size={14} />
            </span>
          </button>
          <PortalMenu open={remindOpen} anchorRef={remindTriggerRef} onClose={() => setRemindOpen(false)} label="Nhắc trước" minWidth={248}>
            <button
              type="button"
              role="menuitemradio"
              aria-checked={remind === ''}
              className={`te-pop-item${remind === '' ? ' on' : ''}`}
              onClick={() => {
                onRemind('');
                setRemindOpen(false);
              }}
            >
              <span>{formatRemindLine(defaultLeadMinutes, true)}</span>
              {remind === '' && (
                <span className="te-pop-chk" aria-hidden="true">
                  <Icon name="check" size={14} />
                </span>
              )}
            </button>
            {remindChoices.map((m) => {
              const val = String(m);
              const selected = remind === val;
              return (
                <button
                  key={m}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  className={`te-pop-item${selected ? ' on' : ''}`}
                  onClick={() => {
                    onRemind(val);
                    setRemindOpen(false);
                  }}
                >
                  <span>{formatRemindLine(m)}</span>
                  {selected && (
                    <span className="te-pop-chk" aria-hidden="true">
                      <Icon name="check" size={14} />
                    </span>
                  )}
                </button>
              );
            })}
          </PortalMenu>
          {(inActiveSeries || !notifyEnabled) && (
            <small className="te-rail-hint">
              {inActiveSeries ? 'Áp cho mọi buổi của chuỗi lặp. ' : ''}
              {notifyEnabled ? '' : 'Bật Thông báo trong Cài đặt để nhận nhắc.'}
            </small>
          )}
        </div>

        {/* 2. Hạn chót (nút bỏ đặt ngay sát cụm chip ngày/giờ, không phải rê chuột sang mép phải) */}
        <div className="te-rail-item">
          {!due ? (
            <div className="te-rail-row te-due-empty-row">
              <span className="te-rail-row-ic" aria-hidden="true">
                <Icon name="cal" size={15} />
              </span>
              <DateInput
                className="te-due-ghost-inp"
                wrapClassName="te-due-ghost-wrap"
                placeholder="Thêm hạn chót"
                aria-label="Hạn chót"
                aria-invalid={dueError ? true : undefined}
                aria-describedby={dueError ? dueErrorId : undefined}
                value={due}
                onChange={onDue}
              />
            </div>
          ) : (
            <div className="te-rail-static">
              <span className="te-rail-row-ic te-rail-row-ic--gold" aria-hidden="true">
                <Icon name="cal" size={15} />
              </span>
              <div className="te-due-chips">
                <DateInput
                  className="te-due-pill-inp"
                  wrapClassName="te-due-pill-wrap"
                  format={(iso) => `Hạn ${fmtDateShort(iso)}`}
                  aria-label="Hạn chót"
                  aria-invalid={dueError ? true : undefined}
                  aria-describedby={dueError ? dueErrorId : undefined}
                  value={due}
                  onChange={onDue}
                />
                <div className={`te-due-time-pill${dueTime ? ' filled' : ''}`}>
                  <TimeInput
                    className="te-due-time-inp"
                    placeholder="+ Giờ hạn"
                    aria-label="Giờ hạn"
                    aria-invalid={dueTimeError ? true : undefined}
                    aria-describedby={dueTimeError ? dueTimeErrorId : undefined}
                    value={dueTime}
                    options={START_OPTIONS}
                    onChange={onDueTime}
                    onBlur={(e) => onDueTimeBlur?.(e.currentTarget.value)}
                  />
                  {dueTime && (
                    <button
                      type="button"
                      className="te-due-mini-x"
                      aria-label="Bỏ giờ hạn"
                      title="Bỏ giờ hạn"
                      onClick={() => onDueTime('')}
                    >
                      ×
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  className={dueTime ? 'te-due-clear-txt' : 'te-due-clear-ic'}
                  aria-label="Bỏ hạn"
                  title="Bỏ hạn chót"
                  onClick={() => onDue('')}
                >
                  {dueTime ? 'Bỏ hạn' : '×'}
                </button>
              </div>
            </div>
          )}
          {dueError && (
            <p className="te-err te-rail-hint" id={dueErrorId} role="alert">
              {dueError}
            </p>
          )}
          {dueTimeError && (
            <p className="te-err te-rail-hint" id={dueTimeErrorId} role="alert">
              {dueTimeError}
            </p>
          )}
        </div>

        {/* 3. Đánh dấu gấp (công tắc gạt toàn hàng) */}
        <label className={`te-rail-row te-switch-row${urgent ? ' sw-urgent' : ''}`}>
          <input type="checkbox" className="te-sr-chk" checked={urgent} onChange={(e) => onUrgent(e.target.checked)} />
          <span className="te-rail-row-ic" aria-hidden="true">
            <Icon name="flag" size={15} />
          </span>
          <span className="te-rail-row-main">
            <span className="te-rail-row-txt">Đánh dấu gấp</span>
          </span>
          <span className="te-sw-track" aria-hidden="true">
            <span className="te-sw-thumb" />
          </span>
        </label>

        {/* 4. Để sau (chỉ hiện với việc chưa xếp lịch, tự loại trừ với Gấp) */}
        {showLater && onLater && (
          <label className={`te-rail-row te-switch-row${later ? ' sw-later' : ''}`}>
            <input type="checkbox" className="te-sr-chk" checked={Boolean(later)} onChange={(e) => onLater(e.target.checked)} />
            <span className="te-rail-row-ic" aria-hidden="true">
              <Icon name="later" size={15} />
            </span>
            <span className="te-rail-row-main">
              <span className="te-rail-row-txt">Để sau</span>
              <span className="te-rail-row-sub">Chuyển khỏi Hộp việc</span>
            </span>
            <span className="te-sw-track" aria-hidden="true">
              <span className="te-sw-thumb" />
            </span>
          </label>
        )}

        {/* 5. Dừng lặp (chỉ hiện cho buổi thuộc chuỗi lặp đang hoạt động) */}
        {onStopRepeat && (
          <button type="button" className="te-rail-row te-rail-row--danger" onClick={onStopRepeat}>
            <span className="te-rail-row-ic" aria-hidden="true">
              <Icon name="repeat" size={15} />
            </span>
            <span className="te-rail-row-main">
              <span className="te-rail-row-txt">Dừng lặp</span>
            </span>
          </button>
        )}
      </div>
    </Disclosure>
  );
}
