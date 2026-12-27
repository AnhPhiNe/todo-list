import { useEffect, useRef, useState } from 'react';
import type { AgentOp } from '../../lib/agentClient';
import { durationOf } from '../../lib/proposalEdit';
import { fmtClock, fmtEndClock } from '../../lib/time';
import type { Msg } from '../../store/assistant';
import { useStore } from '../../store/store';
import { TenViec } from '../../ui/TenViec';
import { Duck } from '../duck/Duck';
import { Changes } from './Changes';
import { changedOf, foldRows, groupByDay, groupTitle, nounOf, OTHER_GROUP, rowText, SERIES_GROUP, sharedOf, startOf } from './proposalParts';
import { RichText } from './RichText';
import { runningLabel, UNKNOWN_RUNNING } from './stepLabels';

/** Chờ quá chừng này thì báo trước là câu nhiều việc có thể lâu. */
export const LAU_MS = 12_000;
/** Công cụ chỉ đọc lịch và việc: chạy xong một cái là Trợ lý đã xem lịch. */
const DOC_LICH = new Set(['get_tasks', 'get_calendar', 'get_day_brief', 'find_free_slots', 'get_week_load', 'get_missed']);

/** Đang viết câu trả lời: có chữ mới sau lần gọi công cụ gần nhất. */
export const dangViet = (m: Msg): boolean => m.text.length > (m.textAt ?? 0);

/** Trợ lý đang làm gì, nói bằng chữ thường. */
function dangLam(m: Msg): string {
  if (m.draft?.length) return `Đã soạn ${m.draft.length} ${nounOf(m.draft)}`;
  const running = m.steps.find((s) => !s.done);
  if (running) return runningLabel(running.tool);
  if (dangViet(m)) return 'Đang trả lời…';
  if (m.steps.some((s) => s.ok !== false && DOC_LICH.has(s.tool))) return 'Đã xem lịch, đang suy nghĩ…';
  return m.steps.length ? UNKNOWN_RUNNING : 'Đang xem lịch của bạn…';
}

/** Vịt nghĩ và dòng trạng thái trong lúc chờ. */
export function DangNghi({ m }: { m: Msg }) {
  const [lau, setLau] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setLau(true), LAU_MS);
    return () => clearTimeout(id);
  }, []);
  const chinh = dangLam(m);
  const phu = m.draft?.length ? 'Đang kiểm lại rồi viết tóm tắt…' : lau && !dangViet(m) ? 'Câu nhiều việc có thể mất gần một phút.' : '';
  return (
    <div className="tro-say tro-think" role="status">
      <Duck state="think" size={52} />
      <div>
        <span key={chinh}>{chinh}</span>
        {phu && <small key={phu}>{phu}</small>}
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
