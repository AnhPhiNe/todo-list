import type { IsoDate } from '../lib/time';
import { z } from 'zod';

/**
 * Tương thích tiến (P6): mọi đối tượng của AppData dùng `z.looseObject` để KHÔNG xóa trường lạ do bản mới hơn thêm.
 * Các kiểu chứa object lồng nhau được khai báo tường minh từ kiểu sạch (không rò `[x: string]: unknown`), nên phần còn lại của app giữ kiểu chặt.
 *
 * QUY TẮC TƯƠNG THÍCH DỮ LIỆU cho các bản sau:
 * - Chỉ thêm trường mới tùy chọn; không đổi kiểu hay xóa nghĩa của trường cũ.
 * - KHÔNG thêm giá trị enum mới cho tới khi mọi máy đã cập nhật bản có P6 (không xây cơ chế cách ly cho giá trị enum lạ).
 */
type Shape<S extends z.ZodRawShape> = z.infer<z.ZodObject<S>>;

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/**
 * Trường số tùy chọn thêm sau (nhắc riêng, lặp cách tuần, hằng tháng): schema cố ý lỏng (mọi số) để một giá trị lạ từ bản
 * mới hơn không làm cả việc / cả AppData / cả chuỗi bị bỏ khi đọc; giá trị không hợp lệ được bỏ qua lúc dùng
 * (seriesInterval, seriesMonthDay, validRemind).
 */
const looseNumber = z.number().optional();
export const repeatCadenceSchema = z.enum(['daily', 'weekly']);
export type RepeatCadence = z.infer<typeof repeatCadenceSchema>;

export const MAX_SERIES_TITLE = 300;

/**
 * Lặp cách tuần và hằng tháng KHÔNG thêm giá trị mới cho `cadence` (bản cũ đọc bằng tolerantSeriesList sẽ BỎ cả chuỗi có
 * cadence lạ; lần lưu kế tiếp của máy cũ thiếu chuỗi đó và cloudMerge coi là "đã xóa" ở máy cũ, rồi xóa luôn ở mọi máy).
 * Thay vào đó là trường tùy chọn trên giá trị cũ, nên máy chưa cập nhật vẫn giữ nguyên chuỗi (looseObject giữ trường lạ):
 * - Mỗi N tuần: `cadence: 'weekly'`, `weekdays`, `interval: N` (2..4 trong giao diện). Tuần mốc là tuần (thứ 2–CN) chứa
 *   `firstDate`; buổi chỉ rơi vào các tuần cách tuần mốc bội số của N. Máy cũ hiểu thành hằng tuần.
 * - Hằng tháng: `cadence: 'weekly'`, `weekdays: [thứ của firstDate]`, `monthDay: D` (1..31). Mỗi tháng một buổi vào ngày D;
 *   tháng không có ngày D (31/4, 30/2...) thì vào NGÀY CUỐI THÁNG đó, tháng sau lại về đúng ngày D. `weekdays` và `interval`
 *   bị bỏ qua khi có `monthDay`. Máy cũ hiểu thành hằng tuần vào thứ của ngày đầu tiên.
 * Máy cũ có thể đã tạo bản ghi buổi lặp theo cách hiểu hằng tuần; bản mới tự dọn các buổi thừa còn đúng mẫu (chưa sửa,
 * chưa xong) khi mở lịch (xem pruneStrayOccurrences trong repeat.ts), buổi đã sửa riêng hay đã xong thì giữ, buổi đúng
 * `firstDate` của chuỗi cũng luôn giữ.
 * RỦI RO CÒN LẠI khi dùng lẫn bản cũ: máy cũ dời ("từ buổi này trở đi") hay đổi lịch một chuỗi cách tuần / hằng tháng thì
 * viết lại `firstDate` / `weekdays` theo cách hiểu hằng tuần nhưng vẫn chép `interval` / `monthDay` của chuỗi gốc sang chuỗi
 * mới (spread). Kết quả: chuỗi cách tuần đổi tuần mốc theo ngày được dời tới (có thể lệch pha so với ý người dùng), chuỗi
 * hằng tháng giữ ngày D cũ dù người dùng đã dời sang ngày khác (buổi được dời vẫn giữ vì đúng `firstDate`, các tháng sau về
 * ngày D). Máy mới không tự sửa được vì không phân biệt được với chuỗi tạo đúng; người dùng sửa lại sau khi cập nhật app.
 */
