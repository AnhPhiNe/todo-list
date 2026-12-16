import { memo, useEffect, useRef, useState } from 'react';
import { CAP } from '../../lib/calendar';
import { dayLoad } from '../../lib/lichModel';
import { fmtClock, fromIso, WEEKDAY_LONG, weekday, type IsoDate } from '../../lib/time';
import { Plant } from './Plant';
import type { Lich } from './useLich';

const HEAD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

const cap = (s: string) => s.replace(/(^|\s)(\S)/g, (_m, a: string, b: string) => a + b.toUpperCase());
const DOUBLE_MS = 400;

function MonthGridBase({ L }: { L: Lich; liftId: string | null; over: IsoDate | null }) {
  const { monthDays, evsOn, labelOf, td, now, mobile, api, begin, movedRef, tasksById } = L;
  const monthKey = monthDays ? monthDays.days[10].slice(0, 7) : '';
  /** ngày đang chọn: mặc định hôm nay nếu nằm trong tháng, không thì chưa chọn */
  // chỉ điện thoại: chạm ngày để xem tóm tắt; máy tính giữ như cũ (chạm mở ngày, ô hiện sẵn việc)
  const [sel, setSel] = useState<IsoDate | null>(() => (mobile && td.slice(0, 7) === monthKey ? td : null));
  const lastTap = useRef<{ d: IsoDate; t: number }>({ d: '', t: 0 });
  useEffect(() => {
    if (!mobile) return setSel(null);
    setSel((cur) => (cur && cur.slice(0, 7) === monthKey ? cur : td.slice(0, 7) === monthKey ? td : null));
  }, [monthKey, td, mobile]);
  if (!monthDays) return null;
  const month = monthDays.month;
  const pick = (d: IsoDate) => {
    setSel(d);
    api.setSelDay(d);
  };
  const selList = sel ? [...evsOn(sel)].sort((a, b) => a.start - b.start) : [];
  const SHOW = 4;
  return (
    <div className="gm" data-testid="month">
      <div className="mHead">
        {HEAD.map((x) => (
          <span key={x}>{x}</span>
        ))}
      </div>
      <div className="mGrid">
        {monthDays.days.map((d) => {
          const list = evsOn(d);
          const done = list.filter((e) => e.done).length;
          const load = dayLoad(list, d, td, now);
          const over = load > CAP;
          const dm = fromIso(d);
          const shown = mobile ? 0 : 3;
          return (
            <button
              key={d}
              type="button"
              data-goday={d}
              className={'mCell' + (dm.getMonth() + 1 !== month ? ' out' : '') + (d === td ? ' isToday' : '') + (over ? ' over' : '') + (L.pv?.k === 'mo' && L.pv.date === d ? ' dropHere' : '') + (d === sel ? ' sel' : '')}
              aria-label={`${mobile ? 'Ngày' : 'Mở ngày'} ${dm.getDate()} tháng ${dm.getMonth() + 1}, ${list.length} việc${over ? ', quá sức' : ''}${d === td ? ', hôm nay' : ''}`}
              aria-pressed={mobile ? d === sel : undefined}
              onFocus={() => {
                if (mobile && d !== sel && !movedRef.current) setSel(d);
              }}
              onClick={(e) => {
                if (movedRef.current) return;
                if (!mobile) return api.goDay(d, 'd');
                // Enter/Space trên ô đang focus: mở thẳng ngày
                if (e.detail === 0) return api.goDay(d, 'd');
                const t = Date.now();
                // bấm đúp (hoặc chạm hai lần): mở thẳng ngày
                if (lastTap.current.d === d && t - lastTap.current.t < DOUBLE_MS) {
                  lastTap.current = { d: '', t: 0 };
                  return api.goDay(d, 'd');
                }
                lastTap.current = { d, t };
                pick(d);
              }}
            >
              <span className="mNum">{dm.getDate()}</span>
              <Plant done={done} total={list.length} />
              <span className="mList">
                {list.slice(0, shown).map((e) => {
                  const t = tasksById.get(e.id);
                  return (
                    <i
                      key={e.id}
                      data-id={e.id}
                      style={{ ['--c' as string]: labelOf(e.labelId).color }}
                      className={e.done ? 'done' : L.isMissedEv(e) ? 'miss' : ''}
                      onPointerDown={(ev) => {
                        if (e.done || ev.button !== 0 || !t) return;
                        begin(ev, { k: 'mo', id: e.id });
                      }}
                    >
                      {fmtClock(e.start)} {e.title}
                    </i>
                  );
                })}
                {list.length > shown && <i className="more">{mobile ? `${list.length} việc` : `+${list.length - shown} việc`}</i>}
              </span>
              {load > 0 && <span className="mLoad" style={{ ['--p' as string]: `${Math.min(100, (load / CAP) * 100).toFixed(0)}%` }} />}
            </button>
          );
        })}
      </div>
      {sel ? (
        <section className="mSum" aria-label={`Việc ngày ${Number(sel.slice(8))} tháng ${Number(sel.slice(5, 7))}`}>
          <div className="mSumHead">
            <h3>
              {cap(WEEKDAY_LONG[weekday(sel)])} {Number(sel.slice(8))}/{Number(sel.slice(5, 7))} · {selList.length} việc
            </h3>
            <button type="button" className="mSumLink" onClick={() => api.goDay(sel, 'd')}>
              Mở ngày ›
            </button>
          </div>
          {selList.length === 0 ? (
            <p className="mSumEmpty">
              Chưa có việc ·{' '}
              <button type="button" className="mSumLink" onClick={() => api.openAddFree(sel)}>
                Thêm việc
              </button>
            </p>
          ) : (
            <ul className="mSumList">
              {selList.slice(0, SHOW).map((e) => (
                <li key={e.id} className={e.done ? 'done' : L.isMissedEv(e) ? 'miss' : undefined}>
                  <time>{fmtClock(e.start)}</time>
                  <i style={{ ['--c' as string]: labelOf(e.labelId).color }} aria-hidden="true" />
                  <span>{e.title}</span>
                </li>
              ))}
              {selList.length > SHOW && <li className="more">+ {selList.length - SHOW} việc nữa</li>}
            </ul>
          )}
        </section>
      ) : mobile ? (
        <p className="mNote">Chạm một ngày để xem việc.</p>
      ) : (
        <p className="mNote">Cây lớn dần theo số việc đã xong trong ngày. Vạch dưới mỗi ô là mực nước so với sức chứa 8 giờ.</p>
      )}
    </div>
  );
}

export const MonthGrid = memo(MonthGridBase, (p, n) => {
  const a = p.L;
  const b = n.L;
  return p.liftId === n.liftId && p.over === n.over && a.monthDays === b.monthDays && a.evsOn === b.evsOn && a.td === b.td && a.now === b.now && a.mobile === b.mobile && a.labelOf === b.labelOf;
});
