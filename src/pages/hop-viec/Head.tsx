import { useEffect, useRef } from 'react';
import { Tabs } from '../../ui/Tabs';
import { AVAIL_STEPS, nextAvail, summaryLine } from '../../lib/hopViec';
import { fmtDurationShort, fmtDuration } from '../../lib/time';
import { useStore } from '../../store/store';
import { HI } from './icons';
import { MoreMenu, type MenuItem } from './Menu';
import { NetStrip } from './NetStrip';
import type { Hop, Xem } from './useHop';

const fits = (h: Hop, m: number) => h.pending.filter((t) => t.duration <= m).length;

export function Dial({ h }: { h: Hop }) {
  const { filter, patchFilter, filtered, hasFilter } = h;
  if (!h.pending.length) return null;
  const next = nextAvail(filter.avail);
  return (
    <div className="hv-dial">
      <div className="hv-dial-row" role="group" aria-label="Mình đang rảnh bao lâu?">
        <span className="hv-dial-ic" role="img" aria-label="Mình đang rảnh bao lâu?" title="Mình đang rảnh bao lâu?">
          <HI name="clock" size={22} />
        </span>
        {AVAIL_STEPS.map((m) => (
          <button key={m} type="button" className="hv-step" aria-pressed={filter.avail === m} aria-label={`Mình có ${fmtDuration(m)}, ${fits(h, m)} việc vừa`} onClick={() => patchFilter({ avail: filter.avail === m ? null : m })}>
            {fmtDurationShort(m)}
          </button>
        ))}
        <span className="hv-dial-sep" aria-hidden="true" />
        <button type="button" className="hv-gentle" aria-pressed={filter.gentle} onClick={() => patchFilter({ gentle: !filter.gentle })}>
          <HI name="leaf" size={16} />
          Nhẹ nhàng
        </button>
      </div>
      {hasFilter && (
        <p className="hv-fline" role="status">
          <span>
            {filtered.length} việc{filter.avail ? ` vừa ${fmtDuration(filter.avail)}` : ''}
            {filter.gentle ? ' · nhẹ nhàng' : ''}
            {filter.label ? ` · ${h.data.labels.find((l) => l.id === filter.label)?.name ?? ''}` : ''}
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
}

export function Head({ h, onManage }: Props) {
  const { xem, mobile, view, setView } = h;
  const searchRef = useRef<HTMLInputElement>(null);
  const undo = useStore((s) => s.undo);
  const canUndo = useStore((s) => s.history.length > 0);
  useEffect(() => {
    if (h.qOpen) searchRef.current?.focus();
  }, [h.qOpen]);

  const summary =
    xem === 'cho'
      ? summaryLine(h.pending.length, h.totalMin, h.laterCount, fmtDurationShort)
      : xem === 'de-sau'
        ? h.laterCount
          ? `${h.laterCount} việc để sau`
          : 'Chưa có việc để sau'
        : h.doneCount
          ? `${h.doneCount} việc đã xong`
          : 'Chưa xong việc nào';

  const items: MenuItem[] = [];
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
        <p className="hv-sum">{summary}</p>
        <NetStrip />
      </div>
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
        <MoreMenu items={items} label="Thêm thao tác cho Hộp việc" />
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
          <div className="hv-find">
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
      </div>
      {xem === 'cho' && view !== 'don' && <Dial h={h} />}
    </header>
  );
}
