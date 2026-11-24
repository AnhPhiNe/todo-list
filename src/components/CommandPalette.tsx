import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../store/store';
import { isRealEnter } from '../lib/keys';
import { parseQuickAdd } from '../lib/quickadd';
import { today, fmtDuration } from '../lib/time';
import { askAgent } from '../lib/agentActions';
import { foldVi } from '../lib/fold';
import { Icon } from './Icon';
import { ROUTES } from './routes';
import type { IconName } from './icons';

interface Item {
  key: string;
  section: string;
  label: string;
  hint?: string;
  icon?: IconName;
  dot?: string;
  quick?: boolean;
  run: () => void;
}

const ASK_START = /^(xep|tu gio|tu nay|doi|sap|len lich|lap ke hoach|chuan bi|giup|nho|tuan nay|tuan toi|tuan sau|hom nay|ngay mai|chieu nay|toi nay|toi mai|nhung viec|viec nao|bao nhieu|minh)(\s|$)/;


// "Xếp quần áo vào tủ", "Chuẩn bị quà cho mẹ" là việc vặt, không phải yêu cầu xếp lịch: cần có mốc thời gian
const TIME_WORD = /(^|\s)(hom nay|mai|tuan|thang|thu [2-7]|chu nhat|cn|sang|trua|chieu|toi|gio|lich|ke hoach|tap trung|bao nhieu|\d{1,2}(:\d{2}|h(\d{2})?))(\s|$)/;

/** Câu có dáng một yêu cầu cho Trợ lý: có dấu hỏi, hoặc bắt đầu bằng động từ sắp xếp hay mốc thời gian. */
export function looksLikeAsk(raw: string): boolean {
  const t = foldVi(raw.trim());
  return t.endsWith('?') || (t.split(/\s+/).length >= 3 && ASK_START.test(t) && TIME_WORD.test(t));
}

