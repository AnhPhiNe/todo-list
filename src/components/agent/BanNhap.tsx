import { useEffect, useRef, useState } from 'react';
import type { AgentOp } from '../../lib/agentClient';
import { durationOf } from '../../lib/proposalEdit';
import { fmtClock, fmtEndClock } from '../../lib/time';
import type { Msg } from '../../store/assistant';
import { useStore } from '../../store/store';
import { TenViec } from '../../ui/TenViec';
import { Duck } from '../duck/Duck';
import { Icon } from '../Icon';
import { Changes } from './Changes';
import { changedOf, foldRows, groupByDay, groupTitle, nounOf, OTHER_GROUP, rowText, SERIES_GROUP, sharedOf, startOf } from './proposalParts';
import { RichText } from './RichText';
import './bao.css';
import { runningLabel, UNKNOWN_RUNNING } from './stepLabels';

/** Chờ quá chừng này thì báo trước là câu nhiều việc có thể lâu. */
export const LAU_MS = 12_000;
/** Công cụ chỉ đọc lịch và việc: chạy xong một cái là Trợ lý đã xem lịch. */
const DOC_LICH = new Set(['get_tasks', 'get_calendar', 'get_day_brief', 'find_free_slots', 'get_week_load', 'get_missed']);

/** Đang viết câu trả lời: có chữ mới sau lần gọi công cụ gần nhất. */
export const dangViet = (m: Msg): boolean => m.text.length > (m.textAt ?? 0);

type Buoc = { chu: string; o: 'xong' | 'dang' | 'cho' };

/** Ba bước của một lượt, nói bằng chữ thường. Chỉ đánh dấu xong điều đã có tín hiệu từ máy chủ. */
function cacBuoc(m: Msg): Buoc[] {
  const n = m.draft?.length ?? 0;
  const chay = m.steps.find((s) => !s.done)?.tool;
  const dangDoc = chay !== undefined && DOC_LICH.has(chay) && chay !== 'find_free_slots';
  const docXong = n > 0 || m.steps.some((s) => s.done && s.ok !== false && DOC_LICH.has(s.tool)) || chay === 'find_free_slots' || Boolean(chay?.startsWith('propose_'));
  const lam = chay ? runningLabel(chay) : UNKNOWN_RUNNING;
  const cuoi: Buoc = n ? { chu: 'Đang kiểm lại rồi viết tóm tắt…', o: 'dang' } : { chu: 'Kiểm lại rồi trả lời bạn', o: 'cho' };
  if (!docXong) return [{ chu: chay ? lam : 'Đang xem lịch của bạn…', o: 'dang' }, { chu: 'Tìm cách xếp hợp lý', o: 'cho' }, cuoi];
  return [
    { chu: 'Đã xem lịch của bạn', o: 'xong' },
    n ? { chu: `Đã soạn ${n} ${nounOf(m.draft!)}`, o: 'xong' } : { chu: dangDoc ? 'Đang xem thêm lịch…' : lam, o: 'dang' },
    cuoi,
  ];
}

/** Vịt nghĩ và từng bước Trợ lý đang làm trong lúc chờ. */
export function DangNghi({ m }: { m: Msg }) {
  const [lau, setLau] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setLau(true), LAU_MS);
    return () => clearTimeout(id);
  }, []);
  if (dangViet(m) && m.steps.every((s) => s.done))
    return (
      <div className="tro-say tro-think" role="status">
        <Duck state="think" size={52} />
        <div>
          <span>Đang trả lời…</span>
        </div>
      </div>
    );
  return (
    <div className="tro-say tro-think buoc" role="status">
      <Duck state="think" size={52} />
      <div>
        <ul className="tro-buoc">
          {cacBuoc(m).map((b, i) => (
            <li key={i} className={b.o}>
              {b.o === 'dang' ? <i className="vong" aria-hidden="true" /> : <i aria-hidden="true">{b.o === 'xong' && <Icon name="check" />}</i>}
              <span key={b.chu}>{b.chu}</span>
            </li>
          ))}
        </ul>
        <small>{lau ? 'Câu nhiều việc có thể mất gần một phút.' : 'Thường dưới nửa phút.'} Bạn cứ sang trang khác, xong Nhịp báo.</small>
      </div>
    </div>
  );
}

function Hang({ o, shared }: { o: AgentOp; shared?: ReturnType<typeof sharedOf> }) {
  const labels = useStore((s) => s.data.labels);
  const start = startOf(o);
  const dai = durationOf(o);
  const coGio = start >= 0 && dai !== undefined;
  const dau = useRef(start);
  const doi = useRef(false);
  if (dau.current !== start) doi.current = true;
  const changed = changedOf(o, (id) => labels.find((l) => l.id === id)?.name ?? '', shared);
  const { title, sub } = changed ?? rowText(o, shared);
  return (
    <li className={'tro-row' + (coGio ? '' : ' no-time')}>
      {coGio && (
        <span key={start} className={'tro-time' + (doi.current ? ' doi' : '')}>
          {fmtClock(start)}
          <small>{fmtEndClock(start + dai)}</small>
        </span>
      )}
      <div className="tro-name">
        <TenViec ten={title} />
        {sub && <span>{sub}</span>}
        {changed && <Changes list={changed.changes} />}
      </div>
    </li>
  );
}

/** Đề xuất đang soạn, hiện dần trong lúc chờ. Chỉ để xem: chưa lưu, chưa duyệt được cho tới khi máy chủ kiểm xong. */
export function BanNhap({ ops, loi = '', id }: { ops: readonly AgentOp[]; /** lời Trợ lý đang viết, đứng trong tấm như ở thẻ duyệt */ loi?: string; id?: number }) {
  const { shown, hidden } = foldRows(ops, () => false);
  const groups = groupByDay(shown);
  return (
    <section className="tro-card nhap" aria-label="Bản nháp, chưa lưu vào lịch" data-dau={id}>
      {loi && (
        <div className="tro-loi">
          <RichText text={loi} />
        </div>
      )}
      <h2>
        Bản nháp<small>Chưa lưu vào lịch</small>
      </h2>
      <div className="song" aria-hidden="true" />
      {groups.map(([key, list]) => (
        <div key={key} className="tro-group">
          <div className="tro-group-h">{(groups.length > 1 || key !== OTHER_GROUP) && <h3>{groupTitle(key, list)}</h3>}</div>
          <ul>
            {list.map((o) => (
              <Hang key={o.id} o={o} shared={key === SERIES_GROUP ? sharedOf(list) : undefined} />
            ))}
          </ul>
        </div>
      ))}
      {hidden.length > 0 && <p className="tro-ghi">Và {hidden.length} {nounOf(hidden)} nữa.</p>}
      <p className="tro-ghi">Còn có thể đổi. Kiểm xong là bạn duyệt được.</p>
    </section>
  );
}
