import { useState } from 'react';
import { useInRouterContext, useNavigate } from 'react-router-dom';
import { useAssistant } from '../store/assistant';
import { useStore } from '../store/store';
import type { Memory } from '../store/types';
import { fmtDateFull, today } from '../lib/time';
import { PREFERENCE_SOURCE, SchedulePreference } from './agent/SchedulePreference';
import { Duck } from './duck/Duck';
import { Icon } from './Icon';
import './memory-section.css';

/** Câu mẫu: chạm là sang Trợ lý với câu đã gõ sẵn, người dùng tự bấm gửi. */
const CAU_MAU = ['Từ giờ đừng xếp việc sau 9 giờ tối', 'Mình đi làm từ 8 giờ đến 17 giờ các ngày trong tuần', 'Chủ nhật mình nghỉ, đừng xếp việc'];

function CauMau({ onMo }: { onMo?: () => void }) {
  const navigate = useNavigate();
  return (
    <section className="nho-nhom" aria-label="Thử nói với Trợ lý">
      <h4>Thử nói với Trợ lý</h4>
      <div className="nho-the">
        {CAU_MAU.map((c) => (
          <button key={c} type="button" className="nho-cau" onClick={() => {
            useAssistant.getState().setDraft(c);
            onMo?.();
            navigate('/tro-ly');
          }}>
            <span>“{c}”</span>
            <Icon name="chevR" size={16} />
          </button>
        ))}
      </div>
    </section>
  );
}

/** Mục "Nhịp nhớ gì" trong Cài đặt: xem và quên từng điều Trợ lý đã nhớ. Mọi thay đổi hoàn tác được. */
export function MemorySection({ onMo }: { onMo?: () => void }) {
  const memories = useStore((s) => s.data.memories);
  const change = useStore((s) => s.change);
  const labels = useStore((s) => s.data.labels);
  const inRouter = useInRouterContext();
  const [sure, setSure] = useState(false);
  // buổi ưu tiên có hàng nút riêng ngay bên dưới, không liệt kê lần nữa
  const list = memories.filter((m) => m.source !== PREFERENCE_SOURCE);
  const n = list.length;

  const phamVi = (m: Memory) =>
    [
      m.labelId && `Nhãn ${labels.find((l) => l.id === m.labelId)?.name ?? 'đã xóa'}`,
      m.validFrom && `Từ ${fmtDateFull(m.validFrom)}`,
      m.validUntil && `${m.validUntil < today() ? 'Đã hết hạn' : 'Đến hết'} ${fmtDateFull(m.validUntil)}`,
    ].filter(Boolean).join(' · ');

  const nhom = (ten: string, items: Memory[]) =>
    items.length > 0 && (
      <section className="nho-nhom" aria-label={ten}>
        <h4>{ten}</h4>
        <ul className="nho-the">
          {items.map((m) => (
            <li key={m.id}>
              <p>
                {m.text}
                {phamVi(m) && <small>{phamVi(m)}</small>}
              </p>
              <button type="button" aria-label={`Quên “${m.text}”`} onClick={() => change(`Đã quên “${m.text}”`, (d) => ({ ...d, memories: d.memories.filter((x) => x.id !== m.id) }))}>
                Quên
              </button>
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <div className="nho">
      {n === 0 ? (
        <div className="nho-trong">
          <Duck size={92} />
          <div>
            <b>Nhịp chưa nhớ điều gì</b>
            <p>Dặn Trợ lý một lần, những lần sau Nhịp tự xếp đúng ý bạn.</p>
          </div>
        </div>
      ) : (
        <>
          {nhom('Luôn làm theo', list.filter((m) => m.kind === 'rule'))}
          {nhom('Sở thích của bạn', list.filter((m) => m.kind !== 'rule'))}
        </>
      )}
      <section className="nho-nhom nho-buoi"><SchedulePreference /></section>
      {inRouter && <CauMau onMo={onMo} />}
      {n > 1 && (
        <button
          type="button"
          className="nho-het"
          onClick={() => {
            if (!sure) {
              setSure(true);
              return;
            }
            setSure(false);
            change(`Đã quên ${n} điều`, (d) => ({ ...d, memories: d.memories.filter((m) => m.source === PREFERENCE_SOURCE) }));
          }}
          onBlur={() => setSure(false)}
        >
          {sure ? 'Bấm lần nữa để quên hết' : 'Quên hết'}
        </button>
      )}
    </div>
  );
}
