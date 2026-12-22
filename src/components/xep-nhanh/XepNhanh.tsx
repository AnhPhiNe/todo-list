import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../Icon';
import { UuTien } from '../UuTien';
import { Sheet } from '../../ui/Sheet';
import { TenViec } from '../../ui/TenViec';
import { QUICK_PLAN_LABEL } from '../../lib/labels';
import { isRealEnter } from '../../lib/keys';
import { diffDays, fmtClock, fmtDuration, fmtEndClock, parseClockLoose, WEEKDAY_LONG, weekday, type IsoDate } from '../../lib/time';
import { useClock } from '../../lib/useClock';
import { canhBao, doiGio, lichCo, ngayCua, timCuu, viecCanXep, xepNhanh, type BuoiXep, type Cho, type NgayXep } from '../../lib/xepNhanh';
import { soUuTien } from '../../lib/uuTien';
import { useAssistant } from '../../store/assistant';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';
import { dongXepNhanh, useXepNhanhMo } from './mo';
import './xep-nhanh.css';

const NGAY: ReadonlyArray<[NgayXep, string]> = [['nay', 'Hôm nay'], ['mai', 'Ngày mai'], ['ba', '3 ngày tới']];
const BUOI_CHON: ReadonlyArray<[BuoiXep, string]> = [['ca', 'Cả ngày'], ['sang', 'Sáng'], ['chieu', 'Chiều'], ['toi', 'Tối']];

