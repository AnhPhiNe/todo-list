import type { ClockInfo, Habit, HabitStage, Priority, TimeSlot } from '../types';

export const HCOLS = ['#d44d2a', '#1c7d4b', '#165e6b', '#c9730c', '#a84452'] as const;

export const SPECIES_META = [
  { id: 0 as const, name: 'Mẫu đơn san hô', desc: '2 tầng cánh xếp xen kẽ · nhụy vàng hạt ngọc' },
  { id: 1 as const, name: 'Cúc nắng lục bảo', desc: '24 tia vàng rực · đài lá lục bảo có gân' },
  { id: 2 as const, name: 'Hoa chuông lam ngọc', desc: 'Chùm 3 đóa chuông rủ · nhụy vàng óng' },
  { id: 3 as const, name: 'Sen trăng hổ phách', desc: '3 tầng cánh xếp lớp · tâm sao mật ong' },
];

export const PRIO_ORD: Record<Priority, number> = { high: 0, mid: 1, low: 2 };
export const PRIO_LABEL: Record<Priority, string> = { high: 'Ưu tiên', mid: 'Vừa', low: 'Thường' };

export const SLOTS = [
  { k: 0 as TimeSlot, name: 'Buổi sáng', short: 'Sáng', hrs: '05:00 – 12:00', defTime: '09:00', cVar: 'var(--morn)', softVar: 'var(--morn-soft)' },
  { k: 1 as TimeSlot, name: 'Buổi chiều', short: 'Chiều', hrs: '12:00 – 18:00', defTime: '15:00', cVar: 'var(--aft)', softVar: 'var(--aft-soft)' },
  { k: 2 as TimeSlot, name: 'Buổi tối', short: 'Tối', hrs: '18:00 – 23:00', defTime: '20:30', cVar: 'var(--eve)', softVar: 'var(--eve-soft)' },
];

export const SKY_MODES = [
  { k: 'auto' as const, t: 'Tự động' },
  { k: 'dawn' as const, t: 'Bình minh', h: 6.5, clock: '06:30', slot: 0 as TimeSlot, dayPct: 8 },
  { k: 'day' as const, t: 'Ban ngày', h: 14.5, clock: '14:30', slot: 1 as TimeSlot, dayPct: 53 },
  { k: 'dusk' as const, t: 'Hoàng hôn', h: 18.2, clock: '18:15', slot: 2 as TimeSlot, dayPct: 74 },
  { k: 'night' as const, t: 'Ban đêm', h: 21.5, clock: '21:30', slot: 2 as TimeSlot, dayPct: 92 },
];

export const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
export const WD_FULL = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
export const MON_WD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export function clamp(v: number, a: number, b: number): number {
  return Math.min(b, Math.max(a, v));
}