const taskSeriesShape = {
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
  /** lặp mỗi N tuần (chỉ với cadence 'weekly' khi không có monthDay), tuần mốc là tuần chứa firstDate; thiếu = mỗi tuần. Đọc qua seriesInterval */
  interval: looseNumber,
  /** có thì chuỗi lặp HẰNG THÁNG vào ngày này (1..31); tháng không có ngày đó thì vào ngày cuối tháng. Đọc qua seriesMonthDay */
  monthDay: looseNumber,
  /** nhắc trước bao nhiêu phút cho mọi buổi của chuỗi (0 = đúng giờ); thiếu = theo cài đặt chung. Đọc qua validRemind */
  remindBefore: looseNumber,
};
const taskSeriesSchema = z.looseObject(taskSeriesShape);
export type TaskSeries = Shape<typeof taskSeriesShape>;
export type RepeatRule = Pick<TaskSeries, 'cadence' | 'weekdays' | 'until' | 'interval' | 'monthDay'>;

/**
 * Khi đọc, một chuỗi lặp hỏng chỉ bị bỏ chứ không làm hỏng cả AppData (việc, Nhật ký... vẫn còn).
 * Tiêu đề quá dài (bản cũ từng cho nhập dài hơn) được cắt thay vì bỏ cả chuỗi; mọi trường lạ trên chuỗi hợp lệ vẫn được giữ nguyên.
 */
const tolerantSeriesList = z.unknown().transform((value): TaskSeries[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  return value.flatMap((item): TaskSeries[] => {
    const candidate =
      item && typeof item === 'object' && !Array.isArray(item) && typeof (item as { title?: unknown }).title === 'string'
        ? { ...item, title: (item as { title: string }).title.slice(0, MAX_SERIES_TITLE) }
        : item;
    const parsed = taskSeriesSchema.safeParse(candidate);
    return parsed.success ? [parsed.data] : [];
  });
});

const labelShape = {
  id: z.string(),
  name: z.string().min(1),
  color: z.string(),
  /** nhãn gốc không xóa được */
  core: z.boolean().optional(),
};
export const labelSchema = z.looseObject(labelShape);
export type Label = Shape<typeof labelShape>;

const subtaskShape = {
  id: z.string(),
  title: z.string().min(1),
  done: z.boolean(),
};
export const subtaskSchema = z.looseObject(subtaskShape);
export type Subtask = Shape<typeof subtaskShape>;

const taskLinkShape = {
  title: z.string().optional(),
  url: z.string().min(1),
};
export const taskLinkSchema = z.looseObject(taskLinkShape);
export type TaskLink = Shape<typeof taskLinkShape>;

const taskShape = {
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
  /** nhắc trước bao nhiêu phút (0 = đúng giờ, tối đa 1440); thiếu = theo cài đặt chung `notify.leadMinutes`. Đọc qua validRemind */
  remindBefore: looseNumber,
  /** số lần việc đã có ngày giờ bị dời sang ngày giờ khác (chỉ đếm từ khi có tính năng này; không gửi cho Trợ lý) */
  moves: z.number().int().min(0).optional(),
  /** ghi chú ngắn cho việc */
  note: z.string().optional(),
  /** danh sách đường dẫn tham chiếu (Google Docs, Meet, Figma...) */
  links: z.array(taskLinkSchema).optional(),
  /** các bước nhỏ (checklist con trong 1 việc) */
  subtasks: z.array(subtaskSchema).optional(),
  /** ghim lên đầu Hộp việc (tùy chọn; dữ liệu cũ không có trường này vẫn mở bình thường) */
  pinned: z.boolean().optional(),
};
export const taskSchema = z.looseObject(taskShape);
export type Task = Shape<typeof taskShape>;

const habitShape = {
  id: z.string(),
  name: z.string().min(1),
  labelId: z.string(),
  /** số buổi mỗi tuần */
  perWeek: z.number().int().min(1).max(7),
  /** giờ nhắc "HH:MM" */
  at: z.string().optional(),
  log: z.record(z.string(), z.literal(true)),
  /** mục tiêu mà thói quen này giúp đạt (tùy chọn). Trỏ tới mục tiêu đã bị xóa thì coi như chưa gắn (xem goalOfHabit) */
  goalId: z.string().optional(),
};
export const habitSchema = z.looseObject(habitShape);
export type Habit = Shape<typeof habitShape>;

