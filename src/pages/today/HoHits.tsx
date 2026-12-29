import { useEffect, useRef } from 'react';
import { Icon } from '../../components/Icon';
import { hoBus, type HoHit } from '../../components/ho/feed';
import { fmtClock } from '../../lib/time';
import type { Task } from '../../store/types';

/** Việc sắp tới gần nhất trong một tiếng: dưới thuyền ghi "10 phút nữa" thay cho giờ. */
export const sapToi = <T extends Pick<Task, 'status' | 'start'>>(tasks: readonly T[], now: number): T | undefined =>
  tasks.filter((t) => t.status !== 'done' && t.start !== undefined && t.start > now && t.start - now <= 60).sort((a, b) => a.start! - b.start!)[0];

/**
 * Có nên cất chữ dưới thuyền không; `ho` là khoảng trống (px) tới khối việc, âm là chạm.
 * Mới vào trang, thuyền còn nổi lên khoảng 6px trong vài giây, và mỗi chiếc nhấp nhô một chút:
 * sát mức thì giữ nguyên như đang có, kẻo chữ hiện, tắt rồi hiện lại.
 */
export const nenCat = (ho: number, dangCat: boolean, moiVao: boolean): boolean => ho < (dangCat ? 0 : moiVao ? -8 : -4);
const MOI_VAO_MS = 4000;

/**
 * Các chiếc xếp trái sang phải theo giờ; dưới mỗi chiếc là giờ (việc lỡ ghi "Lỡ 14:00", việc trong một tiếng tới ghi "10 phút nữa").
 * Máy tính có thêm tên việc. Điện thoại chật nên chỉ việc sắp tới có tên, và chỉ khi nó chưa nằm ở khối chính.
 * Nút trong suốt đặt đúng lên từng chiếc thuyền, cánh hạc (bộ vẽ hồ báo vị trí mỗi khung hình, ghi thẳng vào style).
 * Cụm chiếc nhỏ phía sau có thẻ ghi rõ còn mấy việc, đã xong mấy việc; chạm để xem danh sách.
 * Chạm một chiếc là đưa việc đó lên khối chính; chạm chiếc đang ở khối chính thì mở việc đó ra.
 * Chưa có hồ động (máy không vẽ được) thì các nút nằm ẩn, danh sách "x/y việc" vẫn đủ dùng.
 */
