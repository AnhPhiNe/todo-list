import { useMemo } from 'react';
import { buildShortcuts } from '../lib/shortcuts';
import { Sheet } from '../ui/Sheet';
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
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Phím tắt"
      className="keys-sheet"
      mid={560}
      footer={
        <button
          type="button"
          className="keys-guide"
          onClick={() => {
            startGuide();
            onClose();
          }}
        >
          Xem lại Bắt đầu
        </button>
      }
    >
      {GROUPS.map((g) => (
        <section key={g.title} className="keys-sec">
          <h3>{g.title}</h3>
          <dl>
            {g.rows.map(([k, d]) => (
              <div key={k + d}>
                <dt>{d}</dt>
                <dd><kbd>{k}</kbd></dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </Sheet>
  );
}