const focusSessionShape = {
  id: z.string(),
  date: isoDate,
  start: z.number().int().min(0).max(1439),
  minutes: z.number().int().positive(),
  title: z.string(),
  labelId: z.string(),
};
export const focusSessionSchema = z.looseObject(focusSessionShape);
export type FocusSession = Shape<typeof focusSessionShape>;

const journalEntryShape = {
  date: isoDate,
  /** 0 mệt, 1 hơi chán, 2 bình thường, 3 ổn, 4 tuyệt */
  mood: z.number().int().min(0).max(4),
  answers: z.array(z.string()),
  free: z.string().optional(),
};
export const journalEntrySchema = z.looseObject(journalEntryShape);
export type JournalEntry = Shape<typeof journalEntryShape>;

const goalTaskShape = {
  id: z.string(),
  title: z.string(),
  done: z.boolean(),
  date: isoDate.optional(),
  /** việc thật trong kho khi đã đưa vào Hộp việc; xong theo việc thật */
  taskId: z.string().optional(),
  /** Nhịp mới đề xuất, chưa được nhận */
  suggested: z.boolean().optional(),
  /** thời lượng người dùng đặt (phút); chưa đặt thì không đoán */
  duration: z.number().int().positive().optional(),
};
export const goalTaskSchema = z.looseObject(goalTaskShape);
export type GoalTask = {
  id: string;
  title: string;
  done: boolean;
  date?: string;
  taskId?: string;
  suggested?: boolean;
  duration?: number;
};

const goalMilestoneShape = {
  id: z.string(),
  title: z.string(),
  due: isoDate.optional(),
  tasks: z.array(goalTaskSchema),
};
export const goalMilestoneSchema = z.looseObject(goalMilestoneShape);
export type GoalMilestone = {
  id: string;
  title: string;
  due?: string;
  tasks: GoalTask[];
};

const goalShape = {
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
  milestones: z.array(goalMilestoneSchema),
};
export const goalSchema = z.looseObject(goalShape);
export type Goal = {
  id: string;
  title: string;
  why?: string;
  doneWhen?: string;
  labelId: string;
  start?: string;
  due?: string;
  hours?: number;
  done?: boolean;
  milestones: GoalMilestone[];
};

export const NOTIFY_LEADS = [5, 10, 15, 30] as const;
/** Mức chọn nhanh cho nhắc riêng từng việc / chuỗi (phút): đúng giờ, các mức của cài đặt chung, 1 giờ, 1 ngày. */
export const REMIND_CHOICES = [0, ...NOTIFY_LEADS, 60, 1440] as const;
export type NotifyLead = (typeof NOTIFY_LEADS)[number];
export const DIGEST_TIMES = [390, 420, 450, 480] as const;

/**
 * Thông báo nhắc việc và thói quen. Không có thì coi như tắt, báo trước 10 phút, nhắc cả thói quen.
 * `leadMinutes` nhận mọi số phút nguyên hợp lệ (`0..1440`), kể cả mức ngoài danh sách chọn nhanh `NOTIFY_LEADS`.
 */
const notifyShape = {
  enabled: z.boolean(),
  leadMinutes: z.number().int().min(0).max(1440),
  habits: z.boolean(),
  /** gửi thẻ tóm tắt lịch trình trong ngày ra màn hình khóa mỗi sáng */
  morningDigest: z.boolean().optional(),
  /** giờ gửi tóm tắt buổi sáng, phút từ 0h (mặc định 450 = 07:30) */
  digestMinutes: z.number().int().min(0).max(1439).optional(),
  /** hiện số việc hôm nay chưa xong trên biểu tượng app (mặc định bật) */
  badge: z.boolean().optional(),
};
export const notifySchema = z.looseObject(notifyShape);
export type NotifySettings = Shape<typeof notifyShape>;

/** Hạng tập trung: cao là hạng cao nhất đã xem cảnh Lên hạng (0 đến 7, không tụt), tat là ẩn hẳn hạng và sao. */
const hangShape = {
  cao: z.number().int().min(0).max(7).optional(),
  tat: z.boolean().optional(),
};
export const hangSchema = z.looseObject(hangShape);
export type HangSettings = Shape<typeof hangShape>;

