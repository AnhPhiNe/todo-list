import { useEffect, useRef, useState } from 'react';
import { today } from '../lib/time';
import { useStore } from '../store/store';
import { appDataSchema } from '../store/types';
import { Icon } from './Icon';
import { MemorySection } from './MemorySection';

const GOALS = [60, 90, 120, 180, 240];
const fmtGoal = (m: number) => (m % 60 === 0 ? `${m / 60} giờ` : `${Math.floor(m / 60)} giờ ${m % 60}`);

export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const data = useStore((s) => s.data);
  const change = useStore((s) => s.change);
  const say = useStore((s) => s.say);
  const resetDemo = useStore((s) => s.resetDemoUndoable);
  const [sure, setSure] = useState(false);
  const [clearSure, setClearSure] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) {
      setSure(false);
      setClearSure(false);
    }
  }, [open]);
  if (!open) return <div className="nscrim" />;

  const goal = data.settings.focusGoalMinutes;

  const exportData = () => {
    const blob = new Blob([JSON.stringify({ app: 'nhip', version: 1, data }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nhip-sao-luu-${today()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    say('Đã tải bản sao lưu về máy.');
  };

  const importData = async (f: File | undefined) => {
    if (!f) return;
    try {
      const json = JSON.parse(await f.text()) as { data?: unknown };
      const parsed = appDataSchema.safeParse(json.data ?? json);
      if (!parsed.success) {
        say('Tệp này không phải bản sao lưu của Nhịp, nên mình chưa nhập.');
        return;
      }
      change('Đã nhập dữ liệu từ bản sao lưu. Hoàn tác được bằng Ctrl Z.', () => parsed.data);
      onClose();
    } catch {
      say('Không đọc được tệp này.');
    } finally {
      if (file.current) file.current.value = '';
    }
  };

  return (
    <div
      className="nscrim show"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="nmod" role="dialog" aria-modal="true" aria-label="Cài đặt">
        <div className="nmod-h">
          <h3>
            <Icon name="gear" />
            Cài đặt
          </h3>
          <button type="button" className="nx" onClick={onClose} aria-label="Đóng">
            <Icon name="x" />
          </button>
        </div>
        <div className="nmod-b">
          <div className="nset-row">
            <div>
              <b>Mục tiêu tập trung mỗi ngày</b>
              <span>Thống kê và trang Tập trung dùng mức này để chấm ngày đạt.</span>
              <div role="group" aria-label="Mục tiêu tập trung mỗi ngày" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                {[...new Set([...GOALS, goal])]
                  .sort((a, b) => a - b)
                  .map((m) => (
                    <button
                      key={m}
                      type="button"
                      className="b sm"
                      aria-pressed={goal === m}
                      style={goal === m ? { background: '#fff', color: '#13221A' } : undefined}
                      onClick={() => goal !== m && change(`Đã đổi mục tiêu tập trung thành ${fmtGoal(m)} mỗi ngày`, (d) => ({ ...d, settings: { ...d.settings, focusGoalMinutes: m } }))}
                    >
                      {fmtGoal(m)}
                    </button>
                  ))}
              </div>
            </div>
          </div>
          <MemorySection />
          <div className="nset-row">
            <div>
              <b>Sao lưu dữ liệu</b>
              <span>Dữ liệu chỉ nằm trong trình duyệt này. Tải về một bản để giữ an toàn hoặc chuyển sang máy khác.</span>
            </div>
            <div style={{ display: 'flex', gap: 8, flex: 'none' }}>
              <button type="button" className="b sm" onClick={exportData}>
                Tải về
              </button>
              <button type="button" className="b sm" onClick={() => file.current?.click()}>
                Nhập từ tệp
              </button>
              <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => void importData(e.target.files?.[0])} />
            </div>
          </div>
          <div className="nset-row">
            <div>
              <b>Bắt đầu từ trang trắng</b>
              <span>Xóa việc, thói quen, mục tiêu, phiên tập trung và nhật ký mẫu để dùng cho bạn. Nhãn và cài đặt được giữ. Hoàn tác được bằng Ctrl Z.</span>
            </div>
            <button
              type="button"
              className="b sm"
              onClick={() => {
                if (!clearSure) {
                  setClearSure(true);
                  return;
                }
                setClearSure(false);
                change('Đã xóa dữ liệu mẫu. Bắt đầu thôi!', (d) => ({ ...d, tasks: [], habits: [], goals: [], focus: [], journal: [] }));
                onClose();
              }}
              onBlur={() => setClearSure(false)}
            >
              {clearSure ? 'Bấm lần nữa để xác nhận' : 'Xóa dữ liệu mẫu'}
            </button>
          </div>
          <div className="nset-row">
            <div>
              <b>Dữ liệu mẫu</b>
              <span>Thay toàn bộ việc, thói quen và nhật ký bằng dữ liệu mẫu. Hoàn tác được bằng Ctrl Z.</span>
            </div>
            <button
              type="button"
              className="b sm"
              style={{ color: '#FFB4A4' }}
              onClick={() => {
                if (!sure) {
                  setSure(true);
                  return;
                }
                setSure(false);
                resetDemo();
                onClose();
              }}
              onBlur={() => setSure(false)}
            >
              {sure ? 'Bấm lần nữa để xác nhận' : 'Đặt lại mẫu'}
            </button>
          </div>
        </div>
        <div className="nmod-f">
          <span>Lưu trên trình duyệt này</span>
          <span>Nhịp</span>
        </div>
      </div>
    </div>
  );
}
