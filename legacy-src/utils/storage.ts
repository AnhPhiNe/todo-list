import type { AppState, Habit, InboxItem, Task, TaskHistoryEntry } from '../types';
import { addDays, dateKey, getTodayDate, getWeekDates, HCOLS, minsToTime, slotFromTime, timeToMins } from './dates';

export const STORE_KEY = 'nhip_app_v1';
export const CURRENT_SCHEMA_VERSION = 2;

/**
 * Auto-materialize recurring tasks ('daily' | 'weekdays') onto target dates
 * whenever the user opens a new day or inspects upcoming days in the 7-day strip.
 */
export function materializeRecurringForDate(
  tasksByDate: Record<string, Task[]>,
  targetDate: Date
): Record<string, Task[]> {
  const targetKey = dateKey(targetDate);
  const dayOfWeek = targetDate.getDay(); // 0=Sun..6=Sat
  const isWeekday = dayOfWeek >= 1 && dayOfWeek <= 5;

  // Gather unique recurring templates across all dates (prefer most recent template per sourceRepeatId/id)
  const templates = new Map<number, Task>();
  const sortedKeys = Object.keys(tasksByDate).sort();
  for (const dk of sortedKeys) {
    const list = tasksByDate[dk] || [];
    for (const t of list) {
      if (t.repeat && t.repeat !== 'none') {
        const originId = t.sourceRepeatId || t.id;
        templates.set(originId, t);
      }
    }
  }

  if (templates.size === 0) return tasksByDate;

  const existing = tasksByDate[targetKey] || [];
  const toAdd: Task[] = [];
  let seq = 1;

  for (const [originId, tpl] of templates.entries()) {
    if (tpl.repeat === 'weekdays' && !isWeekday) continue;
    const alreadyPresent = existing.some(
      (x) =>
        x.id === originId ||
        x.sourceRepeatId === originId ||
        (x.text.trim().toLowerCase() === tpl.text.trim().toLowerCase() && x.time === tpl.time)
    );
    if (!alreadyPresent) {
      toAdd.push({
        ...tpl,
        id: Date.now() + seq++ * 7 + (originId % 997),
        sourceRepeatId: originId,
        done: false,
        subtasks: (tpl.subtasks || []).map((st, idx) => ({ ...st, id: Date.now() + seq * 31 + idx, done: false })),
      });
    }
  }

  if (!toAdd.length) return tasksByDate;

  return {
    ...tasksByDate,
    [targetKey]: [...existing, ...toAdd],
  };
}

export const ONBOARDING_SEEDS: Array<{ text: string; short: string; species: 0 | 1 | 2 | 3; color: string }> = [
  { text: 'Thiền 10 phút', short: 'Thiền', species: 0, color: HCOLS[0] },
  { text: 'Tập thể dục', short: 'Thể dục', species: 1, color: HCOLS[1] },
  { text: 'Đọc sách 20 trang', short: 'Đọc sách', species: 2, color: HCOLS[2] },
  { text: 'Ngủ trước 23h', short: 'Ngủ 23h', species: 3, color: HCOLS[3] },
  { text: 'Uống đủ 2L nước', short: 'Uống nước', species: 2, color: HCOLS[2] },
  { text: 'Viết nhật ký tối', short: 'Nhật ký', species: 0, color: HCOLS[4] },
];

function mkLog(arr: number[]): Record<string, boolean> {
  const td = getTodayDate();
  const o: Record<string, boolean> = {};
  arr.forEach((v, i) => {
    if (v) o[dateKey(addDays(td, -(arr.length - 1 - i)))] = true;
  });
  return o;
}