const settingsShape = {
  /** app chưa đọc trường này ở đâu; giữ nguyên chuỗi để bản mới thêm kiểu kính khác vẫn không làm hỏng dữ liệu */
  glass: z.string(),
  focusGoalMinutes: z.number().int().positive(),
  displayName: z.string().trim().optional(),
  notify: notifySchema.optional(),
  /** cảnh nền: 'auto' là theo giờ, không có là cảnh mặc định (lib/canh.ts); chọn tay thì giữ nguyên cảnh đó. Dữ liệu cũ không có trường này. */
  canh: z.enum(['auto', 'dawn', 'day', 'sunset', 'rain', 'night']).optional(),
  /** cảnh Mùa đông là canh 'rain' cộng cờ này: bản app cũ không đọc được giá trị lạ trong enum trên, nên nó chỉ thấy Chiều mưa (lib/canh.ts) */
  canhDong: z.boolean().optional(),
  /** hiệu ứng cảnh (hoa rơi, mưa…): đầy đủ, nhẹ (mặc định) hoặc tắt. Sprint S0 chỉ lưu giá trị. */
  hieuUng: z.enum(['full', 'light', 'off']).optional(),
  hang: hangSchema.optional(),
};
export const settingsSchema = z.looseObject(settingsShape);
export type Settings = {
  glass: string;
  focusGoalMinutes: number;
  displayName?: string;
  notify?: NotifySettings;
  canh?: 'auto' | 'dawn' | 'day' | 'sunset' | 'rain' | 'night';
  canhDong?: boolean;
  hieuUng?: 'full' | 'light' | 'off';
  hang?: HangSettings;
};

export const DAY_CODES = ['t2', 't3', 't4', 't5', 't6', 't7', 'cn'] as const;

/** Luật đo được của một điều Nhịp nhớ. Phút tính từ 0h. Khớp agent/app/schemas.py (Rule). */
const memoryRuleShape = {
  /** no_after: không kết thúc sau end; no_before: không bắt đầu trước start; day_off: nghỉ cả ngày; busy: bận lặp lại */
  type: z.enum(['no_after', 'no_before', 'day_off', 'busy']),
  days: z.array(z.enum(DAY_CODES)).optional(),
  start: z.number().int().min(0).max(1440).optional(),
  end: z.number().int().min(0).max(1440).optional(),
};
export const memoryRuleSchema = z.looseObject(memoryRuleShape);
export type MemoryRule = Shape<typeof memoryRuleShape>;

/** Một điều Trợ lý nhớ về người dùng; chỉ có khi người dùng duyệt. */
const memoryShape = {
  source: z.string().optional(),
  validFrom: isoDate.optional(),
  validUntil: isoDate.optional(),
  labelId: z.string().optional(),
  /** sở thích buổi do người dùng chọn sau một thẻ xếp lịch (source schedule_feedback) */
  period: z.enum(['sang', 'chieu', 'toi']).optional(),
  id: z.string(),
  text: z.string().min(1).max(200),
  /** rule: app và Trợ lý tự áp; pref: sở thích Trợ lý cân nhắc */
  kind: z.enum(['rule', 'pref']),
  rule: memoryRuleSchema.optional(),
  createdAt: isoDate,
};
export const memorySchema = z.looseObject(memoryShape);
export type PreferredPeriod = 'sang' | 'chieu' | 'toi';
export type Memory = {
  source?: string;
  validFrom?: IsoDate;
  validUntil?: IsoDate;
  labelId?: string;
  period?: PreferredPeriod;
  id: string;
  text: string;
  kind: 'rule' | 'pref';
  rule?: MemoryRule;
  createdAt: string;
};
export const MAX_MEMORIES = 30;

const appDataShape = {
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
};
export const appDataSchema = z.looseObject(appDataShape);
export type AppData = {
  labels: Label[];
  tasks: Task[];
  habits: Habit[];
  goals: Goal[];
  focus: FocusSession[];
  journal: JournalEntry[];
  settings: Settings;
  memories: Memory[];
  taskSeries?: TaskSeries[];
};
