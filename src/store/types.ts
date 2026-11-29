import { z } from 'zod';

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const repeatCadenceSchema = z.enum(['daily', 'weekly']);
export type RepeatCadence = z.infer<typeof repeatCadenceSchema>;

export const MAX_SERIES_TITLE = 300;

const taskSeriesSchema = z.object({
  id: z.string(),
  title: z.string().min(1).max(MAX_SERIES_TITLE),
  labelId: z.string(),
  duration: z.number().int().min(1).max(1440),
  start: z.number().int().min(0).max(1439).optional(),
  firstDate: isoDate,
  cadence: repeatCadenceSchema,
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
  until: isoDate.optional(),
  skipped: z.array(isoDate),
});
export type TaskSeries = z.infer<typeof taskSeriesSchema>;

/**
 * Khi đọc, một chuỗi lặp hỏng chỉ bị bỏ chứ không làm hỏng cả AppData (việc, Nhật ký... vẫn còn).
 * Tiêu đề quá dài (bản cũ từng cho nhập dài hơn) được cắt thay vì bỏ cả chuỗi.
 */
const tolerantSeriesList = z.unknown().transform((value): TaskSeries[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  return value.flatMap((item): TaskSeries[] => {
    const candidate =
      item && typeof item === 'object' && typeof (item as { title?: unknown }).title === 'string'
        ? { ...item, title: (item as { title: string }).title.slice(0, MAX_SERIES_TITLE) }
        : item;
    const parsed = taskSeriesSchema.safeParse(candidate);
    return parsed.success ? [parsed.data] : [];
  });
});
export type RepeatRule = Pick<TaskSeries, 'cadence' | 'weekdays' | 'until'>;

export const labelSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  color: z.string(),
  /** nhãn gốc không xóa được */
  core: z.boolean().optional(),
});
export type Label = z.infer<typeof labelSchema>;

export const taskSchema = z.object({
  id: z.string(),
  title: z.string().min(1),
  labelId: z.string(),
  /** thời lượng dự kiến, phút */
  duration: z.number().int().positive(),
  /** inbox: chưa xếp lịch; scheduled: đã có ngày giờ; done: xong; later: để sau */
  status: z.enum(['inbox', 'scheduled', 'done', 'later']),
  /** ngày đã xếp lịch */
  date: isoDate.optional(),
  /** giờ bắt đầu, phút từ 0h */
  start: z.number().int().min(0).max(1439).optional(),
  /** hạn chót */
  due: isoDate.optional(),
  /** giờ của hạn chót, phút từ 0h */
  dueTime: z.number().int().min(0).max(1439).optional(),
  urgent: z.boolean().optional(),
  createdAt: isoDate,
  /** ngày việc được đánh dấu xong (đặt tự động) */
  doneAt: isoDate.optional(),
  /** khối nhắc này đến từ thói quen nào */
  habitId: z.string().optional(),
  repeatSeriesId: z.string().optional(),
  repeatOn: isoDate.optional(),
  /** số lần việc đã có ngày giờ bị dời sang ngày giờ khác (chỉ đếm từ khi có tính năng này; không gửi cho Trợ lý) */
  moves: z.number().int().min(0).optional(),
});
export type Task = z.infer<typeof taskSchema>;

export const habitSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  labelId: z.string(),
  /** số buổi mỗi tuần */
  perWeek: z.number().int().min(1).max(7),
  /** giờ nhắc "HH:MM" */
  at: z.string().optional(),
  log: z.record(z.string(), z.literal(true)),
});
export type Habit = z.infer<typeof habitSchema>;

export const focusSessionSchema = z.object({
  id: z.string(),
  date: isoDate,
  start: z.number().int().min(0).max(1439),
  minutes: z.number().int().positive(),
  title: z.string(),
  labelId: z.string(),
});
export type FocusSession = z.infer<typeof focusSessionSchema>;

