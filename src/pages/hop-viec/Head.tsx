import { useEffect, useRef } from 'react';
import { Tabs } from '../../ui/Tabs';
import { AVAIL_STEPS, isGentle, nextAvail, staleTasks } from '../../lib/hopViec';
import { fmtDurationShort, fmtDuration } from '../../lib/time';
import { useStore } from '../../store/store';
import { HI } from './icons';
import { MoreMenu, type MenuItem } from './Menu';
import { NetStrip } from './NetStrip';
import type { Hop, Xem } from './useHop';

const fits = (h: Hop, m: number) => h.pending.filter((t) => t.duration <= m).length;

const RANH: Record<number, string> = { 15: '15 phút', 30: '30 phút', 60: '1 giờ' };

/** Một hàng chữ có nhãn "Mình rảnh": 15 phút, 30 phút, 1 giờ (kèm số việc vừa) | Việc nhẹ (kèm số). */
export function Dial({ h, onLabel }: { h: Hop; onLabel?: () => void }) {
  const { filter, patchFilter, filtered, hasFilter, today, now } = h;
  if (!h.pending.length) return null;
  const next = nextAvail(filter.avail);
  const gentleN = h.pending.filter((t) => isGentle(t, today, now)).length;
  const label = h.data.labels.find((l) => l.id === filter.label)?.name;
  return (
    <div className="hv-dial">
      <div className="hv-ranh" role="group" aria-label="Lọc theo thời gian đang rảnh">
        <span className="hv-ranh-lead" title="Mình rảnh bao lâu">
          <HI name="clock" size={18} />
          <span>Mình rảnh</span>
        </span>
        {AVAIL_STEPS.map((m) => {
          const n = fits(h, m);
          return (
            <button key={m} type="button" aria-pressed={filter.avail === m} disabled={!n && filter.avail !== m} aria-label={`Rảnh ${RANH[m]}, ${n} việc vừa`} onClick={() => patchFilter({ avail: filter.avail === m ? null : m })}>
              {RANH[m]}
              <small>{n}</small>
            </button>
          );
        })}
        <i className="hv-ranh-sep" aria-hidden="true" />
        <button type="button" aria-pressed={filter.gentle} disabled={!gentleN && !filter.gentle} title="Không gấp, chưa tới hạn, tối đa 30 phút" onClick={() => patchFilter({ gentle: !filter.gentle })}>
          Việc nhẹ
          <small>{gentleN}</small>
        </button>
        {onLabel && (
          <>
            <i className="hv-ranh-sep" aria-hidden="true" />
            <button type="button" className="hv-ranh-lab" aria-pressed={Boolean(filter.label)} onClick={onLabel}>
              <HI name="tag" size={18} />
              {label ?? 'Nhãn'}
            </button>
          </>
        )}
      </div>
      {hasFilter && (
        <p className="hv-fline" role="status">
          <span>
            {filtered.length} việc{filter.avail ? ` làm xong trong ${fmtDuration(filter.avail)}` : filter.gentle ? ' nhẹ' : ''}
            {filter.avail && filter.gentle ? ' · nhẹ' : ''}
            {label ? ` · ${label}` : ''}
          </span>
          {!filtered.length && next && (
            <button type="button" onClick={() => patchFilter({ avail: next })}>
              Thử {fmtDuration(next)}
            </button>
          )}
          <button type="button" onClick={h.clearFilter}>
            Bỏ lọc
          </button>
        </p>
      )}
    </div>
  );
}

interface Props {
  h: Hop;
  onManage: () => void;
  /** điện thoại: nút Nhãn nằm chung hàng chip lọc */
  onLabel?: () => void;
}

