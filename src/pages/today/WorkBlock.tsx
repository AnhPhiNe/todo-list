import { useState, type RefObject } from 'react';
import { Button } from '../../ui';
import { Icon } from '../../components/Icon';
import { parseQuickAdd } from '../../lib/quickadd';
import { fmtClock } from '../../lib/time';
import { fmtHm, isLate, isLive, type DayTask } from '../../lib/todayState';
import { useStore } from '../../store/store';
import type { TodayModel } from './useToday';
import type { DayFilter } from './TodaySheets';

export interface WorkActions {
  focus: (t: { title: string } | null) => void;
  done: (id: string, from: Element | null) => void;
  edit: (id: string) => void;
  pin: (id: string) => void;
  openList: (filter?: DayFilter) => void;
  lighten: () => void;
  keepPlan: () => void;
  replan: () => void;
  add: () => void;
  moveTomorrow: (ids: string[]) => void;
  go: (path: string) => void;
  ngam: () => void;
  openScenes: () => void;
}

const KHUYA_ROWS = 3;
const SEEDS = ['Ôn TOEIC 19h30 45 phút', 'Đi bộ 18h30 30 phút', 'Đọc sách 21h 20 phút'];

/** Điện thoại, Khép lại: một dòng mờ tóm tắt việc còn lại, "A, B và 3 việc nữa". */
function leftSummary(names: string[]): string {
  if (names.length <= 2) return names.join(' và ');
  return `${names.slice(0, 2).join(', ')} và ${names.length - 2} việc nữa`;
}

/** "Đang diễn ra · 17:30 – 18:30" */
function whenOf(t: DayTask, m: TodayModel): string {
  if (t.start === undefined) return 'Hôm nay · chưa có giờ';
  const span = `${fmtClock(t.start)} – ${fmtClock(t.start + t.duration)}`;
  const lead = m.session ? 'Đang tập trung' : isLive(t, m.now) ? 'Đang diễn ra' : t.start > m.now ? 'Sắp tới' : 'Đã qua giờ';
  return `${lead} · ${span}`;
}

/** Ô nhập việc đầu tiên: gõ tự nhiên, Nhịp hiểu giờ và thời lượng. */
function FirstAdd({ today, now }: { today: string; now: number }) {
  const labels = useStore((s) => s.data.labels);
  const addQuickTask = useStore((s) => s.addQuickTask);
  const [text, setText] = useState('');
  const t = text.trim();
  const r = t ? parseQuickAdd(t, { today, labels, now }) : null;
  const d = r?.duration ?? 30;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!r || !r.title) return;
    if (addQuickTask(r)) setText('');
  };
  return (
    <>
      <form className="hn-first" onSubmit={submit} autoComplete="off">
        <input aria-label="Việc đầu tiên" placeholder="Ví dụ: Ôn TOEIC 19h30 45 phút" maxLength={120} value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" icon="plus">
          Thêm
        </Button>
      </form>
      <p className="hn-hint" aria-live="polite">
        {r ? (
          <>
            <b>{r.title || t}</b> · {r.start !== undefined ? `${r.date === today ? 'hôm nay ' : ''}${fmtClock(r.start)}–${fmtClock(r.start + d)}` : 'chưa có giờ, sẽ vào Hộp việc'} · {d} phút
          </>
        ) : (
          'Gõ tự nhiên, Nhịp tự hiểu giờ và thời lượng.'
        )}
      </p>
      <div className="hn-seeds">
        {SEEDS.map((s) => (
          <button key={s} type="button" onClick={() => setText(s)}>
            {s}
          </button>
        ))}
      </div>
    </>
  );
}

