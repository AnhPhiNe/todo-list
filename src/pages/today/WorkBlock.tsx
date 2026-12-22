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
  /** Khép lại hôm nay (từ màn "Xong hết việc") */
  close: () => void;
  /** Xem/sang ngày mai trong Lịch */
  tomorrow: () => void;
  /** chạm một hạt giống ở màn trống: thêm việc ngay (có Hoàn tác) */
  seed: (text: string) => void;
  /** xếp các việc chưa có giờ vào chỗ trống hôm nay */
  planToday: () => void;
}

const KHUYA_ROWS = 3;
const SEEDS = ['Ôn TOEIC 19h30 45 phút', 'Đi bộ 18h30 30 phút', 'Đọc sách 21h 20 phút'];
/** Hạt giống của màn trống: chạm là thêm việc vào hôm nay. */
export const EMPTY_SEEDS = ['Học 20 từ vựng 20 phút', 'Đi bộ 15 phút', 'Gửi email cho thầy về đề cương'];


/** Dòng nhỏ trên tên việc: "19:15, còn 32 phút", "Đến 14:45, còn 24 phút". */
function whenOf(t: DayTask, m: TodayModel): string {
  if (m.session) return 'Đang tập trung';
  if (t.start === undefined) return 'Hôm nay, chưa có giờ';
  if (isLive(t, m.now)) return `Đến ${fmtClock(t.start + t.duration)}, còn ${fmtHm(t.start + t.duration - m.now)}`;
  if (t.start > m.now) return `${fmtClock(t.start)}, còn ${fmtHm(t.start - m.now)}`;
  return `Đã lỡ lúc ${fmtClock(t.start)}`;
}

/** Màn trống: viết một việc rồi thả xuống hồ; bên dưới là vài gợi ý, chạm là thêm ngay. */
function ThaDauTien({ onAdd }: { onAdd: (text: string) => void }) {
  const [text, setText] = useState('');
  return (
    <>
      <form
        className="hn-tha"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          onAdd(text.trim());
          setText('');
        }}
      >
        <input aria-label="Việc đầu tiên" placeholder="Gọi điện cho mẹ" maxLength={120} value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="submit">Thả xuống hồ</Button>
      </form>
      <ul className="hn-goiy" aria-label="Gợi ý">
        {EMPTY_SEEDS.map((x) => (
          <li key={x}>
            <button type="button" onClick={() => onAdd(x)}>
              {x}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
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
export function WorkBlock({ m, a, doneRef, mobile = false, closed = false, inboxN = 0 }: { m: TodayModel; a: WorkActions; doneRef: RefObject<HTMLButtonElement | null>; mobile?: boolean; closed?: boolean; inboxN?: number }) {
  const khepBlock = (
    <>
      <div className="hn-when">Khép lại hôm nay</div>
      <h3 className="hn-title hn-title--one">{m.doneCount ? `Hôm nay bạn thả ${m.doneCount}\u00a0việc xuống hồ.` : 'Hôm nay hồ lặng. Mai mình thả bông đầu tiên.'}</h3>
      <div className="hn-actions">
        <Button onClick={a.tomorrow}>
          Sang ngày mai
          <Icon name="chevR" />
        </Button>
        <button type="button" className="hn-text" onClick={() => a.go('/nhat-ky')}>
          Viết vài dòng
        </button>
      </div>
    </>
  );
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
          {mobile ? (
            <button type="button" className="hn-when hn-when--link" aria-label={`Xem cả ${rest.length} việc còn lại`} onClick={() => a.openList('open')}>
              Khép lại hôm nay · xem {rest.length} việc
              <Icon name="chevR" />
            </button>
          ) : (
            <div className="hn-when">Khép lại hôm nay{m.doneCount ? ` · đã xong ${m.doneCount} việc` : ''}</div>
          )}
          <h3 className="hn-title">Dời {rest.length} việc sang mai?</h3>
          {mobile ? null : (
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
        khepBlock
      );
    }
    case 'qua-tai': {
      const gaps = m.load.open.slice(1).filter((x, i) => (x.start as number) - ((m.load.open[i].start as number) + m.load.open[i].duration) >= 15).length;
      return (
        <>
          <div className="hn-when heavy">{gaps ? `Chỉ ${gaps} khoảng nghỉ` : 'Gần như không có chỗ nghỉ'}</div>
          <h3 className="hn-title">{fmtHm(m.load.min)} việc</h3>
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
            <button type="button" ref={doneRef} className="hn-text hn-done" data-tour="done" onClick={(e) => a.done(c.id, e.currentTarget)}>
              Đã xong
            </button>
          </div>
        </>
      ) : null;
    case 'trong':
      return inboxN > 0 ? (
        <>
          <h3 className="hn-title">{inboxN} việc chưa có giờ.</h3>
          <p className="hn-lead">Nhịp xếp vào chỗ trống, bạn chỉnh lại sau.</p>
          <div className="hn-actions">
            <Button icon="cal" onClick={a.planToday}>
              Xếp vào hôm nay
            </Button>
          </div>
        </>
      ) : (
        <>
          <ThaDauTien onAdd={a.seed} />
          <button type="button" className="hn-text hn-free" onClick={() => a.focus(null)}>
            Tập trung tự do
          </button>
        </>
      );
    case 'xong':
      return closed ? (
        khepBlock
      ) : (
        <>
          <div className="hn-when">{m.doneCount}/{m.total} việc đã xong</div>
          <h3 className="hn-title">Bạn đã thả hết xuống hồ.</h3>
          <div className="hn-actions hn-end">
            <Button icon="moon" onClick={a.close}>
              Khép lại hôm nay
            </Button>
            <button type="button" className="hn-text" onClick={a.tomorrow}>
              Xem ngày mai
              <Icon name="chevR" />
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
      // việc đang tới giờ thì mời tập trung; việc chưa tới giờ mà mở ra thì thường là để đánh dấu xong
      const vao = Boolean(m.session) || isLive(c, m.now);
      const focus = (
        <Button key="f" variant={vao ? undefined : 'text'} className={vao ? undefined : 'hn-text'} data-tour="tap-trung" onClick={() => a.focus(c)}>
          {m.session ? 'Về phiên' : 'Tập trung'}
        </Button>
      );
      const done = (
        <Button key="d" ref={doneRef} variant={vao ? 'text' : undefined} className={'hn-done' + (vao ? ' hn-text' : '')} data-tour="done" onClick={(e) => a.done(c.id, e.currentTarget)}>
          Xong
        </Button>
      );
      return (
        <>
          <div className={'hn-when' + (isLate(c, m.now) ? ' late' : '')}>{whenOf(c, m)}</div>
          {title(c)}
          <div className="hn-actions">{vao ? [focus, done] : [done, focus]}</div>
        </>
      );
    }
  }
}
