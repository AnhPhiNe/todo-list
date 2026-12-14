import { memo } from 'react';
import { CAP } from '../../lib/calendar';
import { dayLoad } from '../../lib/lichModel';
import { fmtClock, fromIso, type IsoDate } from '../../lib/time';
import { Plant } from './Plant';
import type { Lich } from './useLich';

const HEAD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

function MonthGridBase({ L }: { L: Lich; liftId: string | null; over: IsoDate | null }) {
  const { monthDays, evsOn, labelOf, td, now, mobile, api, begin, movedRef, tasksById } = L;
  if (!monthDays) return null;
  const month = monthDays.month;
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
              className={'mCell' + (dm.getMonth() + 1 !== month ? ' out' : '') + (d === td ? ' isToday' : '') + (over ? ' over' : '') + (L.pv?.k === 'mo' && L.pv.date === d ? ' dropHere' : '')}
              aria-label={`Mở ngày ${dm.getDate()} tháng ${dm.getMonth() + 1}, ${list.length} việc${over ? ', quá sức' : ''}${d === td ? ', hôm nay' : ''}`}
              onClick={() => {
                if (movedRef.current) return;
                api.goDay(d, 'd');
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
      <p className="mNote">Cây lớn dần theo số việc đã xong trong ngày. Vạch dưới mỗi ô là mực nước so với sức chứa 8 giờ.</p>
    </div>
  );
}

export const MonthGrid = memo(MonthGridBase, (p, n) => {
  const a = p.L;
  const b = n.L;
  return p.liftId === n.liftId && p.over === n.over && a.monthDays === b.monthDays && a.evsOn === b.evsOn && a.td === b.td && a.now === b.now && a.mobile === b.mobile && a.labelOf === b.labelOf;
});
