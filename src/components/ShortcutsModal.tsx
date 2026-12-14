import { useMemo } from 'react';
import { buildShortcuts } from '../lib/shortcuts';
import { Icon } from './Icon';
import { startGuide } from '../lib/onboarding';

/** Danh sách phím đọc từ bộ đăng ký (lib/shortcuts.ts), không ghi tay ở đây. */
function useGroups(): Array<{ title: string; rows: Array<[string, string]> }> {
  return useMemo(() => {
    const map = new Map<string, Array<[string, string]>>();
    for (const s of buildShortcuts()) {
      const rows = map.get(s.group) ?? [];
      rows.push([s.keys, s.desc]);
      map.set(s.group, rows);
    }
    return [...map].map(([title, rows]) => ({ title, rows }));
  }, []);
}

export function ShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const GROUPS = useGroups();
  if (!open) return <div className="nscrim" />;
  return (
    <div
      className="nscrim show"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="nmod" role="dialog" aria-modal="true" aria-label="Phím tắt">
        <div className="nmod-h">
          <h3>Phím tắt</h3>
          <button type="button" className="nx" onClick={onClose} aria-label="Đóng">
            <Icon name="x" />
          </button>
        </div>
        <div className="nmod-b">
          <button
            type="button"
            className="nmod-guide"
            onClick={() => {
              startGuide();
              onClose();
            }}
          >
            Xem lại hướng dẫn Bắt đầu với Nhịp
          </button>
          {GROUPS.map((g) => (
            <div key={g.title} className="nmod-sec">
              <div className="nmod-k">{g.title}</div>
              {g.rows.map(([k, d]) => (
                <div key={k + d} className="nset-row" style={{ padding: '7px 8px' }}>
                  <div>
                    <b style={{ fontWeight: 600 }}>{d}</b>
                  </div>
                  <kbd style={{ font: '700 12px var(--fb)', background: 'rgba(255,255,255,.16)', borderRadius: 6, padding: '3px 8px', whiteSpace: 'nowrap' }}>{k}</kbd>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
