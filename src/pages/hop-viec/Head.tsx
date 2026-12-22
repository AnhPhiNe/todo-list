import { useEffect, useRef, useState } from 'react';
import { Tabs } from '../../ui/Tabs';
import { AVAIL_STEPS, isGentle, staleTasks } from '../../lib/hopViec';
import { fmtDurationShort, fmtDuration } from '../../lib/time';
import { useStore } from '../../store/store';
import { HI } from './icons';
import { MoreMenu, type MenuItem } from './Menu';
import { NetStrip } from './NetStrip';
import type { Hop, Xem } from './useHop';

const fits = (h: Hop, m: number) => h.pending.filter((t) => t.duration <= m).length;

const RANH: Record<number, string> = { 15: '15 phút', 30: '30 phút', 60: '1 giờ' };

/** Một hàng chữ có nhãn "Mình rảnh": 15 phút, 30 phút, 1 giờ (kèm số việc vừa) | Việc nhẹ (kèm số). */
export function Dial({ h, withLabel, arch, lab }: { h: Hop; withLabel?: boolean; arch?: string | null; lab?: [boolean, (v: boolean | ((o: boolean) => boolean)) => void] }) {
  const { filter, patchFilter, filtered, hasFilter, today, now } = h;
  const own = useState(false);
  const [labOpen, setLabOpen] = lab ?? own;
  if (arch == null && !h.pending.length) return null;
  const label = h.data.labels.find((l) => l.id === filter.label)?.name;
  return (
    <div className="hv-dial">
      <div className="hv-ranh" role="group" aria-label={arch != null ? 'Lọc theo nhãn' : 'Lọc theo thời gian đang rảnh'}>
        {arch != null ? (
          <span className="hv-ranh-lead hv-ranh-sum">{arch}</span>
        ) : (
          <span className="hv-ranh-lead" title="Mình rảnh bao lâu">
            <HI name="clock" size={18} />
            <span>Mình rảnh</span>
          </span>
        )}
        {arch == null && AVAIL_STEPS.map((m) => {
          const n = fits(h, m);
          return (
            <button key={m} type="button" aria-pressed={filter.avail === m} disabled={!n && filter.avail !== m} aria-label={`Rảnh ${RANH[m]}, ${n} việc vừa`} onClick={() => patchFilter({ avail: filter.avail === m ? null : m })}>
              {RANH[m]}
              <small>{n}</small>
            </button>
          );
        })}
        {withLabel && (
          <>
            <i className="hv-ranh-sep" aria-hidden="true" />
            <button type="button" className="hv-ranh-lab" aria-pressed={Boolean(filter.label)} aria-expanded={labOpen} aria-controls="hv-lab-pick" onClick={() => setLabOpen((v) => !v)}>
              <HI name="tag" size={18} />
              {label ?? 'Nhãn'}
            </button>
          </>
        )}
      </div>
      {withLabel && labOpen && (
        <div className="hv-labpick" id="hv-lab-pick" role="group" aria-label="Lọc theo nhãn">
          {h.data.labels.map((l) => (
            <button key={l.id} type="button" title={l.name} aria-pressed={filter.label === l.id} style={{ ['--lc' as string]: l.color }} onClick={() => { patchFilter({ label: filter.label === l.id ? null : l.id }); setLabOpen(false); }}>
              <i className="ts-dot" />
              <span>{l.name}</span>
              {filter.label === l.id && (
                <svg className="hv-tick" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 12.5l4.5 4.5L19 7" />
                </svg>
              )}
            </button>
          ))}
        </div>
      )}
      {/* chip đang bật đã cho thấy bộ lọc; chỉ giữ một dòng đọc cho trình đọc màn hình. Bấm lại chip đang bật (hoặc Esc) để bỏ lọc. */}
      <p className="sr-only" role="status">
        {hasFilter
          ? `${filtered.length} việc${filter.avail ? ` làm xong trong ${fmtDuration(filter.avail)}` : filter.gentle ? ' nhẹ' : ''}${filter.avail && filter.gentle ? ' · nhẹ' : ''}${label ? ` · ${label}` : ''}`
          : ''}
      </p>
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
  /* điện thoại (đợt wow 21/12): lọc nhãn ở Đang chờ chuyển vào menu ⋯; nút nhãn chỉ hiện khi đang lọc hoặc đang chọn */
  const lab = useState(false);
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
    items.push({ label: `Dọn ${stale} việc chưa đụng`, icon: 'cards', onClick: () => setView('don') });
  }
  if (xem === 'cho') {
    if (mobile) {
      items.push({ label: 'Danh sách', view: true, onClick: () => setView('list'), pressed: view !== 'don' }, { label: 'Từng việc', view: true, onClick: () => setView('don'), pressed: view === 'don', disabled: !h.pending.length });
    }
    items.push({ label: h.isSelecting ? 'Thôi chọn nhiều' : 'Chọn nhiều', icon: 'check', onClick: () => (h.isSelecting ? h.clearSel() : h.setSelecting(true)), disabled: !h.pending.length || view === 'don' });
  }
  if (xem === 'cho' && mobile && h.pending.length) items.push({ label: h.filter.label ? 'Đổi nhãn đang lọc' : 'Lọc theo nhãn', icon: 'search', onClick: () => lab[1](true) });
  items.push({ label: 'Quản lý nhãn', icon: 'tag', onClick: onManage });
  items.push({ label: 'Nhịp xếp giúp', icon: 'cal', onClick: h.askPlan, disabled: !h.pending.length, sep: true });
  if (mobile) items.push({ label: 'Hoàn tác', icon: 'undo', onClick: undo, disabled: !canUndo });

  return (
    <header className="hv-head">
      <div className="hv-ttl">
        <h1>Hộp việc</h1>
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
      {xem === 'cho' && view !== 'don' && <Dial h={h} lab={lab} withLabel={mobile && h.pending.length > 0 && (Boolean(h.filter.label) || lab[0])} />}
      {xem !== 'cho' && <Dial h={h} arch={summary} withLabel={mobile} />}
    </header>
  );
}
