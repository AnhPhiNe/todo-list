import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../ui';
import { chiO } from '../../ui/chiO';
import { useBackDong } from '../../mobile/BottomSheet';
import { dayStats } from '../../lib/focus';
import { soChu } from '../../lib/ho';
import { draftToEntry, entryToDraft, LIMITS, MOODS } from '../../lib/journal';
import { addDays, fmtClock, WEEKDAY_SHORT, weekday, type IsoDate } from '../../lib/time';
import { fmtHm } from '../../lib/todayState';
import { haptic } from '../../lib/useDragMove';
import { doneTask, laterTask } from '../../store/hopViec';
import { clearDraft, getDrafts, saveEntry } from '../../store/journal';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';
import { Face } from '../journal/parts';
import './khep-ngay.css';

export type KhepBuoc = 'viec' | 'cam-xuc' | 'xong';

/** Bảy đêm gần nhất tính tới `ngay`: đêm nào có nhật ký thì hạc sáng. */
export function bayDem(journal: ReadonlyArray<{ date: IsoDate }>, ngay: IsoDate): Array<{ date: IsoDate; sang: boolean }> {
  const co = new Set(journal.map((e) => e.date));
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(ngay, i - 6);
    return { date, sang: co.has(date) };
  });
}

/**
 * Khép ngày: quyết từng việc còn lại, ghi cảm xúc (vào thẳng Nhật ký), rồi thả hạc giấy. Việc nào cũng do người dùng chọn, app không tự dời.
 * Bước hiện tại tính từ dữ liệu: còn việc chưa quyết thì ở bước một, nên bấm Hoàn tác là việc hiện lại ngay.
 */