/** Khối việc chính: 9 trạng thái + "việc đầu tiên", chọn bởi stateOf (lib/todayState). */
export function WorkBlock({ m, a, doneRef, mobile = false }: { m: TodayModel; a: WorkActions; doneRef: RefObject<HTMLButtonElement | null>; mobile?: boolean }) {
  const c = m.chosen;
  const more = (id: string) => (
    <button type="button" className="hn-pen" aria-label="Sửa việc" title="Sửa việc" onClick={() => a.edit(id)}>
      <Icon name="pen" />
    </button>
  );
  const title = (t: DayTask) => (
    <h3 className="hn-title">
      <button type="button" className="hn-title-b" onClick={() => a.edit(t.id)} aria-label={`Sửa việc ${t.title}`}>
        {t.title}
      </button>
      {more(t.id)}
    </h3>
  );

  switch (m.key) {
    case 'lan-dau':
      return (
        <>
          <div className="hn-when">Bắt đầu trong một phút</div>
          <h3 className="hn-title">Hôm nay bạn muốn làm gì?</h3>
          <FirstAdd today={m.today} now={m.now} />
        </>
      );
    case 'viec-dau':
      return (
        <>
          <div className="hn-when">Việc đầu tiên · chưa xếp giờ</div>
          <h3 className="hn-title">{m.firstTask?.title}</h3>
          <div className="hn-actions">
            <Button icon="cal" data-tour="xep-gio" onClick={() => a.go('/lich')}>
              Xếp giờ
            </Button>
            <button type="button" className="hn-text" onClick={() => a.focus(m.firstTask)}>
              Tập trung
            </button>
          </div>
        </>
      );
    case 'trung-gio':
      return (
        <>
          <div className="hn-when">{m.live.length} việc cùng giờ</div>
          <h3 className="hn-title">Bạn muốn làm việc nào?</h3>
          <div className="hn-clash">
            {m.live.slice(0, 2).map((t) => (
              <button key={t.id} type="button" onClick={() => a.pin(t.id)}>
                <time>{fmtClock(t.start as number)}</time>
                <span>{t.title}</span>
                <Icon name="chevR" />
              </button>
            ))}
          </div>
        </>
      );
    case 'khuya': {
      const rest = m.tasks.filter((t) => t.status === 'scheduled');
      // mỗi việc một dòng, chỉ 3 việc đầu; phần còn lại mở danh sách đầy đủ (bộ lọc Chưa xong)
      const shown = rest.slice(0, KHUYA_ROWS);
      return rest.length ? (
        <>
          <div className="hn-when">Khép lại hôm nay{!mobile && m.doneCount ? ` · đã xong ${m.doneCount} việc` : ''}</div>
          <h3 className="hn-title">Dời {rest.length} việc sang mai?</h3>
          {mobile ? (
            <button type="button" className="hn-lsum" onClick={() => a.openList('open')}>
              <span>{leftSummary(rest.map((t) => t.title))}</span>
              <Icon name="chevR" />
            </button>
          ) : (
            <>
              <ul className="hn-left hn-left--m">
                {shown.map((t) => (
                  <li key={t.id}>
                    <button type="button" className="hn-tickoff" onClick={() => a.done(t.id, null)} aria-label={`Thật ra đã xong: ${t.title}`} title="Thật ra đã xong" />
                    <time>{t.start !== undefined ? fmtClock(t.start) : '--:--'}</time>
                    <span>{t.title}</span>
                  </li>
                ))}
              </ul>
              {rest.length > shown.length && (
                <button type="button" className="hn-more" onClick={() => a.openList('open')}>
                  <span>
                    Và {rest.length - shown.length} việc nữa · xem cả {rest.length}
                  </span>
                </button>
              )}
            </>
          )}
          <div className="hn-actions">
            <Button icon="moon" onClick={() => a.moveTomorrow(rest.map((t) => t.id))}>
              Dời {rest.length} việc sang mai
            </Button>
            <button type="button" className="hn-text hn-text--u" onClick={() => a.go('/nhat-ky')}>
              {!mobile && <Icon name="book" />}
              Viết vài dòng
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="hn-when">Ngủ ngon nhé</div>
          <h3 className="hn-title">Hôm nay khép lại rồi.</h3>
          <div className="hn-actions">
            <Button icon="book" onClick={() => a.go('/nhat-ky')}>
              Viết vài dòng
            </Button>
            <button type="button" className="hn-text" onClick={a.ngam}>
              <Icon name="eye" />
              Ngắm cảnh
            </button>
          </div>
        </>
      );
    }
    case 'qua-tai': {
      const first = m.load.open[0];
      const gaps = m.load.open.slice(1).filter((x, i) => (x.start as number) - ((m.load.open[i].start as number) + m.load.open[i].duration) >= 15).length;
      return (
        <>
          <div className="hn-when heavy">Hôm nay hơi dày</div>
          <h3 className="hn-title">
            {fmtHm(m.load.min)} việc, {gaps ? `chỉ ${gaps} khoảng nghỉ` : 'gần như không có chỗ nghỉ'}.
          </h3>
          <p className={'hn-lead' + (mobile ? ' hn-lead--1' : '')}>
            {mobile ? `Việc đầu lúc ${fmtClock(first.start as number)} · dời bớt từ sáng cho nhẹ.` : `Việc đầu tiên lúc ${fmtClock(first.start as number)}. Dời bớt từ sáng sẽ nhẹ nhàng hơn là đến tối mới thấy lỡ.`}
          </p>
          <div className="hn-actions">
            <Button icon="spark" onClick={a.lighten}>
              Gợi ý dời bớt
            </Button>
            <button type="button" className="hn-text" onClick={a.keepPlan}>
              Giữ nguyên
            </button>
          </div>
        </>
      );
    }
    case 'tre':
      return c ? (
        <>
          <div className="hn-when late">Đã lỡ lúc {fmtClock(c.start as number)}</div>
          <h3 className="hn-title">
            <button type="button" className="hn-title-b" onClick={() => a.edit(c.id)} aria-label={`Sửa việc ${c.title}`}>
              {c.title}
            </button>
          </h3>
          <div className="hn-actions">
            <Button icon="cal" onClick={a.replan}>
              Xếp lại
            </Button>
            <button type="button" className="hn-text" onClick={() => a.focus(c)}>
              Làm ngay
            </button>
          </div>
        </>
      ) : null;
    case 'trong':
      return (
        <>
          <div className="hn-when">Hôm nay chưa có lịch</div>
          <h3 className="hn-title">Mình bắt đầu từ đâu?</h3>
          <div className="hn-actions">
            <Button icon="plus" onClick={a.add}>
              Thêm việc
            </Button>
            <button type="button" className="hn-text" onClick={() => a.focus(null)}>
              Tập trung tự do
            </button>
          </div>
        </>
      );
    case 'xong':
      return (
        <>
          <div className="hn-when">Nhật ký hôm nay</div>
          <h3 className="hn-title">Hôm nay có gì đáng nhớ?</h3>
          <div className="hn-actions">
            <Button icon="book" onClick={() => a.go('/nhat-ky')}>
              Viết vài dòng
            </Button>
            <button type="button" className="hn-text" onClick={a.ngam}>
              Ngắm cảnh
            </button>
          </div>
        </>
      );
    default: {
      // phien, dang-lam, sap-toi: một việc nổi
      if (!c) {
        return (
          <>
            {m.session && <div className="hn-when">Đang tập trung</div>}
            <h3 className="hn-title">{m.session?.title ?? 'Nghỉ một chút nhé.'}</h3>
            <div className="hn-actions">
              {m.session ? (
                <Button icon="focusPlay" onClick={() => a.focus(null)}>
                  Về phiên
                </Button>
              ) : (
                <Button icon="plus" onClick={a.add}>
                  Thêm việc
                </Button>
              )}
            </div>
          </>
        );
      }
      const live = isLive(c, m.now);
      const p = live ? Math.min(100, Math.max(0, ((m.now - (c.start as number)) / c.duration) * 100)) : 0;
      const left = live ? (c.start as number) + c.duration - m.now : 0;
      return (
        <>
          <div className={'hn-when' + (isLate(c, m.now) ? ' late' : '')}>{whenOf(c, m)}</div>
          {live && (
            <div className="hn-left-bar">
              <span className="hn-prog" aria-hidden="true">
                <i style={{ width: `${p.toFixed(1)}%` }} />
              </span>
              <span>còn {fmtHm(left)}</span>
            </div>
          )}
          {title(c)}
          <div className="hn-actions">
            <Button icon="focusPlay" data-tour="tap-trung" onClick={() => a.focus(c)}>
              {m.session ? 'Về phiên' : 'Tập trung'}
            </Button>
            <button ref={doneRef} type="button" className="hn-text hn-done" data-tour="done" onClick={(e) => a.done(c.id, e.currentTarget)}>
              <span className="hn-donechk">
                <Icon name="check" />
              </span>
              Hoàn thành
            </button>
          </div>
        </>
      );
    }
  }
}