export function buildDemoState(hasOnboarded = true): AppState {
  const td = getTodayDate();
  const tk = dateKey(td);
  const yk = dateKey(addDays(td, -1));
  const tmrk = dateKey(addDays(td, 1));

  const focusLog: Record<string, number> = {};
  const taskHist: Record<string, TaskHistoryEntry> = {};

  // Seed this week (past days up to today)
  const thisWeek = getWeekDates(0);
  const pastFocusPreset = [55, 95, 70, 80, 60, 45];
  const pastTaskPreset: TaskHistoryEntry[] = [
    { done: 5, all: 6, top: 'Khởi động kế hoạch tuần mới' },
    { done: 6, all: 6, top: 'Hoàn thiện tài liệu thiết kế' },
    { done: 4, all: 6, top: 'Tổng hợp phản hồi sản phẩm' },
    { done: 5, all: 6, top: 'Rà soát bản mẫu giao diện' },
    { done: 5, all: 6, top: 'Tối ưu quy trình làm việc' },
    { done: 4, all: 5, top: 'Đọc sách & dọn góc học tập' },
  ];

  thisWeek.forEach((d, i) => {
    const dk = dateKey(d);
    if (dk < tk) {
      focusLog[dk] = pastFocusPreset[i % pastFocusPreset.length];
      taskHist[dk] = pastTaskPreset[i % pastTaskPreset.length];
    } else if (dk === tk) {
      focusLog[dk] = 75;
    }
  });

  // Seed last week for Week Stepper history (‹ Tuần trước)
  const prevWeek = getWeekDates(-1);
  const prevFocusPreset = [45, 65, 50, 75, 40, 35, 60];
  const prevTaskPreset: TaskHistoryEntry[] = [
    { done: 4, all: 6, top: 'Sắp xếp danh mục công việc tháng' },
    { done: 5, all: 6, top: 'Nghiên cứu xu hướng giao diện' },
    { done: 4, all: 6, top: 'Gặp gỡ và tổng kết tiến độ' },
    { done: 6, all: 6, top: 'Hoàn tất bản phác thảo đầu tiên' },
    { done: 4, all: 6, top: 'Viết tài liệu hướng dẫn ngắn' },
    { done: 3, all: 5, top: 'Chăm cây & dọn bàn làm việc' },
    { done: 5, all: 5, top: 'Lên mục tiêu cho tuần kế tiếp' },
  ];
  prevWeek.forEach((d, i) => {
    const dk = dateKey(d);
    focusLog[dk] = prevFocusPreset[i];
    taskHist[dk] = prevTaskPreset[i];
  });

  const todayTasks: Task[] = [
    {
      id: 1, slot: 0, time: '08:00', duration: 25, repeat: 'weekdays', prio: 'high', done: true,
      text: 'Lên kế hoạch trọng tâm cho tuần mới',
      note: 'Chốt 3 mục tiêu lớn và lịch họp cố định trong tuần.',
    },
    {
      id: 2, slot: 0, time: '09:15', duration: 60, repeat: 'none', prio: 'high', done: false,
      text: 'Hoàn thành báo cáo dự án Q4',
      note: 'Cập nhật bảng số liệu doanh thu và gửi nhóm duyệt trước trưa.',
      subtasks: [
        { id: 21, text: 'Tổng hợp bảng số liệu doanh thu tháng 11', done: true },
        { id: 22, text: 'Viết 3 nhận định chính cho ban lãnh đạo', done: false },
        { id: 23, text: 'Rà soát biểu đồ & gửi nhóm duyệt', done: false },
      ],
    },
    {
      id: 3, slot: 0, time: '11:00', duration: 25, repeat: 'weekdays', prio: 'mid', done: false,
      text: 'Trả lời email quan trọng từ khách hàng',
      note: 'Xác nhận lịch bàn giao bản mẫu và báo giá hạng mục mới.',
    },
    {
      id: 4, slot: 1, time: '14:00', duration: 45, repeat: 'none', prio: 'high', done: false,
      text: 'Gọi điện chốt tiến độ với nhóm thiết kế',
      note: 'Rà soát lại màn hình chính và chốt danh sách điểm tinh chỉnh.',
    },
    {
      id: 5, slot: 1, time: '16:45', duration: 30, repeat: 'none', prio: 'low', done: true,
      text: 'Đi chợ mua đồ ăn tối',
      note: 'Rau xanh, cá hồi, trái cây cho bữa tối và sáng mai.',
    },
    {
      id: 6, slot: 2, time: '20:00', duration: 30, repeat: 'daily', prio: 'mid', done: false,
      text: 'Đọc 20 trang sách trước khi ngủ',
      note: 'Tiếp chương 4 và ghi lại 2 ý hay vào sổ tay.',
    },
    {
      id: 7, slot: 2, time: '21:45', duration: 15, repeat: 'daily', prio: 'low', done: false,
      text: 'Chuẩn bị đồ và trang phục cho sáng mai',
      note: 'Sạc máy tính, xếp balo gọn để sáng khởi động nhanh.',
    },
  ];

  const yesterdayTasks: Task[] = [
    { id: 101, slot: 0, time: '08:30', prio: 'high', done: true, text: 'Tổng hợp phản hồi sản phẩm', note: 'Gom toàn bộ góp ý từ nhóm thử nghiệm.' },
    { id: 102, slot: 0, time: '10:30', prio: 'mid', done: true, text: 'Cập nhật tài liệu thiết kế', note: 'Đồng bộ bảng màu và kích thước nút.' },
    { id: 103, slot: 1, time: '14:30', prio: 'high', done: true, text: 'Kiểm tra tiến độ tuần', note: 'Rà soát 3 đầu việc ưu tiên.' },
    { id: 104, slot: 1, time: '16:30', prio: 'mid', done: false, text: 'Gửi bản tóm tắt cuối ngày cho nhóm', note: 'Còn sót lại — có thể đẩy sang Hôm nay nếu cần.' },
    { id: 105, slot: 2, time: '20:30', prio: 'low', done: true, text: 'Dọn gọn bàn làm việc', note: 'Để sáng hôm sau bắt đầu thật thoáng.' },
  ];

  const tomorrowTasks: Task[] = [
    { id: 201, slot: 0, time: '08:30', prio: 'high', done: false, text: 'Phiên làm việc sâu đầu sáng (45p)', note: 'Tắt thông báo để xử lý đầu việc quan trọng nhất.' },
    { id: 202, slot: 1, time: '14:00', prio: 'mid', done: false, text: 'Rà soát tổng kết giữa tuần', note: 'Điều chỉnh nhịp độ cho các ngày cuối tuần.' },
    { id: 203, slot: 2, time: '20:30', prio: 'low', done: false, text: 'Thư giãn & đọc sách 20 phút', note: 'Tách khỏi màn hình trước khi ngủ.' },
  ];

  const habits: Habit[] = [
    {
      id: 1, species: 0, text: 'Thiền 10 phút', short: 'Thiền', color: HCOLS[0],
      log: mkLog([1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]),
    },
    {
      id: 2, species: 1, text: 'Tập thể dục', short: 'Thể dục', color: HCOLS[1],
      log: mkLog([0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1]),
    },
    {
      id: 3, species: 2, text: 'Đọc sách', short: 'Đọc sách', color: HCOLS[2],
      log: mkLog([1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 0]),
    },
    {
      id: 4, species: 3, text: 'Ngủ trước 23h', short: 'Ngủ 23h', color: HCOLS[3],
      log: mkLog([1, 0, 1, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0]),
    },
  ];

  const d2k = dateKey(addDays(td, -2));
  const starterInbox: InboxItem[] = [
    {
      id: 901,
      text: 'Đặt lịch khám sức khỏe tổng quát định kỳ',
      note: 'Kiểm tra gói khám buổi sáng cuối tuần này.',
      prio: 'high',
      duration: 25,
      createdAt: tk,
    },
    {
      id: 902,
      text: 'Nghiên cứu công cụ AI hỗ trợ tổng hợp ghi chú họp',
      note: 'So sánh 2–3 lựa chọn gọn nhẹ để dùng hằng ngày.',
      prio: 'mid',
      duration: 45,
      createdAt: tk,
    },
    {
      id: 903,
      text: 'Chuẩn bị quà sinh nhật cho bạn thân cuối tuần',
      note: 'Đặt sớm trước thứ Sáu để kịp giao hàng.',
      prio: 'low',
      duration: 30,
      createdAt: yk,
    },
  ];

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    hasOnboarded,
    theme: 'light',
    name: 'bạn',
    skyMode: 0,
    goalMins: 60,
    bellEnabled: true,
    notificationsEnabled: false,
    geminiApiKey: '',
    ambientSound: 'off',
    pinnedId: null,
    inbox: starterInbox,
    tasksByDate: materializeRecurringForDate(
      {
        [yk]: yesterdayTasks,
        [tk]: todayTasks,
        [tmrk]: tomorrowTasks,
      },
      addDays(td, 1)
    ),
    focusLog,
    taskHist,
    reflections: {
      [yk]: {
        mood: 'sunny',
        note: 'Hoàn tất bản thiết kế giao diện sớm hơn dự kiến, cảm thấy đầu óc nhẹ nhàng hơn hẳn khi chia nhỏ đầu việc.',
        closedAt: '21:40',
      },
      [d2k]: {
        mood: 'calm',
        note: 'Giữ được nhịp thiền 10 phút buổi sáng giúp cả ngày làm việc ít bị xao nhãng.',
        closedAt: '22:05',
      },
    },
    habits,
  };
}

