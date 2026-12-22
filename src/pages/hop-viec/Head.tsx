import { useEffect, useRef, useState } from 'react';
import { Tabs } from '../../ui/Tabs';
import { AVAIL_STEPS, staleTasks } from '../../lib/hopViec';
import { fmtDuration } from '../../lib/time';
import { useStore } from '../../store/store';
import { moXepNhanh } from '../../components/xep-nhanh/mo';
import { QUICK_PLAN_LABEL } from '../../lib/labels';
import { HI } from './icons';
import { MoreMenu, type MenuItem } from './Menu';
import { NetStrip } from './NetStrip';
import type { Hop, Xem } from './useHop';

const RANH: Record<number, string> = { 15: '15 phút', 30: '30 phút', 60: '1 giờ' };

/** Bộ lọc gọn sau nút "Lọc": đang rảnh bao lâu (chỉ Đang chờ) và nhãn. Bấm lại mục đang bật, hoặc Esc, để bỏ lọc. */
function Loc({ h }: { h: Hop }) {
  const { filter, patchFilter, xem } = h;
  return (
    <div className="hv-loc" id="hv-loc">
      {xem === 'cho' && (
        <div className="tf-opts hv-ranh" role="group" aria-label="Lọc theo thời gian đang rảnh">
          <button type="button" aria-pressed={filter.avail === null} onClick={() => patchFilter({ avail: null })}>Tất cả</button>
          {AVAIL_STEPS.map((m) => {
            const n = h.pending.filter((t) => t.duration <= m).length;
            return (
              <button key={m} type="button" aria-pressed={filter.avail === m} disabled={!n && filter.avail !== m} aria-label={`Rảnh ${RANH[m]}, ${n} việc vừa`} onClick={() => patchFilter({ avail: filter.avail === m ? null : m })}>
                {RANH[m]}
              </button>
            );
          })}
        </div>
      )}
      <div className="hv-nhan" role="group" aria-label="Lọc theo nhãn">
        {h.data.labels.map((l) => (
          <button key={l.id} type="button" title={l.name} aria-label={l.name} aria-pressed={filter.label === l.id} style={{ ['--c' as string]: l.color }} onClick={() => patchFilter({ label: filter.label === l.id ? null : l.id })}>
            <i aria-hidden="true" />
            <span aria-hidden="true">{l.name}</span>
          </button>
        ))}
      </div>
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
  const [locMo, setLocMo] = useState(false);
  useEffect(() => {
    if (h.qOpen) searchRef.current?.focus();
  }, [h.qOpen]);

  const items: MenuItem[] = [];
  const stale = xem === 'cho' ? staleTasks(h.pending, h.today).length : 0;
  if (xem === 'cho' && stale > 0 && view !== 'don') {
    items.push({ label: `Dọn ${stale} việc để quá một tuần`, icon: 'cards', onClick: () => setView('don') });
  }
  if (xem === 'cho') {
    if (mobile) {
      items.push({ label: 'Danh sách', view: true, onClick: () => setView('list'), pressed: view !== 'don' }, { label: 'Từng việc', view: true, onClick: () => setView('don'), pressed: view === 'don', disabled: !h.pending.length });
    } else {
      items.push({ label: view === 'board' ? 'Xem dạng danh sách' : 'Xem dạng bảng', onClick: () => setView(view === 'board' ? 'list' : 'board') });
      if (!stale) items.push({ label: 'Dọn từng việc', onClick: () => setView('don'), disabled: !h.pending.length || view === 'don' });
    }
    items.push({ label: h.isSelecting ? 'Thôi chọn nhiều' : 'Chọn nhiều', icon: 'check', onClick: () => (h.isSelecting ? h.clearSel() : h.setSelecting(true)), disabled: !h.pending.length || view === 'don' });
  }
  items.push({ label: 'Quản lý nhãn', icon: 'tag', onClick: onManage });
  items.push({ label: 'Nhịp xếp giúp', icon: 'cal', onClick: h.askPlan, disabled: !h.pending.length, sep: true });
  if (mobile) items.push({ label: 'Hoàn tác', icon: 'undo', onClick: undo, disabled: !canUndo });

  const dangLoc = [h.filter.avail ? RANH[h.filter.avail] : '', h.data.labels.find((l) => l.id === h.filter.label)?.name ?? ''].filter(Boolean).join(', ');
  const coLoc = xem === 'cho' ? h.pending.length > 0 && view !== 'don' : true;

  return (
    <header className="hv-head">
      <div className="hv-ttl">
        <h1>Hộp việc</h1>
        {xem === 'cho' && h.pending.length > 0 && <p className="hv-cau">{h.pending.length} việc chưa có giờ làm.</p>}
        {xem === 'cho' && h.pending.length > 0 && !h.isSelecting && (
          <button type="button" className="hv-xn" onClick={moXepNhanh}>
            <HI name="cal" size={18} />
            {QUICK_PLAN_LABEL}
          </button>
        )}
        <NetStrip />
      </div>
      <div className="hv-tabrow">
        <Tabs<Xem>
          aria-label="Chế độ xem Hộp việc"
          value={xem}
          onChange={h.setXem}
          items={[
            { key: 'cho', label: 'Đang chờ', ...(xem === 'cho' ? {} : { count: h.pending.length }) },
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
      <div className="hv-tools">
        {coLoc && (
          <button type="button" className={'hv-locbtn' + (dangLoc ? ' on' : '')} aria-label={dangLoc ? `Lọc, đang chọn ${dangLoc}` : 'Lọc'} aria-expanded={locMo} aria-controls="hv-loc" onClick={() => setLocMo((v) => !v)}>
            <HI name="loc" size={20} />
            <span>{dangLoc || 'Lọc'}</span>
          </button>
        )}
        {xem === 'cho' && (
        <MoreMenu
          items={items}
          dot={stale > 0}
          label={stale > 0 ? `Thêm thao tác cho Hộp việc, có ${stale} việc chưa đụng hơn một tuần` : 'Thêm thao tác cho Hộp việc'}
        />
        )}
      </div>
      </div>
      {coLoc && locMo && <Loc h={h} />}
      <p className="sr-only" role="status">
        {h.hasFilter ? `${xem === 'cho' ? `${h.filtered.length} việc` : 'Đang lọc'}${h.filter.avail ? ` làm xong trong ${fmtDuration(h.filter.avail)}` : ''}${dangLoc ? ` · ${dangLoc}` : ''}` : ''}
      </p>
    </header>
  );
}
