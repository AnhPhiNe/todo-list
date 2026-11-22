import { useEffect, useMemo, useRef, useState } from 'react';
import type { AppState, WorkspaceSection } from '../types';
import { formatDateOffsetLabel, getTodayKey } from '../utils/dates';
import type { DrawerTab } from './GardenDrawerModal';
import { Ic, type IconName } from './IconSprite';

type IconTone = 'coral' | 'cobalt' | 'indigo' | 'violet' | 'emerald' | 'amber' | 'rose' | 'slate';

interface CmdItem {
  id: string;
  group: 'Hành động' | 'Đi tới' | 'Tiện ích' | 'Thói quen' | 'Công việc';
  icon: IconName;
  tone: IconTone;
  title: string;
  hint?: string;
  kbd?: string;
  pill?: { label: string; tone: 'emerald' | 'cobalt' | 'coral' | 'slate' };
  keywords?: string;
  featured?: boolean;
  run: () => void;
}

export function CommandPaletteModal({
  open,
  onClose,
  state,
  onJumpSection,
  onJumpDateOffset,
  onOpenZen,
  onOpenShutdown,
  onOpenDrawer,
  onSmartScheduleToday,
  onExportIcsToday,
  onToggleTheme,
  onQuickAdd,
  onToggleHabitToday,
}: {
  open: boolean;
  onClose: () => void;
  state: AppState;
  onJumpSection: (id: WorkspaceSection) => void;
  onJumpDateOffset: (off: number) => void;
  onOpenZen: () => void;
  onOpenShutdown: () => void;
  onOpenDrawer: (tab: DrawerTab) => void;
  onSmartScheduleToday: () => void;
  onExportIcsToday: () => void;
  onToggleTheme: () => void;
  onQuickAdd: () => void;
  onToggleHabitToday: (habitId: number) => void;
}) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIdx(0);
    window.setTimeout(() => inputRef.current?.focus(), 30);
  }, [open]);

  const { quickTiles, items } = useMemo(() => {
    const tk = getTodayKey();

    const coreActions: CmdItem[] = [
      {
        id: 'act-add',
        group: 'Hành động',
        icon: 'plus',
        tone: 'coral',
        title: 'Thêm việc mới',
        hint: 'Hôm nay',
        kbd: '/',
        keywords: 'them viec moi task quick add',
        featured: true,
        run: () => {
          onClose();
          onQuickAdd();
        },
      },
      {
        id: 'act-ai-plan',
        group: 'Hành động',
        icon: 'sparkles',
        tone: 'cobalt',
        title: 'AI xếp lịch',
        hint: 'Giãn giờ trống',
        kbd: 'AI',
        keywords: 'xep lich thong minh ai smart schedule',
        featured: true,
        run: () => {
          onClose();
          onSmartScheduleToday();
        },
      },
      {
        id: 'act-zen',
        group: 'Hành động',
        icon: 'play',
        tone: 'indigo',
        title: 'Phòng Zen',
        hint: 'Pomodoro',
        keywords: 'phong tap trung zen pomodoro toan man hinh',
        featured: true,
        run: () => {
          onClose();
          onOpenZen();
        },
      },
      {
        id: 'act-shutdown',
        group: 'Hành động',
        icon: 'moon',
        tone: 'violet',
        title: 'Khép ngày',
        hint: 'Tổng kết 30s',
        keywords: 'nghi thuc khep ngay tong ket nhat ky',
        featured: true,
        run: () => {
          onClose();
          onOpenShutdown();
        },
      },
    ];

    const navActions: CmdItem[] = [
      {
        id: 'nav-inbox',
        group: 'Đi tới',
        icon: 'inbox',
        tone: 'cobalt',
        title: 'Hộp việc (Inbox)',
        hint: 'Ghi nhanh ý tưởng chưa xếp giờ',
        kbd: '1',
        run: () => {
          onClose();
          onJumpSection('sec-inbox');
        },
      },
      {
        id: 'nav-tasks',
        group: 'Đi tới',
        icon: 'list',
        tone: 'coral',
        title: 'Việc hôm nay',
        hint: 'Lịch trình & chi tiết việc',
        kbd: '2',
        run: () => {
          onClose();
          onJumpSection('sec-tasks');
        },
      },
      {
        id: 'nav-upcoming',
        group: 'Đi tới',
        icon: 'cal',
        tone: 'cobalt',
        title: 'Lịch 7 ngày tới',
        hint: 'Toàn cảnh tuần & điều phối việc',
        kbd: '3',
        run: () => {
          onClose();
          onJumpSection('sec-upcoming');
        },
      },
      {
        id: 'nav-journal',
        group: 'Đi tới',
        icon: 'book',
        tone: 'rose',
        title: 'Nhật ký & Thành tựu',
        hint: 'Dòng nhật ký, 4 loài hoa & huy hiệu',
        kbd: '6',
        run: () => {
          onClose();
          onJumpSection('sec-journal');
        },
      },
    ];

    const utilActions: CmdItem[] = [
      {
        id: 'act-ics',
        group: 'Tiện ích',
        icon: 'download',
        tone: 'emerald',
        title: 'Xuất lịch sang Google / Apple Calendar',
        hint: 'Tệp .ics hôm nay',
        keywords: 'xuat lich google apple calendar ics',
        run: () => {
          onClose();
          onExportIcsToday();
        },
      },
      {
        id: 'act-theme',
        group: 'Tiện ích',
        icon: state.theme === 'dark' ? 'sun' : 'moon',
        tone: 'amber',
        title: state.theme === 'dark' ? 'Chuyển sang Studio Sáng' : 'Chuyển sang Đêm Obsidian',
        hint: 'Đổi giao diện',
        keywords: 'theme dark light sang toi giao dien',
        run: () => {
          onClose();
          onToggleTheme();
        },
      },
      {
        id: 'act-settings',
        group: 'Tiện ích',
        icon: 'sliders',
        tone: 'slate',
        title: 'Cài đặt, Gemini AI & Sao lưu JSON',
        hint: 'Cá nhân hóa',
        keywords: 'cai dat settings gemini api json backup',
        run: () => {
          onClose();
          onOpenDrawer('settings');
        },
      },
    ];

    // Searchable habits
    const habitItems: CmdItem[] = state.habits.map((h) => ({
      id: `hab-${h.id}`,
      group: 'Thói quen',
      icon: 'sprout',
      tone: 'emerald',
      title: h.text,
      hint: h.log[tk] ? 'Nhà kính' : 'Chạm để tưới ngay',
      pill: h.log[tk]
        ? { label: 'Đã nở', tone: 'emerald' }
        : { label: 'Tưới ngay', tone: 'cobalt' },
      run: () => {
        onClose();
        if (!h.log[tk]) onToggleHabitToday(h.id);
        onJumpSection('sec-habits');
      },
    }));

    // Searchable tasks across -2..+3 days
    const taskItems: CmdItem[] = [];
    for (const off of [0, 1, -1, 2, -2, 3]) {
      const meta = formatDateOffsetLabel(off);
      const dayList = state.tasksByDate[meta.dk] || [];
      for (const t of dayList) {
        taskItems.push({
          id: `task-${meta.dk}-${t.id}`,
          group: 'Công việc',
          icon: t.done ? 'check' : 'list',
          tone: t.done ? 'emerald' : t.prio === 'high' ? 'coral' : 'slate',
          title: t.text,
          hint: `${meta.main} · ${t.time}`,
          pill: t.done
            ? { label: 'Xong', tone: 'emerald' }
            : t.prio === 'high'
            ? { label: 'Ưu tiên', tone: 'coral' }
            : undefined,
          keywords: t.note || '',
          run: () => {
            onClose();
            onJumpDateOffset(off);
            onJumpSection('sec-tasks');
          },
        });
      }
    }

    const q = query.trim().toLowerCase();
    if (!q) {
      // When empty: show 4 visual tiles on top + clean compact list (no duplicates)
      return {
        quickTiles: coreActions,
        items: [...navActions, ...utilActions, ...habitItems.slice(0, 3), ...taskItems.slice(0, 3)],
      };
    }

    const all = [...coreActions, ...navActions, ...utilActions, ...taskItems, ...habitItems];
    const filtered = all.filter(
      (it) =>
        it.title.toLowerCase().includes(q) ||
        (it.hint || '').toLowerCase().includes(q) ||
        (it.keywords || '').toLowerCase().includes(q) ||
        it.group.toLowerCase().includes(q)
    );
    return { quickTiles: [], items: filtered };
  }, [
    query,
    state,
    onClose,
    onQuickAdd,
    onSmartScheduleToday,
    onOpenShutdown,
    onOpenZen,
    onExportIcsToday,
    onOpenDrawer,
    onToggleTheme,
    onJumpDateOffset,
    onJumpSection,
    onToggleHabitToday,
  ]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector('.cmdk-row-v2.on');
    if (activeEl && 'scrollIntoView' in activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIdx]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((i) => (items.length ? (i + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
      } else if (e.key === 'Enter' && items[activeIdx]) {
        e.preventDefault();
        items[activeIdx].run();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, items, activeIdx, onClose]);

  if (!open) return null;

  return (
    <div
      className="cmdk-backdrop cmdk-v2-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Tìm kiếm và lệnh nhanh"
    >
      <div className="cmdk-box cmdk-v2" onClick={(e) => e.stopPropagation()}>
        {/* CLEAN SEARCH BAR */}
        <div className="cmdk-search-v2">
          <span className="cmdk-search-ic">
            <Ic name="search" />
          </span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm việc, thói quen hoặc gõ lệnh nhanh..."
          />
          {query && (
            <button
              type="button"
              className="cmdk-clear-btn"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Xóa từ khóa"
            >
              <Ic name="x" />
            </button>
          )}
          <kbd className="cmdk-esc">ESC</kbd>
        </div>

        {/* 4 VISUAL QUICK-LAUNCH TILES (WHEN EMPTY QUERY) */}
        {quickTiles.length > 0 && (
          <div className="cmdk-tiles">
            {quickTiles.map((tile) => (
              <button
                key={tile.id}
                type="button"
                className="cmdk-tile"
                onClick={tile.run}
              >
                <span className={`cmdk-tile-ic ${tile.tone}`}>
                  <Ic name={tile.icon} />
                </span>
                <b>{tile.title}</b>
                <small>{tile.hint}</small>
                {tile.kbd && <kbd className="cmdk-tile-kbd">{tile.kbd}</kbd>}
              </button>
            ))}
          </div>
        )}

        {/* COMPACT SINGLE-LINE CATEGORIZED LIST */}
        <div className="cmdk-list-v2" ref={listRef}>
          {items.length ? (
            items.map((item, idx) => {
              const showGroupHead = idx === 0 || items[idx - 1].group !== item.group;
              const isOn = idx === activeIdx;
              return (
                <div key={item.id}>
                  {showGroupHead && <div className="cmdk-grp-v2">{item.group}</div>}
                  <button
                    type="button"
                    className={`cmdk-row-v2 ${isOn ? 'on' : ''}`}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={item.run}
                  >
                    <span className={`cmdk-ic-v2 ${item.tone}`}>
                      <Ic name={item.icon} />
                    </span>
                    <span className="cmdk-row-main">
                      <b>{item.title}</b>
                      {item.hint && <small>{item.hint}</small>}
                    </span>
                    <span className="cmdk-row-end">
                      {item.pill && (
                        <span className={`cmdk-pill ${item.pill.tone}`}>{item.pill.label}</span>
                      )}
                      {item.kbd && <kbd className="cmdk-kbd">{item.kbd}</kbd>}
                      {isOn && <span className="cmdk-enter-cue">↵</span>}
                    </span>
                  </button>
                </div>
              );
            })
          ) : (
            <div className="cmdk-empty-v2">
              <Ic name="search" />
              <span>Không tìm thấy kết quả cho &ldquo;{query}&rdquo;</span>
            </div>
          )}
        </div>

        {/* CRISP KEYBOARD FOOTER */}
        <div className="cmdk-foot-v2">
          <div className="cmdk-hints">
            <span>
              <kbd>↑</kbd>
              <kbd>↓</kbd> chọn
            </span>
            <span>
              <kbd>↵</kbd> mở
            </span>
            <span>
              <kbd>ESC</kbd> đóng
            </span>
          </div>
          <span className="cmdk-shortcut-tip">
            <kbd>Ctrl</kbd> + <kbd>K</kbd>
          </span>
        </div>
      </div>
    </div>
  );
}
