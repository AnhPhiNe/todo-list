import { MAX_MESSAGE } from '../lib/agentClient';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../store/store';
import { isRealEnter } from '../lib/keys';
import { parseQuickAdd, quickTaskSchedule } from '../lib/quickadd';
import { today, nowMinutes, fmtDuration, fmtDateShort, fmtClock } from '../lib/time';
import { SCHEDULE_LABEL, UNSCHEDULED } from '../lib/labels';
import { askAgent } from '../lib/agentActions';
import { foldVi } from '../lib/fold';
import { taskLink } from '../lib/taskLink';
import { Icon } from './Icon';
import { ROUTES } from './routes';
import type { IconName } from './icons';
import { useDialogFocus } from './useDialogFocus';

interface Item {
  key: string;
  section: string;
  label: string;
  hint?: string;
  /** dòng phụ nhỏ dưới tên (ngày, giờ) */
  sub?: string;
  icon?: IconName;
  dot?: string;
  tone?: 'gold' | 'ai' | 'rose' | 'mint';
  issue?: string;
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
  const dialog = useDialogFocus(open, onClose, inputRef);

  // focus ngay khi bảng mở (trước khi trình duyệt vẽ), để chữ gõ liền sau Ctrl K không rơi xuống trang bên dưới
  useLayoutEffect(() => {
    if (open) {
      setQ('');
      setIdx(0);
    }
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const raw = q.trim();
    const fq = foldVi(raw);
    const go = (path: string) => () => nav(path);
    const out: Item[] = [];
    if (!raw) {
      out.push(
        { key: 'qa1', section: 'Thao tác nhanh', label: 'Bắt đầu phiên tập trung 25 phút', hint: 'Tập trung', icon: 'timer', tone: 'gold', run: go('/tap-trung?min=25&go=1') },
        {
          key: 'qa2',
          section: 'Thao tác nhanh',
          label: `${SCHEDULE_LABEL} các việc ${UNSCHEDULED}`,
          hint: 'Trợ lý',
          icon: 'firefly',
          tone: 'ai',
          run: () => askAgent('Xếp các việc chưa có giờ vào hôm nay và mấy ngày tới giúp mình'),
        },
        { key: 'qa3', section: 'Thao tác nhanh', label: 'Khép lại ngày với Nhật ký', hint: '1 phút', icon: 'book', tone: 'rose', run: go('/nhat-ky') },
      );
    }
    ROUTES.filter((r) => !raw || foldVi(r.label).includes(fq) || foldVi(r.hint).includes(fq)).forEach((r) =>
      out.push({ key: 'r' + r.key, section: 'Đi tới', label: r.label, icon: r.icon, run: go(r.path) }),
    );
    const labelOf = (id: string) => data.labels.find((l) => l.id === id);
    const openTasks = data.tasks.filter((t) => t.status !== 'done' && (!raw || foldVi(t.title).includes(fq)));
    const doneTasks = raw ? data.tasks.filter((t) => t.status === 'done' && foldVi(t.title).includes(fq)) : [];
    [...openTasks, ...doneTasks]
      .slice(0, raw ? 6 : 3)
      .forEach((t) =>
        out.push({
          key: 't' + t.id,
          section: 'Công việc',
          label: t.title,
          hint: t.status === 'done' ? 'Đã xong' : fmtDuration(t.duration),
          sub: [t.date ? fmtDateShort(t.date) : '', t.start !== undefined ? fmtClock(t.start) : ''].filter(Boolean).join(' · ') || undefined,
          dot: labelOf(t.labelId)?.color,
          run: go(taskLink(t)),
        }),
      );
    if (raw) {
      const td = today();
      data.habits
        .filter((h) => foldVi(h.name).includes(fq))
        .slice(0, 4)
        .forEach((h) =>
          out.push({ key: 'h' + h.id, section: 'Thói quen hôm nay', label: h.name, hint: h.log[td] ? 'Đã xong ✓' : 'Chưa tick', icon: 'leaf', run: go('/thoi-quen') }),
        );
      const parsed = parseQuickAdd(raw, { today: td, now: nowMinutes(), labels: data.labels });
      const issue = parsed.title ? quickTaskSchedule(parsed).issue : undefined;
      const addLabel =
        parsed.title && parsed.repeat
          ? `Tạo việc lặp “${parsed.title}”`
          : parsed.title && parsed.date
            ? `Xếp lịch “${parsed.title}”`
            : `Thêm việc “${raw}” vào Hộp việc`;
      out.push({
        key: 'add',
        section: 'Tạo nhanh',
        label: addLabel,
        hint: issue ? undefined : 'Enter',
        issue,
        icon: parsed.title && parsed.repeat ? 'repeat' : 'plus',
        tone: 'mint',
        run: () => {
          const fresh = parseQuickAdd(raw, { today: today(), now: nowMinutes(), labels: data.labels });
          addQuickTask(fresh.title ? fresh : { title: raw.charAt(0).toUpperCase() + raw.slice(1) });
        },
      });
      const ask: Item = { key: 'ask', section: 'Hỏi Trợ lý', label: `Hỏi Nhịp “${raw}”`, hint: 'Enter', icon: 'spark', tone: 'ai', run: () => askAgent(raw) };
      // câu giống một yêu cầu hay câu hỏi thì đưa "Hỏi Nhịp" lên đầu để Enter là gửi cho Trợ lý
      if (looksLikeAsk(raw)) out.unshift(ask);
      else out.push({ ...ask, section: 'Tạo nhanh', hint: 'Trợ lý' });
    }
    return out;
  }, [q, data, nav, addQuickTask]);