export function buildPersonalizedState(
  name: string,
  goalMins: number,
  selectedHabits: Array<{ text: string; short: string; species: 0 | 1 | 2 | 3; color: string }>
): AppState {
  const tk = dateKey(getTodayDate());
  const yk = dateKey(addDays(getTodayDate(), -1));

  const habits: Habit[] = (selectedHabits.length ? selectedHabits : ONBOARDING_SEEDS.slice(0, 3)).map((h, idx) => ({
    id: idx + 1,
    species: h.species,
    text: h.text,
    short: h.short,
    color: h.color,
    // Give the first habit a gentle yesterday seed so the user sees a lush bud ready to bloom!
    log: idx === 0 ? { [yk]: true } : {},
  }));

  const starterTasks: Task[] = [
    {
      id: 1, slot: 0, time: '09:00', prio: 'high', done: false,
      text: 'Xác định 1 việc quan trọng nhất hôm nay',
      note: 'Hoàn thành việc này để cắm bông hoa đầu tiên vào lọ gốm của bạn.',
    },
    {
      id: 2, slot: 1, time: '14:30', prio: 'mid', done: false,
      text: 'Thử 1 phiên tập trung 25 phút không gián đoạn',
      note: 'Mở Chế độ Zen trên thanh tiêu điểm để trải nghiệm đồng hồ nở hoa.',
    },
    {
      id: 3, slot: 2, time: '21:00', prio: 'low', done: false,
      text: 'Tưới toàn bộ nhà kính thói quen trước khi nghỉ',
      note: 'Chạm trực tiếp vào từng bông hoa trong tab Nhà kính.',
    },
  ];

  return {
    hasOnboarded: true,
    theme: 'light',
    name: name.trim() || 'bạn',
    skyMode: 0,
    goalMins,
    bellEnabled: true,
    ambientSound: 'off',
    pinnedId: null,
    inbox: [],
    tasksByDate: { [tk]: starterTasks },
    focusLog: { [tk]: 0 },
    taskHist: {},
    habits,
  };
}

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppState>;
      if (parsed && parsed.tasksByDate && Array.isArray(parsed.habits)) {
        const fallback = buildDemoState(false);
        // Auto-repair any legacy mass-collision where 3+ tasks share the exact same time '20:30'
        const cleanedByDate: Record<string, Task[]> = {};
        for (const [dk, arr] of Object.entries(parsed.tasksByDate)) {
          if (!Array.isArray(arr)) continue;
          const same2030 = arr.filter((t) => !t.done && t.time === '20:30');
          if (same2030.length >= 3) {
            let cursor = timeToMins('19:30');
            cleanedByDate[dk] = arr.map((t) => {
              if (!t.done && t.time === '20:30') {
                const dur = t.duration || 30;
                const nextTime = minsToTime(Math.min(23 * 60 + 30, cursor));
                cursor += dur;
                return { ...t, time: nextTime, slot: slotFromTime(nextTime) };
              }
              return t;
            });
          } else {
            cleanedByDate[dk] = arr;
          }
        }
        const materializedToday = materializeRecurringForDate(cleanedByDate, getTodayDate());
        return {
          ...fallback,
          ...parsed,
          schemaVersion: CURRENT_SCHEMA_VERSION,
          inbox: Array.isArray(parsed.inbox) ? parsed.inbox : fallback.inbox,
          tasksByDate: materializedToday,
          focusLog: parsed.focusLog || {},
          taskHist: parsed.taskHist || {},
          reflections:
            parsed.reflections && Object.keys(parsed.reflections).length > 0
              ? parsed.reflections
              : fallback.reflections,
        };
      }
    }
  } catch {
    // fallback to fresh state
  }
  return buildDemoState(false);
}

export function saveState(s: AppState): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(s));
  } catch {
    // ignore quota errors
  }
}

export function parseImportedBackup(rawText: string): AppState | null {
  try {
    const parsed = JSON.parse(rawText) as Partial<AppState>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (!parsed.tasksByDate || typeof parsed.tasksByDate !== 'object') return null;
    if (!Array.isArray(parsed.habits)) return null;
    const base = buildDemoState(true);
    return {
      ...base,
      ...parsed,
      hasOnboarded: true,
      focusLog: parsed.focusLog || {},
      taskHist: parsed.taskHist || {},
    };
  } catch {
    return null;
  }
}
