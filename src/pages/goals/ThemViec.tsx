import { useState } from 'react';
import { isRealEnter } from '../../lib/keys';
import { fmtDuration } from '../../lib/time';
import { splitTaskDuration } from '../../lib/goals';

const DAI = [15, 30, 60, 120];

interface Props {
  nhan: string;
  onThem: (text: string) => void;
  /** có thì hiện nút Đóng, Esc cũng đóng */
  onDong?: () => void;
  autoFocus?: boolean;
}

/** Ô thêm việc của mục tiêu: một khung gồm tên việc và thời lượng. Thêm xong ô vẫn mở để gõ việc tiếp theo. */
export function ThemViec({ nhan, onThem, onDong, autoFocus }: Props) {
  const [chu, setChu] = useState('');
  const [chon, setChon] = useState<number | null>(null);
  const go = splitTaskDuration(chu).minutes;
  const dai = go || chon;
  const them = () => {
    if (!chu.trim()) return;
    onThem(go || !chon ? chu : `${chu.trim()} ${chon} phút`);
    setChu('');
  };
  return (
    <div className="gThem">
      <div className="gThemO">
        <input
          autoFocus={autoFocus}
          value={chu}
          placeholder={onDong ? 'Tên việc' : 'Tên việc, vd: Đề 7 trong 2 giờ'}
          aria-label={nhan}
          autoComplete="off"
          enterKeyHint="done"
          onChange={(e) => setChu(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && onDong) {
              e.stopPropagation();
              onDong();
            } else if (isRealEnter(e)) {
              e.preventDefault();
              them();
            }
          }}
        />
        {onDong && (
          <button type="button" className="gThemX" onClick={onDong}>
            Đóng
          </button>
        )}
        <button type="button" className="gThemN" disabled={!chu.trim()} onClick={them}>
          Thêm
        </button>
      </div>
      <div className="gThemD" role="group" aria-label="Thời lượng (không bắt buộc)">
        <span>Làm trong</span>
        {DAI.map((v) => (
          <button key={v} type="button" aria-pressed={dai === v} onMouseDown={(e) => e.preventDefault()} onClick={() => setChon(chon === v ? null : v)}>
            {fmtDuration(v)}
          </button>
        ))}
        {go && !DAI.includes(go) ? <b>{fmtDuration(go)}</b> : null}
      </div>
    </div>
  );
}