  useEffect(() => setIdx(0), [q]);

  if (!open) return <div className="nscrim" />;

  const choose = (it: Item) => {
    if (it.issue) return;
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
  const quickAddIssue = items.find((item) => item.issue)?.issue;

  return (
    <div
      className="nscrim show"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={dialog} className="nmod" role="dialog" tabIndex={-1} aria-modal="true" aria-label="Hỏi Nhịp">
        <div className="nmod-in">
          <Icon name="search" style={{ color: '#FFD2A1' }} />
          <input
            ref={inputRef}
            value={q}
            maxLength={MAX_MESSAGE}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder="Tìm, hỏi Nhịp, hoặc gõ để thêm việc mới"
            autoComplete="off"
            aria-label="Tìm hoặc hỏi Nhịp"
          />
          <button type="button" className="nmod-esc" onClick={onClose} aria-label="Đóng">
            Esc
          </button>
        </div>
        {quickAddIssue && (
          <p className="quick-add-error nmod-quick-error" role="status">{quickAddIssue}</p>
        )}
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
                  className={'nmod-row' + (i === idx ? ' on' : '')}
                  aria-disabled={it.issue ? true : undefined}
                  onMouseMove={() => setIdx(i)}
                  onClick={() => choose(it)}
                >
                  {it.dot ? (
                    <i className="ndot" style={{ background: it.dot }} />
                  ) : it.icon ? (
                    grid ? (
                      <Icon name={it.icon} />
                    ) : (
                      <span className={'nmod-ic' + (it.tone ? ` ${it.tone}` : '')}>
                        <Icon name={it.icon} size={15} />
                      </span>
                    )
                  ) : null}
                  {it.sub ? (
                    <span className="nmod-tx">
                      <span>{it.label}</span>
                      <em>{it.sub}</em>
                    </span>
                  ) : (
                    <span>{it.label}</span>
                  )}
                  {it.hint && <small>{it.hint}</small>}
                </button>
              );
            });
            return (
              <div key={sec} className="nmod-sec">
                <div className="nmod-k">{sec}</div>
                {grid ? <div className="nmod-grid">{list}</div> : list}
              </div>
            );
          })}
        </div>
        <div className="nmod-f">
          <span>↑ ↓ chọn · Enter thực hiện</span>
          <div className="nmod-f-r">
            <button
              type="button"
              className="nmod-fbtn"
              onClick={() => {
                onClose();
                window.dispatchEvent(new Event('nhip:help'));
              }}
            >
              ? Phím tắt
            </button>
            <span>Ctrl + K</span>
          </div>
        </div>
      </div>
    </div>
  );
}