function tenNgay(d: IsoDate, today: IsoDate): string {
  const n = diffDays(d, today);
  return n === 0 ? 'Hôm nay' : n === 1 ? 'Ngày mai' : `${WEEKDAY_LONG[weekday(d)]}, ${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
}

function Chon<K extends string>({ ten, ds, gt, doi }: { ten: string; ds: ReadonlyArray<[K, string]>; gt: K; doi: (k: K) => void }) {
  return (
    <div className="tf-opts xn-seg" role="group" aria-label={ten}>
      {ds.map(([k, chu]) => (
        <button key={k} type="button" aria-pressed={gt === k} onClick={() => doi(k)}>
          {chu}
        </button>
      ))}
    </div>
  );
}

/** Đổi ngày và giờ bắt đầu ngay trong danh sách; độ dài giữ nguyên. */
function SuaGio({ t, cho, today, now, xong, thoi }: { t: Task; cho: Cho; today: IsoDate; now: number; xong: (c: Cho) => void; thoi: () => void }) {
  const [date, setDate] = useState(cho.date);
  const [gio, setGio] = useState(fmtClock(cho.start));
  const [loi, setLoi] = useState('');
  const luu = () => {
    const start = parseClockLoose(gio);
    if (start === null) return setLoi('Giờ chưa đúng, ví dụ 9:30.');
    if (start + t.duration > 1440) return setLoi('Việc này sẽ kéo dài qua nửa đêm.');
    if (date === today && start < now) return setLoi('Giờ này đã qua.');
    xong({ date, start });
  };
  const phim = (e: KeyboardEvent) => {
    if (isRealEnter(e)) {
      e.preventDefault();
      luu();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      thoi();
    }
  };
  return (
    <div className="xn-sua" role="group" aria-label="Đổi giờ" onKeyDown={phim}>
      <select aria-label="Ngày" value={date} onChange={(e) => { setDate(e.target.value); setLoi(''); }}>
        {ngayCua('ba', today).map((d) => (
          <option key={d} value={d}>
            {tenNgay(d, today)}
          </option>
        ))}
      </select>
      <input autoFocus aria-label="Bắt đầu" aria-invalid={Boolean(loi)} value={gio} maxLength={5} autoComplete="off" onFocus={(e) => e.target.select()} onChange={(e) => { setGio(e.target.value); setLoi(''); }} />
      <button type="button" className="u-btn u-btn--quiet" onClick={luu}>
        Xong
      </button>
      {loi && <p role="alert" className="xn-bao">{loi}</p>}
    </div>
  );
}

function Bang() {
  const data = useStore((s) => s.data);
  const { today, now } = useClock();
  const navigate = useNavigate();
  const [ngay, setNgay] = useState<NgayXep>('ba');
  const [buoi, setBuoi] = useState<BuoiXep>('ca');
  const [ghim, setGhim] = useState<ReadonlyMap<string, Cho>>(new Map());
  const [bo, setBo] = useState<ReadonlySet<string>>(new Set());
  const [sua, setSua] = useState<string | null>(null);
  const nutGio = useRef(new Map<string, HTMLButtonElement>());

  const viec = useMemo(() => viecCanXep(data.tasks, today), [data.tasks, today]);
  const lich = useMemo(() => lichCo(data, today), [data, today]);
  const cho = useMemo(() => xepNhanh(viec, data, { today, now, ngay, buoi, ghim }), [viec, data, today, now, ngay, buoi, ghim]);
  // việc chưa đủ chỗ: nói rõ vì sao và đưa sẵn giờ gần nhất còn trống
  const chuaCho = useMemo(
    () => viec.filter((t) => !cho.has(t.id)).sort(soUuTien).map((t) => ({ t, cuu: timCuu(t, viec, data, cho, { today, now }) })),
    [viec, cho, data, today, now],
  );
  const viSao = (t: Task) => {
    const dau = ngayCua(ngay, today)[0]!;
    if (t.due && t.due >= today && t.due < dau) return `Hạn ${tenNgay(t.due, today).toLowerCase()}, mà bạn đang xếp cho ngày mai.`;
    if (t.date && t.date >= today && !ngayCua(ngay, today).includes(t.date)) return `Đã hẹn ${tenNgay(t.date, today).toLowerCase()}.`;
    return `Không còn khoảng nào đủ ${fmtDuration(t.duration)}${t.due && t.due >= today ? ' trước hạn' : ''}.`;
  };
  const nhoTroLy = () => {
    const a = useAssistant.getState();
    if (!a.draft.trim()) a.setDraft('Xếp giúp mình các việc chưa có giờ, việc gấp và gần hạn làm trước');
    dongXepNhanh();
    navigate('/tro-ly');
  };
  const chon = viec.filter((t) => cho.has(t.id) && !bo.has(t.id));
  const ngayCo = [...new Set([...cho.values()].map((c) => c.date))].sort();

  const doiPham = (fn: () => void) => {
    fn();
    setGhim(new Map());
    setSua(null);
  };
  const dongSua = (id: string) => {
    setSua(null);
    nutGio.current.get(id)?.focus({ preventScroll: true });
  };
  const xep = () => {
    const dat = new Map(chon.map((t) => [t.id, cho.get(t.id)!]));
    if (!dat.size) return;
    dongXepNhanh();
    useStore.getState().change(`Đã xếp ${dat.size} việc vào lịch`, (d) => ({
      ...d,
      tasks: d.tasks.map((t) => {
        const c = dat.get(t.id);
        return c ? { ...t, status: 'scheduled' as const, date: c.date, start: c.start } : t;
      }),
    }));
  };

  if (!viec.length) {
    return (
      <Sheet open onClose={dongXepNhanh} title={QUICK_PLAN_LABEL} className="xn" mid={560}>
        <p className="xn-trong">Mọi việc đã có giờ, không còn gì cần xếp.</p>
      </Sheet>
    );
  }
  return (
    <Sheet
      open
      tall
      onClose={dongXepNhanh}
      title={QUICK_PLAN_LABEL}
      className="xn"
      mid={560}
      footer={
        <button type="button" className="u-btn u-btn--primary xn-xep" disabled={!chon.length} onClick={xep}>
          {chon.length ? `Xếp ${chon.length} việc vào lịch` : 'Chưa có việc nào để xếp'}
        </button>
      }
    >
      <div className="xn-loc">
        <p>Việc gấp và gần hạn được giữ chỗ trước. Không tốn lượt Trợ lý.</p>
        <Chon ten="Xếp vào ngày nào" ds={NGAY} gt={ngay} doi={(k) => doiPham(() => setNgay(k))} />
        <Chon ten="Xếp vào buổi nào" ds={BUOI_CHON} gt={buoi} doi={(k) => doiPham(() => setBuoi(k))} />
      </div>
      {chuaCho.length > 0 && (
        <section className="xn-het" aria-label="Việc chưa đủ chỗ">
          <h3>{chuaCho.length} việc chưa xếp được</h3>
          <ul>
            {chuaCho.map(({ t, cuu }) => (
              <li key={t.id}>
                <div className="xn-ten">
                  <TenViec ten={t.title} />
                  <span>{viSao(t)}{t.urgent && <UuTien t={{ urgent: true }} today={today} />}</span>
                </div>
                {cuu ? (
                  <button type="button" className="u-btn u-btn--quiet" onClick={() => setGhim(new Map([...cho, [t.id, cuu]]))}>
                    Xếp {tenNgay(cuu.date, today).toLowerCase()} {fmtClock(cuu.start)}
                    {t.due && cuu.date > t.due ? ', trễ hạn' : ''}
                  </button>
                ) : (
                  <span className="xn-bao">3 ngày tới đã kín giờ</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {ngayCo.map((d) => (
        <section key={d} className="xn-ngay">
          <h3>{tenNgay(d, today)}</h3>
          <ul>
            {viec
              .filter((t) => cho.get(t.id)?.date === d)
              .sort((a, b) => cho.get(a.id)!.start - cho.get(b.id)!.start)
              .map((t) => {
                const c = cho.get(t.id)!;
                const on = !bo.has(t.id);
                const bao = on ? canhBao(t, c, data, lich) : '';
                return (
                  <li key={t.id} className={on ? undefined : 'off'}>
                    <button
                      ref={(el) => { if (el) nutGio.current.set(t.id, el); else nutGio.current.delete(t.id); }}
                      type="button"
                      className="xn-gio"
                      aria-expanded={sua === t.id}
                      aria-label={`Đổi giờ ${t.title}, đang là ${fmtClock(c.start)} đến ${fmtEndClock(c.start + t.duration)}`}
                      onClick={() => setSua((x) => (x === t.id ? null : t.id))}
                    >
                      {fmtClock(c.start)}
                      <small>{fmtEndClock(c.start + t.duration)}</small>
                    </button>
                    <div className="xn-ten">
                      <TenViec ten={t.title} />
                      <span>{on ? <>{fmtDuration(t.duration)}<UuTien t={bao ? { urgent: t.urgent } : t} today={today} /></> : 'Không xếp lần này'}</span>
                      {bao && <span className="xn-bao">{bao}</span>}
                    </div>
                    <button
                      type="button"
                      className="xn-tick"
                      role="checkbox"
                      aria-checked={on}
                      aria-label={t.title}
                      onClick={() => setBo((s) => { const n = new Set(s); if (n.has(t.id)) n.delete(t.id); else n.add(t.id); return n; })}
                    >
                      <i>
                        <Icon name="check" size={16} />
                      </i>
                    </button>
                    {sua === t.id && (
                      <SuaGio
                        t={t}
                        cho={c}
                        today={today}
                        now={now}
                        thoi={() => dongSua(t.id)}
                        xong={(moi) => {
                          setGhim(doiGio(t.id, moi, cho, viec));
                          dongSua(t.id);
                        }}
                      />
                    )}
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
      <p className="xn-nho">
        Có điều kiện riêng, như tránh buổi tối?
        <button type="button" className="u-btn u-btn--quiet" onClick={nhoTroLy}>
          Nhờ Trợ lý xếp
        </button>
      </p>
    </Sheet>
  );
}

export function XepNhanhHost() {
  const mo = useXepNhanhMo((s) => s.mo);
  return mo ? <Bang /> : null;
}
