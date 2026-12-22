import { useState } from 'react';
import { addMonthsKeepDay } from '../../lib/goals';
import { fmtDayMonth, type IsoDate } from '../../lib/time';
import { Icon } from '../Icon';
import { LichThang } from './moi';

export type HanKey = '1' | '3' | '6' | 'x';

/** Hạn chót: ba mốc có sẵn kèm ngày cụ thể, ô cuối mở lịch tháng. */
export function HanMuc({ td, han, moc, onPick }: { td: IsoDate; han: IsoDate; moc: HanKey; onPick: (han: IsoDate, moc: HanKey) => void }) {
  const [mo, setMo] = useState(false);
  const [thang, setThang] = useState(han);
  const xa = moc === 'x';
  return (
    <>
      <div className="fm-o" role="group" aria-label="Hạn chót">
        {(['1', '3', '6'] as const).map((k) => {
          const d = addMonthsKeepDay(td, +k);
          return (
            <button
              key={k}
              type="button"
              aria-label={`${k} tháng`}
              aria-pressed={moc === k}
              onClick={() => {
                setMo(false);
                onPick(d, k);
              }}
            >
              <b>{k} tháng</b>
              <small>{fmtDayMonth(d)}</small>
            </button>
          );
        })}
        <button
          type="button"
          aria-label="Chọn ngày khác"
          aria-expanded={mo}
          aria-pressed={xa}
          onClick={() => {
            setThang(han);
            setMo((v) => !v);
          }}
        >
          {xa ? (
            <>
              <b>{fmtDayMonth(han)}</b>
              <small>{han.slice(0, 4)}</small>
            </>
          ) : (
            <>
              <Icon name="cal" />
              <small>Ngày khác</small>
            </>
          )}
        </button>
      </div>
      {mo && (
        <LichThang
          thang={thang}
          date={han}
          td={td}
          onThang={setThang}
          onPick={(d) => {
            setMo(false);
            onPick(d, 'x');
          }}
        />
      )}
    </>
  );
}

/** Các chặng là một đường chấm từ hôm nay tới đích. Enter thêm chặng kế tiếp. */
export function DuongChang({ chang, onChange, ten, han, max = 6 }: { chang: readonly string[]; onChange: (c: string[]) => void; ten: string; han: IsoDate; max?: number }) {
  const [moi, setMoi] = useState('');
  const them = () => {
    const v = moi.trim();
    if (!v) return;
    onChange([...chang, v]);
    setMoi('');
  };
  return (
    <ul className="fm-ch">
      {chang.map((t, i) => (
        <li key={i}>
          <i />
          <input value={t} aria-label={`Chặng ${i + 1}`} onChange={(e) => onChange(chang.map((x, j) => (j === i ? e.target.value : x)))} />
          <button type="button" aria-label={`Bỏ chặng ${i + 1}`} onClick={() => onChange(chang.filter((_, j) => j !== i))}>
            <Icon name="x" />
          </button>
        </li>
      ))}
      {chang.length < max && (
        <li className="m">
          <i />
          <input
            value={moi}
            placeholder={chang.length ? 'Chặng tiếp theo' : 'Chặng đầu tiên, hoặc để sau'}
            aria-label="Thêm chặng"
            enterKeyHint="next"
            onChange={(e) => setMoi(e.target.value)}
            onBlur={them}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
              e.preventDefault();
              e.stopPropagation();
              them();
            }}
          />
        </li>
      )}
      <li className="k">
        <i />
        <span>{ten || 'Tới đích'}</span>
        <b>{fmtDayMonth(han)}</b>
      </li>
    </ul>
  );
}