/** Hỏi Nhịp (Ctrl K): tìm trang, việc, thói quen; gõ chữ mới để thêm việc hoặc hỏi trợ lý. */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate();
  const data = useStore((s) => s.data);
  const addQuickTask = useStore((s) => s.addQuickTask);
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // focus ngay khi bảng mở (trước khi trình duyệt vẽ), để chữ gõ liền sau Ctrl K không rơi xuống trang bên dưới
  useLayoutEffect(() => {
    if (open) {
      setQ('');
      setIdx(0);
      inputRef.current?.focus();
    }
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const raw = q.trim();
    const fq = foldVi(raw);
    const go = (path: string) => () => nav(path);
    const out: Item[] = [];
    if (!raw) {
      out.push(
        { key: 'qa1', section: 'Thao tác nhanh', label: 'Bắt đầu phiên tập trung 25 phút', hint: 'Tập trung', icon: 'timer', quick: true, run: go('/tap-trung?min=25&go=1') },
        {
          key: 'qa2',
          section: 'Thao tác nhanh',
          label: 'Nhờ Nhịp xếp các việc chưa có giờ',
          hint: 'Trợ lý',
          icon: 'spark',
          quick: true,
          run: () => askAgent('Xếp các việc chưa có giờ vào hôm nay và mấy ngày tới giúp mình'),
        },
        { key: 'qa3', section: 'Thao tác nhanh', label: 'Khép lại ngày với Nhật ký', hint: '1 phút', icon: 'book', quick: true, run: go('/nhat-ky') },
        { key: 'qa4', section: 'Thao tác nhanh', label: 'Xem phím tắt', hint: '?', icon: 'spark', run: () => window.dispatchEvent(new Event('nhip:help')) },
      );
    }
    ROUTES.filter((r) => !raw || foldVi(r.label).includes(fq) || foldVi(r.hint).includes(fq)).forEach((r) =>
      out.push({ key: 'r' + r.key, section: 'Đi tới', label: r.label, icon: r.icon, run: go(r.path) }),
    );
    const labelOf = (id: string) => data.labels.find((l) => l.id === id);
    data.tasks
      .filter((t) => t.status !== 'done' && (!raw || foldVi(t.title).includes(fq)))
      .slice(0, raw ? 5 : 3)
      .forEach((t) =>
        out.push({
          key: 't' + t.id,
          section: 'Công việc',
          label: t.title,
          hint: fmtDuration(t.duration),
          dot: labelOf(t.labelId)?.color,
          run: go(t.status === 'inbox' ? `/hop-viec?sel=${t.id}` : t.status === 'later' ? '/hop-viec?y=c' : '/lich'),
        }),
      );
    const td = today();
    data.habits
      .filter((h) => !raw || foldVi(h.name).includes(fq))
      .slice(0, raw ? 4 : 2)
      .forEach((h) =>
        out.push({ key: 'h' + h.id, section: 'Thói quen hôm nay', label: h.name, hint: h.log[td] ? 'Đã xong ✓' : 'Chưa tick', icon: 'leaf', run: go('/thoi-quen') }),
      );
    if (raw) {
      out.push(
        {
          key: 'add',
          section: 'Tạo nhanh',
          label: `Thêm việc “${raw}” vào Hộp việc`,
          hint: 'Enter',
          quick: true,
          run: () => {
            const parsed = parseQuickAdd(raw, { today: today(), labels: data.labels });
            addQuickTask(parsed.title ? parsed : { title: raw.charAt(0).toUpperCase() + raw.slice(1) });
          },
        },
      );
      const ask: Item = { key: 'ask', section: 'Hỏi Trợ lý', label: `Hỏi Nhịp “${raw}”`, hint: 'Enter', icon: 'spark', quick: true, run: () => askAgent(raw) };
      // câu giống một yêu cầu hay câu hỏi thì đưa "Hỏi Nhịp" lên đầu để Enter là gửi cho Trợ lý
      if (looksLikeAsk(raw)) out.unshift(ask);
      else out.push({ ...ask, section: 'Tạo nhanh', hint: 'Trợ lý' });
    }
    return out;
  }, [q, data, nav, addQuickTask]);

  useEffect(() => setIdx(0), [q]);

  if (!open) return <div className="nscrim" />;

  const choose = (it: Item) => {
    onClose();
    it.run();
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIdx((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIdx((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
    } else if (isRealEnter(e) && items[idx]) {
      e.preventDefault();
      choose(items[idx]);
    }
  };

  const sections: string[] = [];
  items.forEach((i) => !sections.includes(i.section) && sections.push(i.section));

  return (
    <div
      className="nscrim show"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="nmod" role="dialog" aria-modal="true" aria-label="Hỏi Nhịp">
        <div className="nmod-in">
          <Icon name="spark" style={{ color: '#FFD27A' }} />
          <input
            ref={inputRef}
            value={q}
            maxLength={2000}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder="Tìm trang, việc… hoặc gõ để thêm việc mới"
            autoComplete="off"
            aria-label="Tìm hoặc hỏi Nhịp"
          />
          <kbd>ESC</kbd>
        </div>
        <div className="nmod-b">
          {sections.map((sec) => {
            const rows = items.filter((i) => i.section === sec);
            const grid = sec === 'Đi tới';
            const list = rows.map((it) => {
              const i = items.indexOf(it);
              return (
                <button
                  key={it.key}
                  type="button"
                  className={'nmod-row' + (it.quick ? ' qa' : '') + (i === idx ? ' on' : '')}
                  onMouseMove={() => setIdx(i)}
                  onClick={() => choose(it)}
                >
                  {it.dot ? <i className="ndot" style={{ background: it.dot }} /> : it.icon ? <Icon name={it.icon} /> : null}
                  <span>{it.label}</span>
                  {it.hint && <small>{it.hint}</small>}
                </button>
              );
            });
            return (
              <div key={sec} style={{ display: 'contents' }}>
                <div className="nmod-k">{sec}</div>
                {grid ? <div className="nmod-grid">{list}</div> : list}
              </div>
            );
          })}
        </div>
        <div className="nmod-f">
          <span>↑ ↓ chọn · Enter thực hiện</span>
          <span>Ctrl + K</span>
        </div>
      </div>
    </div>
  );
}
