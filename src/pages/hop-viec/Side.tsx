import { Button } from '../../ui/Button';
import { fmtDuration } from '../../lib/time';
import { staleTasks } from '../../lib/hopViec';
import { HI } from './icons';
import type { Hop } from './useHop';

/**
 * Cột phải (máy tính ≥ 1101px), cố định ở cả ba chế độ xem để trang không nhảy khi đổi tab:
 * Hôm nay của bạn, việc chưa đụng (chỉ Đang chờ), Nhãn (đếm và lọc theo danh sách đang xem).
 */
export function Side({ h, onDon, onManage }: { h: Hop; onDon: () => void; onManage: () => void }) {
  const { load, today, now, pending, data, filter, xem } = h;
  const stale = xem === 'cho' ? staleTasks(pending, today) : [];
  const pool = xem === 'cho' ? pending : data.tasks.filter((t) => t.status === (xem === 'de-sau' ? 'later' : 'done'));
  const left = Math.max(1, 22 * 60 - now);
  const pct = Math.min(100, Math.round((load.left / left) * 100));
  const labels = data.labels.map((l) => [l, pool.filter((t) => t.labelId === l.id).length] as const).filter(([l, n]) => n || filter.label === l.id);
  return (
    <aside className="hv-side" aria-label="Hôm nay và nhãn">
      <section className={'hv-card' + (load.heavy ? ' heavy' : '')}>
        <h2>Hôm nay của bạn</h2>
        <div className="hv-bar" role="img" aria-label={`Đã xếp ${pct}% thời gian còn lại hôm nay`}><i style={{ width: `${pct}%` }} /></div>
        <p>
          {load.left ? `Còn ${fmtDuration(load.left)} việc đã xếp, ` : ''}
          {load.room >= 30 ? <>trống khoảng <b>{fmtDuration(load.room)}</b> trước 22:00.</> : <b>gần như kín đến 22:00.</b>}
        </p>
        {load.heavy && <p className="hv-warn"><HI name="warn" size={16} />Hôm nay đã khá dày. Việc mới nên xếp sang mai.</p>}
      </section>
      {stale.length > 0 && (
        <section className="hv-card">
          <h2>{stale.length} việc chưa đụng hơn một tuần</h2>
          <p className="hv-q">Mỗi việc chỉ cần một quyết định: làm, xếp, để sau hay bỏ.</p>
          <Button variant="text" icon="inbox" onClick={onDon}>Dọn từng việc</Button>
        </section>
      )}
      {labels.length > 0 && (
        <section className="hv-card">
          <h2>Nhãn</h2>
          <div className="hv-labs">
            {labels.map(([l, n]) => (
              <button key={l.id} type="button" aria-pressed={filter.label === l.id} onClick={() => h.patchFilter({ label: filter.label === l.id ? null : l.id })}>
                <span className="hv-lab"><i style={{ background: l.color }} />{l.name}</span>
                <small>{n}</small>
              </button>
            ))}
          </div>
          <Button variant="text" onClick={onManage}>Quản lý nhãn</Button>
        </section>
      )}
    </aside>
  );
}