export function getTodayDate(): Date {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  return d;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getTodayKey(): string {
  return dateKey(getTodayDate());
}

export function getMondayIndex(d: Date): number {
  return (d.getDay() + 6) % 7;
}

export function getWeekDates(weekOffset = 0): Date[] {
  const td = getTodayDate();
  const tdIdx = getMondayIndex(td);
  const mon = addDays(td, -tdIdx + weekOffset * 7);
  return [...Array(7)].map((_, i) => addDays(mon, i));
}

export function formatShortDate(d: Date): string {
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

export function formatDateOffsetLabel(offset: number): { main: string; sub: string; dk: string } {
  const d = addDays(getTodayDate(), offset);
  const dk = dateKey(d);
  const sub = `${WD_FULL[d.getDay()]}, ${formatShortDate(d)}`;
  if (offset === 0) return { main: 'Hôm nay', sub, dk };
  if (offset === -1) return { main: 'Hôm qua', sub, dk };
  if (offset === 1) return { main: 'Ngày mai', sub, dk };
  return { main: `${WD[d.getDay()]} · ${formatShortDate(d)}`, sub, dk };
}

export function fmtDur(m: number): string {
  if (!m) return '0p';
  if (m < 60) return `${m}p`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}g ${r}p` : `${h}g`;
}

export function fmtClock(sec: number): string {
  const safe = Math.max(0, sec);
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

export function slotFromTime(tm: string): TimeSlot {
  const h = parseInt((tm || '09:00').split(':')[0], 10);
  return h < 12 ? 0 : h < 18 ? 1 : 2;
}

export function timeToMins(tm: string): number {
  const parts = (tm || '09:00').split(':');
  const h = parseInt(parts[0] || '9', 10) || 0;
  const m = parseInt(parts[1] || '0', 10) || 0;
  return h * 60 + m;
}

export function minsToTime(totalMins: number): string {
  const wrapped = ((Math.round(totalMins) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function calcEndTime(startTime: string, durationMins = 30): string {
  return minsToTime(timeToMins(startTime) + durationMins);
}

export interface SmartParsedInput {
  cleanText: string;
  detectedTime: string | null;
  detectedSlot: TimeSlot | null;
  detectedDuration: number | null;
  detectedPrio: Priority | null;
  detectedRepeat: 'daily' | 'weekdays' | null;
}

export function parseSmartTaskInput(raw: string): SmartParsedInput {
  let working = raw;
  let detectedTime: string | null = null;
  let detectedDuration: number | null = null;
  let detectedPrio: Priority | null = null;
  let detectedRepeat: 'daily' | 'weekdays' | null = null;

  // 1. Detect time patterns like "14:30", "9:15", "14h30", "9h"
  const timeRegex = /(?:^|\s)(?:lúc\s+)?([01]?\d|2[0-3])(?:[:h]([0-5]\d))?(?=\s|$)/i;
  const tmMatch = working.match(timeRegex);
  if (tmMatch) {
    const rawToken = tmMatch[0].trim();
    // Only treat bare single number as hour if it has ':' or 'h'
    if (rawToken.includes(':') || /h/i.test(rawToken)) {
      const hh = String(parseInt(tmMatch[1], 10)).padStart(2, '0');
      const mm = tmMatch[2] ? tmMatch[2] : '00';
      detectedTime = `${hh}:${mm}`;
      working = working.replace(tmMatch[0], ' ');
    }
  }

  // 2. Detect duration patterns like "15p", "25p", "30p", "45p", "60p", "90p", "1g", "1h30p"
  const durRegex = /(?:^|\s)(\d{1,3})\s*(?:p|phút|phut|min)(?=\s|$)/i;
  const durMatch = working.match(durRegex);
  if (durMatch) {
    const val = parseInt(durMatch[1], 10);
    if (val >= 5 && val <= 300) {
      detectedDuration = val;
      working = working.replace(durMatch[0], ' ');
    }
  }

  // 3. Detect priority keywords "!ưu tiên", "!cao", "!gap", "!!"
  const prioRegex = /(?:^|\s)(?:!!|!ưu tiên|!uutien|!cao|!gấp)(?=\s|$)/i;
  const prioMatch = working.match(prioRegex);
  if (prioMatch) {
    detectedPrio = 'high';
    working = working.replace(prioMatch[0], ' ');
  }

  // 4. Detect repeat keywords "@hàng ngày", "@moi ngay", "@t2-t6"
  const repDailyRegex = /(?:^|\s)(?:@hàng ngày|@hang ngay|@mỗi ngày|@daily)(?=\s|$)/i;
  const repWkRegex = /(?:^|\s)(?:@t2-t6|@ngày thường|@weekdays)(?=\s|$)/i;
  if (repDailyRegex.test(working)) {
    detectedRepeat = 'daily';
    working = working.replace(repDailyRegex, ' ');
  } else if (repWkRegex.test(working)) {
    detectedRepeat = 'weekdays';
    working = working.replace(repWkRegex, ' ');
  }

  const cleanText = working.replace(/\s+/g, ' ').trim();
  const detectedSlot = detectedTime ? slotFromTime(detectedTime) : null;

  return {
    cleanText: cleanText || raw.trim(),
    detectedTime,
    detectedSlot,
    detectedDuration,
    detectedPrio,
    detectedRepeat,
  };
}

export function periodFromHour(h: number): ClockInfo['period'] {
  return h >= 5 && h < 8 ? 'dawn' : h >= 8 && h < 17 ? 'day' : h >= 17 && h < 19 ? 'dusk' : 'night';
}

export function getClockInfo(skyMode: number): ClockInfo {
  const m = SKY_MODES[skyMode % SKY_MODES.length];
  if (m.k !== 'auto') {
    return { h: m.h, period: m.k, label: m.t, slot: m.slot, clock: m.clock, dayPct: m.dayPct };
  }
  const now = new Date();
  const hr = now.getHours();
  const mn = now.getMinutes();
  const h = hr + mn / 60;
  const clock = `${String(hr).padStart(2, '0')}:${String(mn).padStart(2, '0')}`;
  const slot: TimeSlot = hr < 12 ? 0 : hr < 18 ? 1 : 2;
  const dayPct = clamp(Math.round(((h - 5) / 18) * 100), 0, 100);
  return { h, period: periodFromHour(h), label: m.t, slot, clock, dayPct };
}

export function getGreeting(h: number): string {
  return h < 11 ? 'Chào buổi sáng' : h < 14 ? 'Chào buổi trưa' : h < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
}

export function isHabitDoneOrFrozen(h: Habit, dk: string): boolean {
  return Boolean(h.log[dk] || h.freezeLog?.[dk]);
}

export function getFreezesUsedLast7Days(h: Habit): number {
  const td = getTodayDate();
  let cnt = 0;
  for (let i = 0; i < 7; i++) {
    if (h.freezeLog?.[dateKey(addDays(td, -i))]) cnt++;
  }
  return cnt;
}

export function getStreak(h: Habit): number {
  let n = 0;
  let d = getTodayDate();
  if (!isHabitDoneOrFrozen(h, dateKey(d))) d = addDays(d, -1);
  while (isHabitDoneOrFrozen(h, dateKey(d))) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export function getBestStreak(h: Habit, spanDays = 28): number {
  const td = getTodayDate();
  let best = 0;
  let cur = 0;
  for (let i = spanDays - 1; i >= 0; i--) {
    if (isHabitDoneOrFrozen(h, dateKey(addDays(td, -i)))) {
      cur++;
      best = Math.max(best, cur);
    } else {
      cur = 0;
    }
  }
  return best;
}

export function getHabitStage(h: Habit): HabitStage {
  const td = getTodayDate();
  const tk = dateKey(td);
  const yk = dateKey(addDays(td, -1));
  const s = getStreak(h);
  const on = !!h.log[tk];
  const frozenToday = Boolean(!on && h.freezeLog?.[tk]);
  const yest = isHabitDoneOrFrozen(h, yk);
  if (frozenToday) {
    return { s, st: s >= 7 ? 'gold' : s >= 3 ? 'bloom' : 'sprout', lbl: 'Đang nghỉ dưỡng · giữ chuỗi', frozenToday: true };
  }
  if (on) {
    if (s >= 7) return { s, st: 'gold', lbl: 'Nở rộ hoàng kim' };
    if (s >= 3) return { s, st: 'bloom', lbl: 'Hoa đang nở rộ' };
    return { s, st: 'sprout', lbl: `Mới hé nở · ngày ${s}` };
  }
  if (yest) return { s, st: 'bud', lbl: `Sẵn sàng nối ngày ${s + 1}` };
  return { s: 0, st: 'wilt', lbl: 'Cây đang khát nước' };
}

export function getNiceScale(vals: number[], goal: number) {
  const mx = Math.max(...vals, goal);
  let ceiling: number;
  let ticks: number[];
  if (mx <= 120) { ceiling = 120; ticks = [0, 40, 80, 120]; }
  else if (mx <= 180) { ceiling = 180; ticks = [0, 60, 120, 180]; }
  else if (mx <= 240) { ceiling = 240; ticks = [0, 60, 120, 180, 240]; }
  else if (mx <= 360) { ceiling = 360; ticks = [0, 120, 240, 360]; }
  else {
    const hrs = Math.ceil(mx / 120) * 2;
    ceiling = hrs * 60;
    ticks = [0, ceiling / 3, (ceiling * 2) / 3, ceiling];
  }
  const fmtTick = (v: number) => (ceiling >= 240 ? (v === 0 ? '0' : `${Math.round(v / 60)}g`) : `${v}p`);
  return { ceiling, ticks, fmtTick };
}
