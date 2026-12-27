import { useMemo, useState } from 'react';
import { Icon } from '../../components/Icon';
import { focusChoices } from '../../lib/focus';
import { fmtClock, type IsoDate } from '../../lib/time';
import type { AppData, Task } from '../../store/types';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';

export interface Pick {
  title: string;
  taskId?: string;
  labelId: string;
}
/** màu chấm khi không gắn việc */
export const FREE_COLOR = '#b9b3c6';

/** Bảng chọn việc cho phiên, dùng ở trang Tập trung và trong phòng học. */
export function ChonViec({ open, onClose, data, td, chon, onChon, ghiChu, tuGo }: { open: boolean; onClose: () => void; data: AppData; td: IsoDate; chon: Pick; onChon: (p: Pick) => void; tuGo?: boolean; ghiChu?: string }) {
  const { today, inbox } = useMemo(() => focusChoices(data.tasks, td), [data.tasks, td]);
  const [go, setGo] = useState('');
  const dong = (t: Task, hint: string) => (
    <button key={t.id} type="button" className="fcv-pk" aria-pressed={chon.taskId ? chon.taskId === t.id : !!chon.title && chon.title === t.title} onClick={() => onChon({ title: t.title, taskId: t.id, labelId: t.labelId })}>
      <i className="cd" style={{ background: data.labels.find((l) => l.id === t.labelId)?.color ?? FREE_COLOR }} />
      <span className="nm">{t.title}</span>
      <span className="val">{hint}</span>
      <Icon name="check" />
    </button>
  );
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Việc hiện tại"
      mid={520}
      className="fcv-pick"
    >
      {tuGo && (
        <form
          className="fcv-go"
          onSubmit={(e) => {
            e.preventDefault();
            if (!go.trim()) return;
            onChon({ title: go.trim(), labelId: '' });
            setGo('');
          }}
        >
          <label htmlFor="fcv-go">Phiên này bạn muốn làm xong gì?</label>
          <div>
            <input id="fcv-go" value={go} maxLength={60} placeholder="Ví dụ: Toán bài 3 và 4" autoComplete="off" enterKeyHint="done" onChange={(e) => setGo(e.target.value)} />
            <Button type="submit" disabled={!go.trim()}>
              Ghi lên thẻ
            </Button>
          </div>
          {ghiChu && <p className="none">{ghiChu}</p>}
        </form>
      )}
      {!tuGo && ghiChu && <p className="none">{ghiChu}</p>}
      <div className="fcv-grp">Hôm nay</div>
      {today.length ? today.map((t) => dong(t, t.start !== undefined ? fmtClock(t.start) : 'chưa có giờ')) : <p className="none">Hôm nay chưa có việc nào.</p>}
      {inbox.length > 0 && <div className="fcv-grp">Trong Hộp việc</div>}
      {inbox.map((t) => dong(t, 'chưa có giờ'))}
      <div className="fcv-grp">Tự do</div>
      <button type="button" className="fcv-pk" aria-pressed={!chon.title} onClick={() => onChon({ title: '', labelId: '' })}>
        <i className="cd" style={{ background: FREE_COLOR }} />
        <span className="nm">Tập trung tự do, không gắn việc</span>
        <Icon name="check" />
      </button>
    </Sheet>
  );
}