export function Head({ h, onManage, onLabel }: Props) {
  const { xem, mobile, view, setView } = h;
  const searchRef = useRef<HTMLInputElement>(null);
  const undo = useStore((s) => s.undo);
  const canUndo = useStore((s) => s.history.length > 0);
  useEffect(() => {
    if (h.qOpen) searchRef.current?.focus();
  }, [h.qOpen]);

  const summary =
    xem === 'de-sau'
      ? h.laterCount
        ? `${h.laterCount} việc để sau`
        : 'Chưa có việc để sau'
      : xem === 'da-xong'
        ? h.doneShown
          ? `${h.doneShown} việc đã xong · ${5 + h.doneExtra * 30} ngày gần nhất`
          : 'Chưa xong việc nào'
        : null;

  const items: MenuItem[] = [];
  const stale = xem === 'cho' ? staleTasks(h.pending, h.today).length : 0;
  if (xem === 'cho' && mobile && stale > 0 && view !== 'don') {
    items.push({ label: `Dọn ${stale} việc chưa đụng`, onClick: () => setView('don') });
  }
  if (xem === 'cho') {
    if (mobile) {
      items.push({ label: 'Danh sách', onClick: () => setView('list'), pressed: view !== 'don' }, { label: 'Từng việc', onClick: () => setView('don'), pressed: view === 'don', disabled: !h.pending.length });
    }
    items.push({ label: h.isSelecting ? 'Thôi chọn nhiều' : 'Chọn nhiều', onClick: () => (h.isSelecting ? h.clearSel() : h.setSelecting(true)), disabled: !h.pending.length || view === 'don' });
  }
  items.push({ label: 'Quản lý nhãn', onClick: onManage });
  items.push({ label: 'Nhịp xếp giúp', onClick: h.askPlan, disabled: !h.pending.length, sep: true });
  if (mobile) items.push({ label: 'Hoàn tác', onClick: undo, disabled: !canUndo });

  return (
    <header className="hv-head">
      <div className="hv-ttl">
        <h1>Hộp việc</h1>
        {summary && <p className="hv-sum">{summary}</p>}
        <NetStrip />
      </div>
      <div className="hv-tabrow">
        <Tabs<Xem>
          aria-label="Chế độ xem Hộp việc"
          value={xem}
          onChange={h.setXem}
          items={[
            { key: 'cho', label: 'Đang chờ', count: h.pending.length },
            { key: 'de-sau', label: 'Để sau', count: h.laterCount },
            { key: 'da-xong', label: 'Đã xong', count: h.doneCount },
          ]}
        />
        {xem !== 'cho' && (
          <div className={'hv-find' + (h.qOpen ? ' open' : '')}>
            <button type="button" className="hv-ibtn" aria-label="Tìm việc" aria-expanded={h.qOpen} onClick={() => (h.qOpen ? searchRef.current?.focus() : h.setQOpen(true))}>
              <HI name="search" size={20} />
            </button>
            {h.qOpen && (
              <>
                <input
                  ref={searchRef}
                  type="search"
                  className="hv-q"
                  value={h.q}
                  placeholder={xem === 'de-sau' ? 'Tìm trong Để sau…' : 'Tìm trong Đã xong…'}
                  aria-label="Tìm việc trong danh sách"
                  autoComplete="off"
                  onChange={(e) => h.setQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      h.setQ('');
                      h.setQOpen(false);
                    }
                  }}
                />
                <button type="button" className="hv-ibtn" aria-label="Đóng tìm kiếm" title="Đóng (Esc)" onClick={() => { h.setQ(''); h.setQOpen(false); }}>
                  <HI name="x" size={18} />
                </button>
              </>
            )}
          </div>
        )}
      {xem === 'cho' && (
      <div className="hv-tools">
        {xem === 'cho' && !mobile && (
          <div role="group" aria-label="Cách xem" className="hv-views">
            {([['list', 'list', 'Danh sách'], ['board', 'board', 'Bảng']] as const).map(([k, ic, name]) => (
              <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)}>
                <HI name={ic} size={16} />
                {name}
              </button>
            ))}
            <button type="button" aria-pressed={view === 'don'} disabled={!h.pending.length} onClick={() => setView('don')}>
              <HI name="cards" size={16} />
              Dọn
            </button>
          </div>
        )}
        <MoreMenu
          items={items}
          dot={mobile && stale > 0}
          label={mobile && stale > 0 ? `Thêm thao tác cho Hộp việc, có ${stale} việc chưa đụng hơn một tuần` : 'Thêm thao tác cho Hộp việc'}
        />
      </div>
      )}
      </div>
      {xem === 'cho' && view !== 'don' && <Dial h={h} onLabel={mobile && h.pending.length > 0 ? onLabel : undefined} />}
    </header>
  );
}
