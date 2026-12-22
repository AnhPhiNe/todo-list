/** Biểu tượng riêng của Hộp việc (nét 1.8, theo mockup). Biểu tượng chung nằm ở components/icons.ts. */
const P = {
  pin: 'M9 3h6l-1 6 4 4H6l4-4ZM12 13v8',
  copy: 'M8 8h12v12H8ZM4 16V4h12',
  list: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  board: 'M3 4h5v16H3ZM10 4h5v10h-5ZM17 4h4v13h-4Z',
  broom: 'M15 3l-3.5 8M5 12h11l2 9H3ZM8 16v5M12.5 16v5',
  cards: 'M5 7h14v13H5ZM8 4h8',
  clock: 'M12 7v5l3 2M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0',
  leaf: 'M5 19C5 9 11 4 20 4c0 9-5 15-15 15ZM5 19l8-8',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  reopen: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  tag: 'M3 12V3h9l9 9-9 9ZM7.5 7.5h.01',
  box: 'M4 6h16v4H4ZM5.5 10v9h13v-9M10 14h4',
  later: 'M6 3h12M6 21h12M7 3q0 6 5 9q5 3 5 9M17 3q0 6-5 9q-5 3-5 9',
  cal: 'M4 6h16v14H4ZM4 10h16M8 3v4M16 3v4',
  play: 'M7 4l13 8-13 8Z',
  edit: 'M4 20h4L19 9l-4-4L4 16ZM13.5 6.5l4 4',
  more: 'M4 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M11 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M18 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0',
  check: 'M5 12.5l4.5 4.5L19 7',
  x: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4',
  next: 'M9 5l7 7-7 7',
  loc: 'M4 7h16M7 12h10M10 17h4',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5',
  cloudOff: 'M3 3l18 18M8 7.5A5 5 0 0 1 17 10h1a3.5 3.5 0 0 1 2 6.4M17 18H7a4 4 0 0 1-1.6-7.7',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  warn: 'M12 4l9 16H3ZM12 10v4M12 17h.01',
} as const;
export type HIconName = keyof typeof P;

export function HI({ name, size = 18 }: { name: HIconName; size?: number }) {
  return (
    <svg className="hv-i" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name]} />
    </svg>
  );
}
