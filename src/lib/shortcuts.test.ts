import { describe, expect, it } from 'vitest';
import { buildShortcuts, createChordHandler, findConflicts, GO_KEYS, isTodayKey, TODAY_KEYS } from './shortcuts';

const body = document.createElement('div');
const input = document.createElement('input');
const ev = (key: string, extra: object = {}, target: EventTarget | null = body) => ({ key, target, ...extra });
const ctx = { path: '/hom-nay', dialogOpen: false };

describe('bộ đăng ký phím tắt', () => {
  it('không có xung đột phím', () => {
    expect(findConflicts(buildShortcuts()).map(([a, b]) => `${a.id}/${b.id}`)).toEqual([]);
  });

  it('phát hiện xung đột khi hai phím chung một tổ hợp trong cùng phạm vi', () => {
    const defs = [
      ...buildShortcuts(),
      { id: 'x1', group: 'Lịch', keys: 'E', desc: 'trùng', owner: 'page' as const, combo: 'e' },
    ];
    expect(findConflicts(defs).length).toBeGreaterThan(0);
    const g = [
      { id: 'a', group: 'Mọi trang', keys: 'Q', desc: '', owner: 'global' as const, combo: 'q' },
      { id: 'b', group: 'Lịch', keys: 'Q', desc: '', owner: 'page' as const, combo: 'q' },
    ];
    expect(findConflicts(g)).toHaveLength(1);
  });

  it('mọi phím G đều có trong danh sách và không trùng chữ', () => {
    const keys = GO_KEYS.map((g) => g.key);
    expect(new Set(keys).size).toBe(keys.length);
    const ids = buildShortcuts().map((s) => s.id);
    for (const k of keys) expect(ids).toContain(`go-${k}`);
  });
});

describe('createChordHandler', () => {
  it('G rồi chữ cái chuyển trang', () => {
    const h = createChordHandler();
    expect(h(ev('g'), ctx)).toEqual({ type: 'pending' });
    expect(h(ev('l'), ctx)).toEqual({ type: 'go', path: '/lich' });
    h(ev('g'), ctx);
    expect(h(ev('H'), ctx)).toEqual({ type: 'go', path: '/hom-nay' });
  });

  it('quá hạn thì G bị bỏ, chữ cái đứng một mình không làm gì', () => {
    let t = 0;
    const h = createChordHandler({ now: () => t, timeoutMs: 1000 });
    h(ev('g'), ctx);
    t = 1500;
    expect(h(ev('l'), ctx)).toBeNull();
  });

  it('bỏ qua khi đang gõ, khi có Ctrl/Meta/Alt, khi đang soạn chữ và khi có hộp thoại', () => {
    const h = createChordHandler();
    expect(h(ev('g', {}, input), ctx)).toBeNull();
    expect(h(ev('n', {}, input), ctx)).toBeNull();
    expect(h(ev('g', { ctrlKey: true }), ctx)).toBeNull();
    expect(h(ev('g', { metaKey: true }), ctx)).toBeNull();
    expect(h(ev('g', { isComposing: true }), ctx)).toBeNull();
    expect(h(ev('n'), { path: '/hom-nay', dialogOpen: true })).toBeNull();
    h(ev('g'), ctx);
    expect(h(ev('l', {}, input), ctx)).toBeNull();
  });

  it('N thêm việc, trừ trang tự xử lý N', () => {
    const h = createChordHandler();
    expect(h(ev('n'), ctx)).toEqual({ type: 'add' });
    expect(h(ev('n'), { path: '/lich', dialogOpen: false })).toBeNull();
    expect(h(ev('n'), { path: '/hop-viec', dialogOpen: false })).toBeNull();
  });
});

describe('phím riêng của Hôm nay (F, D, V, 1 đến 4)', () => {
  it('có trong bảng phím tắt, thuộc nhóm Hôm nay, và không xung đột với phím chung', () => {
    const defs = buildShortcuts();
    const today = defs.filter((d) => d.group === 'Hôm nay');
    expect(today.map((d) => d.keys)).toEqual(['F', 'D', 'V', '1 đến 4']);
    expect(findConflicts(defs)).toEqual([]);
    // D đứng một mình khác với G D (chuyển trang): hai tổ hợp riêng
    expect(defs.find((d) => d.id === 'go-d')?.combo).toBe('g d');
    expect(defs.find((d) => d.id === 'today-d')?.combo).toBe('d');
  });

  it('nhận đúng bảy phím khi không có phím bổ trợ', () => {
    for (const k of TODAY_KEYS) expect(isTodayKey(ev(k))).toBe(true);
    expect(isTodayKey(ev('F'))).toBe(true);
    expect(isTodayKey(ev('5'))).toBe(false);
    expect(isTodayKey(ev('x'))).toBe(false);
  });

  it('bỏ qua khi đang gõ, có Ctrl hoặc Alt, đang soạn chữ, hoặc có hộp thoại mở', () => {
    expect(isTodayKey(ev('f', {}, input))).toBe(false);
    expect(isTodayKey(ev('d', { ctrlKey: true }))).toBe(false);
    expect(isTodayKey(ev('v', { metaKey: true }))).toBe(false);
    expect(isTodayKey(ev('1', { isComposing: true }))).toBe(false);
    expect(isTodayKey(ev('f'), true)).toBe(false);
    const dlg = document.createElement('div');
    dlg.setAttribute('aria-modal', 'true');
    document.body.appendChild(dlg);
    expect(isTodayKey(ev('f'))).toBe(false);
    dlg.remove();
  });

  it('G rồi D vẫn là chuyển trang, không bị nuốt thành phím D của Hôm nay', () => {
    const h = createChordHandler();
    h(ev('g'), ctx);
    expect(h(ev('d'), ctx)).toEqual({ type: 'go', path: '/hop-viec?xem=de-sau' });
    expect(h(ev('d'), ctx)).toBeNull();
  });
});