export function HoHits({ tasks, sel, now, off, goi, onPick, onMore, onDone }: { tasks: Task[]; sel: string | null; now: number; off: boolean; goi?: boolean; onPick: (id: string) => void; onMore: (ids: string[]) => void; onDone: () => void }) {
  const els = useRef(new Map<string, HTMLButtonElement>());
  const moreRef = useRef<HTMLButtonElement>(null);
  const xongRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  /** các việc nằm trong cụm xa (không có nút riêng) */
  const xaIds = useRef<string[]>([]);
  useEffect(() => {
    if (off) return;
    let dem = 0;
    let tu = 0; // lúc thuyền đầu tiên hiện ra
    const chuaCho = (hits: HoHit[]) => {
      const box = boxRef.current;
      if (!box) return;
      const hep = window.innerWidth <= 900;
      // khối việc cao (khép ngày, trùng giờ…) chạm tới hàng chữ thì cất tên việc trước, chật nữa mới cất giờ.
      if (dem++ % 20 === 0) {
        // máy tính: khối việc ở trên trời, dưới hồ chỉ có dòng ngày
        const w = hep ? document.getElementById('work') : document.querySelector('.hn-sub');
        const o = w?.getBoundingClientRect();
        const hien = hits.filter((h) => h.show);
        const day = Math.max(0, ...hien.map((h) => h.y + h.h));
        // xoay ngang thì khối việc nằm hẳn trên trời, không đụng chữ trên mặt nước
        const tren = !w || !o || o.bottom <= Math.min(...hien.map((h) => h.y)) ? 1e4 : o.top + parseFloat(getComputedStyle(w).paddingTop || '0');
        // điện thoại chỉ việc sắp tới có tên nên chỉ đo chiếc đó
        const ten = hep ? hien.filter((h) => els.current.get(h.id)?.classList.contains('sap')) : hien;
        // dòng "Đã lỡ lúc 14:00" ngắn, nằm sát trái: tên ở bên phải nó thì được đứng ngang hàng
        const dong = hep ? w?.querySelector('.hn-when') : null;
        let them = 0;
        if (dong && ten[0]) {
          const r = document.createRange();
          r.selectNodeContents(dong);
          const d = r.getBoundingClientRect?.();
          if (d && ten[0].x + ten[0].w / 2 - 58 > d.right) them = d.height;
        }
        if (!tu && hien.length && document.querySelector('.ho[data-san]')) tu = performance.now();
        const moiVao = !tu || performance.now() - tu < MOI_VAO_MS;
        const cat = (ten: string, ho: number) => box.classList.toggle(ten, nenCat(ho, box.classList.contains(ten), moiVao));
        cat('che-ten', tren + them - Math.max(0, ...ten.map((h) => h.y + h.h)) - 42);
        cat('che', tren - day - 24);
      }
    };
    type Cum = { n: number; x: number; y: number } | null | undefined;
    /** ghi chữ vào thẻ, trả về nửa bề rộng (đo lại chỉ khi chữ đổi) */
    const ghi = (b: HTMLButtonElement | null, o: Cum, chu: string) => {
      if (!b) return 0;
      b.style.visibility = o ? 'visible' : 'hidden';
      if (!o) return 0;
      const el = b.querySelector('b')!;
      if (el.textContent !== chu) {
        el.textContent = chu;
        b.dataset.rong = String(b.offsetWidth);
      }
      return Number(b.dataset.rong) / 2;
    };
    const datThe = (more: Cum, xong: Cum) => {
      const hep = window.innerWidth <= 900;
      const nm = ghi(moreRef.current, more, hep ? `${more?.n} việc nữa` : `Còn ${more?.n} việc nữa`);
      const nx = ghi(xongRef.current, xong, hep ? `${xong?.n} đã xong` : `${xong?.n} việc đã xong`);
      // sát mép màn hình thì lùi vào cho thấy đủ chữ
      const kep = (x: number, nua: number) => Math.max(nua + 8, Math.min(window.innerWidth - nua - 8, x));
      let xm = more ? kep(more.x, nm) : 0;
      let xx = xong ? kep(xong.x, nx) : 0;
      // hai thẻ chạm nhau (màn hình hẹp) thì tách đều sang hai bên
      if (more && xong && Math.abs(more.y - xong.y) < 40) {
        const thieu = nm + nx + 8 - Math.abs(xm - xx);
        if (thieu > 0) {
          const h = xm >= xx ? 1 : -1;
          xm = kep(xm + (h * thieu) / 2, nm);
          xx = kep(xm - h * (nm + nx + 8), nx);
          xm = kep(xx + h * (nm + nx + 8), nm);
        }
      }
      if (more && moreRef.current) moreRef.current.style.transform = `translate(${xm.toFixed(1)}px,${more.y.toFixed(1)}px)`;
      if (xong && xongRef.current) xongRef.current.style.transform = `translate(${xx.toFixed(1)}px,${xong.y.toFixed(1)}px)`;
    };
    hoBus.onFrame = (hits, more, xong) => {
      chuaCho(hits);
      xaIds.current = hits.filter((h) => !h.show).map((h) => h.id);
      const con = new Set(els.current.keys());
      for (const h of hits) {
        const el = els.current.get(h.id);
        if (!el) continue;
        con.delete(h.id);
        if (!h.show) {
          el.style.visibility = 'hidden';
          delete el.dataset.dat; // chữ dưới thuyền không còn, dòng giờ ở khối việc ghi lại đủ
          continue;
        }
        el.classList.toggle('dang-di', Boolean(h.di));
        el.style.transform = `translate(${h.x.toFixed(1)}px,${h.y.toFixed(1)}px)`;
        el.style.width = `${Math.round(h.w)}px`;
        el.style.height = `${Math.round(h.h)}px`;
        // có chỗ rồi mới dựng chữ: máy chậm từng vẽ lớp chữ ở góc màn hình trước khi vị trí kịp áp vào
        el.dataset.dat = '1';
        el.style.visibility = 'visible';
      }
      for (const id of con) els.current.get(id)!.style.visibility = 'hidden';
      datThe(more, xong);
    };
    return () => {
      hoBus.onFrame = null;
    };
  }, [off]);
  if (off) return null;
  const sap = sapToi(tasks, now)?.id;
  const daLo = (t: Task) => t.start !== undefined && t.start + (t.duration || 0) <= now;
  // gợn nước quanh một chiếc chưa chọn, chỉ cho người mới thấy chỗ chạm
  const chiGoi = goi ? tasks.find((t) => t.status !== 'done' && t.id !== sel)?.id : undefined;
  return (
    <div className="hn-hits" ref={boxRef}>
      {tasks
        .filter((t) => t.status !== 'done')
        .map((t) => (
          <button
            key={t.id}
            type="button"
            ref={(el) => {
              if (el) els.current.set(t.id, el);
              else els.current.delete(t.id);
            }}
            style={{ visibility: 'hidden' }}
            aria-label={`${sel === t.id ? 'Mở' : 'Chọn'} việc ${t.title}${daLo(t) ? ', đã lỡ' : t.id === sap ? `, ${t.start! - now} phút nữa` : ''}`}
            title={sel === t.id ? 'Bấm để mở việc này' : undefined}
            aria-pressed={sel === t.id}
            className={daLo(t) ? 'lo' : t.id === sap ? 'sap' : undefined}
            data-goi={chiGoi === t.id || undefined}
            onClick={() => onPick(t.id)}
          >
            <span aria-hidden="true">
              {t.start !== undefined && <b>{daLo(t) ? `Lỡ ${fmtClock(t.start)}` : t.id === sap ? `${t.start - now} phút nữa` : fmtClock(t.start)}</b>}
              <i>{t.title}</i>
            </span>
          </button>
        ))}
      <button type="button" ref={moreRef} className="hn-hon" style={{ visibility: 'hidden' }} title="Xem các việc còn lại" onClick={() => onMore(xaIds.current)}>
        <i>
          <b />
          <Icon name="chevR" />
        </i>
      </button>
      <button type="button" ref={xongRef} className="hn-hon" style={{ visibility: 'hidden' }} title="Xem các việc đã xong" onClick={onDone}>
        <i>
          <Icon name="check" />
          <b />
          <Icon name="chevR" />
        </i>
      </button>
    </div>
  );
}