export const journalEntrySchema = z.object({
  date: isoDate,
  /** 0 mệt, 1 hơi chán, 2 bình thường, 3 ổn, 4 tuyệt */
  mood: z.number().int().min(0).max(4),
  answers: z.array(z.string()),
  free: z.string().optional(),
});
export type JournalEntry = z.infer<typeof journalEntrySchema>;

export const goalSchema = z.object({
  id: z.string(),
  title: z.string().min(1),
  why: z.string().optional(),
  doneWhen: z.string().optional(),
  labelId: z.string(),
  /** ngày bắt đầu, để tính nhịp độ so với thời gian */
  start: isoDate.optional(),
  due: isoDate.optional(),
  /** số giờ mỗi tuần dành cho mục tiêu */
  hours: z.number().positive().optional(),
  done: z.boolean().optional(),
  milestones: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      due: isoDate.optional(),
      tasks: z.array(
        z.object({
          id: z.string(),
          title: z.string(),
          done: z.boolean(),
          date: isoDate.optional(),
          /** việc thật trong kho khi đã đưa vào Hộp việc; xong theo việc thật */
          taskId: z.string().optional(),
          /** Nhịp mới đề xuất, chưa được nhận */
          suggested: z.boolean().optional(),
        }),
      ),
    }),
  ),
});
export type Goal = z.infer<typeof goalSchema>;

export const NOTIFY_LEADS = [5, 10, 15, 30] as const;
export type NotifyLead = (typeof NOTIFY_LEADS)[number];

/** Thông báo nhắc việc và thói quen. Không có thì coi như tắt, báo trước 10 phút, nhắc cả thói quen. */
export const notifySchema = z.object({
  enabled: z.boolean(),
  leadMinutes: z.union([z.literal(5), z.literal(10), z.literal(15), z.literal(30)]),
  habits: z.boolean(),
});
export type NotifySettings = z.infer<typeof notifySchema>;

export const settingsSchema = z.object({
  glass: z.enum(['trong', 'canbang', 'dam']),
  focusGoalMinutes: z.number().int().positive(),
  displayName: z.string().trim().max(20).optional(),
  notify: notifySchema.optional(),
});
export type Settings = z.infer<typeof settingsSchema>;

export const DAY_CODES = ['t2', 't3', 't4', 't5', 't6', 't7', 'cn'] as const;

/** Luật đo được của một điều Nhịp nhớ. Phút tính từ 0h. Khớp agent/app/schemas.py (Rule). */
export const memoryRuleSchema = z.object({
  /** no_after: không kết thúc sau end; no_before: không bắt đầu trước start; day_off: nghỉ cả ngày; busy: bận lặp lại */
  type: z.enum(['no_after', 'no_before', 'day_off', 'busy']),
  days: z.array(z.enum(DAY_CODES)).optional(),
  start: z.number().int().min(0).max(1440).optional(),
  end: z.number().int().min(0).max(1440).optional(),
});
export type MemoryRule = z.infer<typeof memoryRuleSchema>;

/** Một điều Trợ lý nhớ về người dùng; chỉ có khi người dùng duyệt. */
export const memorySchema = z.object({
  id: z.string(),
  text: z.string().min(1).max(200),
  /** rule: app và Trợ lý tự áp; pref: sở thích Trợ lý cân nhắc */
  kind: z.enum(['rule', 'pref']),
  rule: memoryRuleSchema.optional(),
  createdAt: isoDate,
});
export type Memory = z.infer<typeof memorySchema>;
export const MAX_MEMORIES = 30;

export const appDataSchema = z.object({
  labels: z.array(labelSchema),
  tasks: z.array(taskSchema),
  habits: z.array(habitSchema),
  goals: z.array(goalSchema),
  focus: z.array(focusSessionSchema),
  journal: z.array(journalEntrySchema),
  settings: settingsSchema,
  /** điều Trợ lý nhớ; bản lưu cũ chưa có thì là danh sách rỗng. Trần MAX_MEMORIES kiểm khi thêm, không kiểm khi đọc để không mất dữ liệu */
  memories: z.array(memorySchema).default([]),
  taskSeries: tolerantSeriesList.optional(),
});
export type AppData = z.infer<typeof appDataSchema>;
