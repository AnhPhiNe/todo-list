import { useEffect, useId, useRef, type KeyboardEvent } from 'react';

export interface TabItem<K extends string = string> {
  key: K;
  label: string;
  /** số đếm mờ sau nhãn */
  count?: number;
}

interface TabsProps<K extends string> {
  items: ReadonlyArray<TabItem<K>>;
  value: K;
  onChange: (key: K) => void;
  'aria-label': string;
  className?: string;
}

/**
 * Hàng nhãn chỉ có chữ; mục đang chọn màu `--acc` kèm gạch chân 2px.
 * role=tablist, một điểm dừng Tab, mũi tên trái/phải (Home, End) chuyển mục.
 */
export function Tabs<K extends string>({ items, value, onChange, className, ...rest }: TabsProps<K>) {
  const base = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  // gạch chân trượt từ mục cũ sang mục mới
  const cu = useRef(value);
  useEffect(() => {
    if (cu.current === value) return;
    const nut = (k: K) => refs.current[items.findIndex((it) => it.key === k)];
    const a = nut(cu.current);
    const b = nut(value);
    cu.current = value;
    if (!a || !b || typeof b.animate !== 'function' || a.offsetTop !== b.offsetTop || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    b.animate(
      [{ transformOrigin: '0 0', transform: `translateX(${a.offsetLeft - b.offsetLeft}px) scaleX(${a.offsetWidth / (b.offsetWidth || 1)})` }, { transformOrigin: '0 0', transform: 'none' }],
      { duration: 260, easing: 'cubic-bezier(.22,.8,.3,1)', pseudoElement: '::after' },
    );
  }, [value, items]);
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const last = items.length - 1;
    const next = e.key === 'ArrowRight' ? (i === last ? 0 : i + 1) : e.key === 'ArrowLeft' ? (i === 0 ? last : i - 1) : e.key === 'Home' ? 0 : e.key === 'End' ? last : -1;
    if (next < 0) return;
    e.preventDefault();
    onChange(items[next].key);
    refs.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label={rest['aria-label']} className={`u-tabs${className ? ' ' + className : ''}`}>
      {items.map((it, i) => {
        const on = it.key === value;
        return (
          <button
            key={it.key}
            ref={(el) => {
              refs.current[i] = el;
            }}
            id={`${base}-${it.key}`}
            type="button"
            role="tab"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            className="u-tab"
            onClick={() => onChange(it.key)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {it.label}
            {it.count !== undefined && <small className="u-tab-n">{it.count}</small>}
          </button>
        );
      })}
    </div>
  );
}
