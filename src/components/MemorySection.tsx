import { useState } from 'react';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { MAX_MEMORIES } from '../store/types';
import { fmtDateFull, today } from '../lib/time';
import { Icon } from './Icon';

/** Mục "Nhịp nhớ gì về bạn" trong Cài đặt: xem và quên từng điều Trợ lý đã nhớ. Mọi thay đổi hoàn tác được. */
export function MemorySection({ showTitle = true }: { showTitle?: boolean }) {
  const memories = useStore((s) => s.data.memories);
  const change = useStore((s) => s.change);
  const signedIn = useAuth((s) => Boolean(s.user));
  const [sure, setSure] = useState(false);
  const n = memories.length;
  const labels = useStore(s => s.data.labels);

  const forget = (id: string, text: string) =>
    change(`Đã quên “${text}”. Ctrl Z để hoàn tác.`, (d) => ({ ...d, memories: d.memories.filter((m) => m.id !== id) }));

  return (
    <div className="nset-row mem-row">
      <div>
        {showTitle && <b>Nhịp nhớ gì về bạn</b>}
        <span>
          {n
            ? `${n}/${MAX_MEMORIES} điều. ${signedIn ? 'Đồng bộ theo tài khoản.' : 'Lưu trên trình duyệt này.'}`
            : 'Chưa nhớ gì. Nói với Trợ lý, ví dụ “từ giờ đừng xếp việc sau 9 giờ tối”, rồi duyệt để Nhịp nhớ.'}
        </span>
        {n > 0 && (
          <ul className="mem-list">
            {memories.map((m) => (
              <li key={m.id}>
                <em className={m.kind}>{m.kind === 'rule' ? 'luật' : 'sở thích'}</em>
                <p>{m.text}
                  {m.labelId && <small> · {labels.find(l => l.id === m.labelId)?.name ?? 'Nhãn đã xóa'}</small>}
                  {m.validFrom && <small> · Từ {fmtDateFull(m.validFrom)}</small>}
                  {m.validUntil && <small> · {m.validUntil < today() ? 'Đã hết hạn' : 'Đến hết'} {fmtDateFull(m.validUntil)}</small>}
                </p>
                <button type="button" className="nx" onClick={() => forget(m.id, m.text)} aria-label={`Quên “${m.text}”`} title="Quên điều này">
                  <Icon name="x" size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {n > 1 && (
          <button
            type="button"
            className="b sm mem-all"
            onClick={() => {
              if (!sure) {
                setSure(true);
                return;
              }
              setSure(false);
              change(`Đã quên ${n} điều. Ctrl Z để hoàn tác.`, (d) => ({ ...d, memories: [] }));
            }}
            onBlur={() => setSure(false)}
          >
            {sure ? 'Bấm lần nữa để xác nhận' : 'Quên hết'}
          </button>
        )}
      </div>
    </div>
  );
}