export function KhepNgay({ today, toi, onBuoc, onClose, onXong }: { today: IsoDate; /** đang là buổi tối (câu chúc khác ban ngày) */ toi: boolean; onBuoc: (b: KhepBuoc) => void; onClose: () => void; onXong: () => void }) {
  // giữ ngày lúc mở: khép ngày vắt qua nửa đêm vẫn là ngày đó
  const [ngay] = useState(today);
  const mai = addDays(ngay, 1);
  const data = useStore((s) => s.data);
  const patchTask = useStore((s) => s.patchTask);
  const patchTasks = useStore((s) => s.patchTasks);
  const [deNguyen, setDeNguyen] = useState(false);
  const [xong, setXong] = useState(false);
  const cu = useMemo(() => getDrafts()[ngay] ?? entryToDraft(useStore.getState().data.journal.find((e) => e.date === ngay)), [ngay]);
  const [mood, setMood] = useState<number | null>(cu.mood);
  const [vui, setVui] = useState(cu.answers[0]);
  const matRef = useRef<HTMLDivElement>(null);
  const dau = useRef<HTMLHeadingElement>(null);

  const theoGio = (a: Task, b: Task) => (a.start ?? 1e9) - (b.start ?? 1e9);
  const con = data.tasks.filter((t) => t.date === ngay && t.status === 'scheduled').sort(theoGio);
  const daXong = data.tasks.filter((t) => t.date === ngay && t.status === 'done').length;
  // bấm Hoàn tác sau khi đã khép: trang nhật ký vừa lưu không còn thì quay lại bước cảm xúc, không báo "Khép ngày rồi" nữa
  const daLuu = useRef('');
  const trang = data.journal.find((e) => e.date === ngay);
  const conLuu = !!trang && JSON.stringify([trang.mood, trang.answers]) === daLuu.current;
  useEffect(() => {
    if (xong && !conLuu) setXong(false);
  }, [xong, conLuu]);
  const buoc: KhepBuoc = xong ? 'xong' : con.length && !deNguyen ? 'viec' : 'cam-xuc';

  const dong = xong ? onXong : onClose;
  useBackDong(true, dong);
  const dongRef = useRef(dong);
  dongRef.current = dong;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      dongRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const bao = useRef(onBuoc);
  bao.current = onBuoc;
  useEffect(() => {
    bao.current(buoc);
    // trình đọc màn hình nghe được đã sang bước mới
    dau.current?.focus({ preventScroll: true });
  }, [buoc]);

  const phut = dayStats(data.focus, ngay).total;
  const thoi = data.habits.filter((h) => h.log[ngay]).length;
  const phu = [phut ? `${fmtHm(phut)} tập trung` : '', thoi ? `${thoi} thói quen` : ''].filter(Boolean).join(', ');
  const cauXong = daXong ? `Hôm nay bạn xong ${soChu(daXong)}\u00a0việc.` : 'Hôm nay là một ngày lặng.';
  const viecMai = data.tasks.filter((t) => t.date === mai && t.status === 'scheduled').sort(theoGio);

  const luu = () => {
    if (mood === null) {
      chiO(matRef.current);
      return;
    }
    const e = draftToEntry(ngay, { ...cu, mood, answers: [vui, cu.answers[1], cu.answers[2]] });
    if (!e) return;
    saveEntry(e, 'Đã lưu vào Nhật ký');
    clearDraft(ngay);
    haptic(14);
    daLuu.current = JSON.stringify([e.mood, e.answers]);
    setXong(true);
  };
  const chonMat = (e: React.KeyboardEvent) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const i = mood === null ? 0 : (mood + d + MOODS.length) % MOODS.length;
    setMood(i);
    matRef.current?.querySelectorAll('button')[i]?.focus();
  };

  return (
    <section className="kn" data-buoc={buoc} aria-label="Khép ngày">
      {buoc !== 'xong' && (
        <button type="button" className="kn-thoat" onClick={onClose}>
          Để lúc khác
        </button>
      )}
      <div className="kn-dau" key={`d${buoc}`}>
        <h2 ref={dau} tabIndex={-1}>
          {buoc === 'viec' && (
            <>
              <span>{cauXong}</span> <em>Còn {soChu(con.length)} việc chưa làm.</em>
            </>
          )}
          {buoc === 'cam-xuc' && (
            <>
              <span>{cauXong}</span> <em>Bạn thấy thế nào?</em>
            </>
          )}
          {buoc === 'xong' && (
            <>
              <span>Khép ngày rồi.</span> <em>{toi ? 'Ngủ ngon nhé.' : 'Phần còn lại là của bạn.'}</em>
            </>
          )}
        </h2>
        {buoc !== 'xong' && phu && <p>{phu}</p>}
      </div>

      {buoc === 'viec' && (
        <div className="kn-the" key="viec">
          <ul className="kn-ds">
            {con.map((t) => (
              <li key={t.id}>
                <div className="kn-ten">
                  <b>{t.title}</b>
                  {t.start !== undefined && <time>{fmtClock(t.start)}</time>}
                </div>
                <div className="kn-ba" role="group" aria-label={t.title}>
                  <button type="button" onClick={() => patchTask(t.id, { date: mai }, `Đã dời “${t.title}” sang mai`)}>
                    Sang mai
                  </button>
                  <button type="button" onClick={() => laterTask(t)}>
                    Để sau
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      haptic(14);
                      doneTask(t);
                    }}
                  >
                    Đã làm
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <div className="kn-day">
            {con.length > 1 && <Button onClick={() => patchTasks(con.map((t) => t.id), { date: mai }, `Đã dời ${con.length} việc sang mai`)}>Dời cả {soChu(con.length)} việc sang mai</Button>}
            <button type="button" className="kn-chu" onClick={() => setDeNguyen(true)}>
              Để nguyên, tiếp tục
            </button>
          </div>
        </div>
      )}

      {buoc === 'cam-xuc' && (
        <form
          className="kn-the"
          key="cam-xuc"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            luu();
          }}
        >
          <div className="kn-mat" ref={matRef} role="radiogroup" aria-label="Cảm xúc hôm nay" tabIndex={-1} onKeyDown={chonMat}>
            {MOODS.map((m, i) => (
              <button key={m.name} type="button" role="radio" aria-checked={mood === i} tabIndex={mood === i || (mood === null && i === 0) ? 0 : -1} onClick={() => setMood(i)}>
                <Face mood={i} />
                {m.name}
              </button>
            ))}
          </div>
          <label htmlFor="kn-vui">Một điều vui, nếu muốn ghi</label>
          <input id="kn-vui" value={vui} maxLength={LIMITS.answer} placeholder="Ví dụ: chạy được 3 km" onChange={(e) => setVui(e.target.value)} />
          <div className="kn-day">
            <Button type="submit" aria-disabled={mood === null || undefined}>
              {mood === null ? 'Chọn cảm xúc trước' : 'Khép ngày'}
            </Button>
          </div>
        </form>
      )}

      {buoc === 'xong' && (
        <div className="kn-the" key="xong">
          <DemTuan journal={data.journal} ngay={ngay} />
          <p className="kn-mai">
            {viecMai[0] ? (
              <>
                <span>Mai bắt đầu</span>
                <span>
                  {viecMai[0].start !== undefined && <time>{fmtClock(viecMai[0].start)}</time>} {viecMai[0].title}
                </span>
              </>
            ) : (
              <span>Mai chưa xếp việc nào.</span>
            )}
          </p>
          <div className="kn-day">
            <Button onClick={onXong}>Xong</Button>
          </div>
        </div>
      )}
    </section>
  );
}

function DemTuan({ journal, ngay }: { journal: ReadonlyArray<{ date: IsoDate }>; ngay: IsoDate }) {
  const dem = bayDem(journal, ngay);
  const n = dem.filter((d) => d.sang).length;
  return (
    <div className="kn-tuan" role="img" aria-label={`Bảy đêm gần nhất, đã khép ngày ${soChu(n)} đêm`}>
      {dem.map((d) => (
        <span key={d.date} className={d.date === ngay ? 'nay' : undefined}>
          <img src={d.sang ? '/ho/khep-dem.webp' : '/ho/khep-tat.webp'} alt="" width={38} height={38} draggable={false} />
          {WEEKDAY_SHORT[weekday(d.date)]}
        </span>
      ))}
    </div>
  );
}
