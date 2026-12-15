import type { QuickAddResult } from './quickadd';
import type { IsoDate } from './time';

/**
 * Bảng "Thêm việc" dùng chung trên điện thoại: chip và câu gõ.
 *
 * Quy ước: chip phản ánh câu gõ ("45 phút #học mai gấp" thì chip thành 45 phút, Học tập, Mai, Gấp).
 * Chip người dùng đã CHẠM thì thắng giá trị đọc từ câu: lựa chọn (`Pick`) lưu kèm giá trị câu lúc chạm (`over`).
 * Ghi đè chỉ còn hiệu lực khi giá trị đọc từ câu vẫn đúng bằng `over`; người dùng gõ lại một giá trị khác trong câu
 * thì giá trị trong câu thắng (và chip đổi theo). Sau khi thêm xong, cha gọi `rebase` để các lựa chọn được NHỚ sang việc kế tiếp
 * (câu đã xóa trống nên `over` về undefined); giá trị đọc từ câu thì không bao giờ được nhớ.
 */
export interface Pick<T> {
  v: T;
  over: unknown;
}

export interface Picks {
  dur: Pick<number> | null;
  /** id nhãn; null = bỏ nhãn */
  lab: Pick<string | null> | null;
  /** ngày; null = chưa xếp */
  day: Pick<IsoDate | null> | null;
  urgent: Pick<boolean> | null;
}

export const NO_PICKS: Picks = { dur: null, lab: null, day: null, urgent: null };

export interface Chips {
  duration: number;
  /** thời lượng do người dùng chọn hoặc đọc từ câu (khác mặc định) */
  durationSet: boolean;
  labelId: string | null;
  /** tên nhãn mới gõ nhưng chưa tồn tại */
  newLabel: string;
  day: IsoDate | null;
  daySet: boolean;
  urgent: boolean;
}

/** Lựa chọn còn hiệu lực với giá trị đọc từ câu hiện tại không. */
const live = <T>(p: Pick<T> | null, parsedVal: unknown): Pick<T> | null => (p && p.over === parsedVal ? p : null);

export interface ChipDefaults {
  duration: number;
  day: IsoDate | null;
}

export function resolveChips(parsed: QuickAddResult | null, picks: Picks, def: ChipDefaults): Chips {
  const p = parsed ?? { title: '' };
  const d = live(picks.dur, p.duration);
  const l = live(picks.lab, p.labelId);
  const y = live(picks.day, p.date);
  const u = live(picks.urgent, p.urgent);
  const labelId = l ? l.v : (p.labelId ?? null);
  const day = y ? y.v : (p.date ?? def.day);
  return {
    duration: d ? d.v : (p.duration ?? def.duration),
    durationSet: Boolean(d) || p.duration !== undefined,
    labelId,
    newLabel: l || p.labelId ? '' : (p.newLabel ?? ''),
    day,
    daySet: day !== null && (Boolean(y) || p.date !== undefined),
    urgent: u ? u.v : Boolean(p.urgent),
  };
}

/**
 * Việc sẽ thêm: câu đã hiểu, chip ghi đè lên.
 * `withDay: false` (mở từ Lịch) giữ nguyên ngày, giờ, lặp mà câu đọc được, vì ngày giờ do khung Lịch quyết định.
 */
export function effectiveTask(parsed: QuickAddResult, picks: Picks, def: ChipDefaults, withDay = true): QuickAddResult {
  const c = resolveChips(parsed, picks, def);
  const out: QuickAddResult = { ...parsed, duration: c.duration };
  if (c.labelId) {
    out.labelId = c.labelId;
    delete out.newLabel;
    if (c.labelId !== parsed.labelId) delete out.guessed;
  } else if (!c.newLabel) {
    delete out.labelId;
    delete out.newLabel;
    delete out.guessed;
  }
  if (c.urgent) out.urgent = true;
  else delete out.urgent;
  if (withDay) {
    if (c.day === null) {
      delete out.date;
      delete out.start;
      delete out.repeat;
    } else out.date = c.day;
  }
  return out;
}

/** Sau khi thêm: giữ các lựa chọn chip, bỏ liên hệ với câu cũ (câu đã trống). */
export function rebase(picks: Picks): Picks {
  const re = <T>(p: Pick<T> | null): Pick<T> | null => (p ? { v: p.v, over: undefined } : null);
  return { dur: re(picks.dur), lab: re(picks.lab), day: re(picks.day), urgent: re(picks.urgent) };
}

export const DUR_CHOICES = [15, 30, 45, 60] as const;

/** "30 phút", "1 giờ", "90 phút" */
export const durChipText = (m: number) => (m % 60 ? `${m} phút` : `${m / 60} giờ`);
