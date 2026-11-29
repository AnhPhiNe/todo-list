import { addDays, weekday, type IsoDate } from '../lib/time';
import type { AppData, Goal, Habit, JournalEntry, Label, Task } from './types';
import { focusHistory } from './seedFocus';

export const CORE_LABELS: Label[] = [
  { id: 'hoc', name: 'Học tập', color: '#7CE3B0', core: true },
  { id: 'viec', name: 'Công việc', color: '#FFB45C', core: true },
  { id: 'sk', name: 'Thể thao', color: '#9EC2FF', core: true },
  { id: 'canhan', name: 'Cá nhân', color: '#FF9AC6', core: true },
];

export function emptyData(): AppData {
  return {
    labels: CORE_LABELS,
    tasks: [],
    habits: [],
    goals: [],
    focus: [],
    journal: [],
    settings: { glass: 'canbang', focusGoalMinutes: 120 },
    memories: [],
  };
}

/** số giả ngẫu nhiên cố định để dữ liệu mẫu giống nhau mỗi lần */
function rnd(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

export function makeId(prefix = 'i'): string {
  return `${prefix}${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/** Nhật ký mẫu (số đầu là tâm trạng khớp nội dung, 0 mệt ... 4 tuyệt): khoảng ba phần tư số ngày trong 26 ngày qua có một trang (hôm nay chưa viết). */
const JOURNAL_SAMPLES: Array<[number, string, string, string]> = [
  [3, 'Làm xong bản nháp slide trước giờ hẹn, cảm giác rất nhẹ đầu.', 'Lướt điện thoại mất 40 phút đầu giờ chiều.', 'Ôn chương 4 Giải tích'],
  [4, 'Chạy liền được 3 km buổi chiều mát mà không cần dừng lại.', 'Ngủ hơi muộn nên sáng khởi động hơi chậm.', 'Gửi email đề cương cho thầy'],
  [4, 'Buổi họp nhóm chốt được hướng đi rõ ràng, mọi người đều vui.', 'Bị gián đoạn nhiều bởi tin nhắn nhỏ lẻ.', 'Sửa lỗi màn hình đăng nhập'],
  [3, 'Đọc trọn vẹn 35 trang sách trong tiếng mưa rất yên tĩnh.', 'Chưa uống đủ nước trong ngày.', 'Chuẩn bị đồ ăn cho tuần mới'],
  [4, 'Thuyết trình trôi chảy, tự tin hơn lần trước rất nhiều.', 'Ăn trưa muộn nên chiều hơi uể oải.', 'Nghỉ ngơi, đi dạo công viên'],
  [4, 'Tập trung sâu trọn vẹn 2 phiên sáng, xong việc khó nhất sớm.', 'Hơi phân tán khi chuyển giữa hai đầu việc.', 'Hoàn tất rà soát biểu đồ báo cáo'],
  [3, 'Dọn góc làm việc gọn gàng, tối ngồi vào bàn thấy dễ chịu hẳn.', 'Trời mưa làm lỡ buổi chạy bộ chiều.', 'Tập giãn cơ 20 phút tại nhà'],
  [4, 'Giải xong trọn bộ bài tập Xác suất tưởng khó mà lại mượt.', 'Hơi ôm nhiều việc nhỏ cùng lúc.', 'Chọn tối đa 3 việc chính cho ngày mai'],
  [3, 'Giữ được thói quen thiền sáng rất đều, tâm trí sáng hẳn.', 'Mất nhịp sau cuộc gọi kéo dài.', 'Viết xong dàn ý báo cáo thực tập'],
  [3, 'Nấu bữa tối ngon và gọi về nói chuyện lâu với gia đình.', 'Chưa kịp xem lại ghi chú bài học.', 'Luyện đề Listening TOEIC số 4'],
];

function seedJournal(today: IsoDate): JournalEntry[] {
  const r = (n: number) => {
    const x = Math.sin(n * 39.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const out: JournalEntry[] = [];
  let si = 0;
  for (let k = 1; k <= 26; k++) {
    if (r(k) < 0.26) continue;
    const [mood, ...answers] = JOURNAL_SAMPLES[si % JOURNAL_SAMPLES.length];
    out.push({ date: addDays(today, -k), mood, answers: answers as [string, string, string] });
    si++;
  }
  return out.reverse();
}

/** Dữ liệu mẫu dựng quanh một ngày "hôm nay" cho trước. */
export function seedData(today: IsoDate): AppData {
  const t = (
    id: number,
    title: string,
    labelId: string,
    duration: number,
    extra: Partial<Task> & { age?: number } = {},
  ): Task => {
    const { age = 0, ...rest } = extra;
    return {
      id: `t${id}`,
      title,
      labelId,
      duration,
      status: 'inbox',
      createdAt: addDays(today, -age),
      ...rest,
    };
  };

  const tasks: Task[] = [
    t(1, 'Sửa lỗi đăng nhập trên app', 'viec', 60, { due: today, urgent: true }),
    t(2, 'Gửi email cho thầy hướng dẫn về đề cương', 'hoc', 15, { due: addDays(today, 2), urgent: true }),
    t(3, 'Chuẩn bị slide thuyết trình nhóm', 'viec', 120, { due: addDays(today, 4), age: 1 }),
    t(4, 'Ôn chương 4 Giải tích', 'hoc', 60, { age: 2 }),
    t(5, 'Mua quà sinh nhật Mai', 'canhan', 30, { due: addDays(today, 6), age: 3 }),
    t(6, 'Đặt lịch khám răng', 'canhan', 10, { age: 5 }),
    t(7, 'Đọc Atomic Habits chương 3', 'canhan', 40, { age: 12 }),
    t(8, 'Gia hạn thẻ thư viện', 'hoc', 5, { age: 15 }),
    t(25, 'Học guitar cơ bản', 'canhan', 30, { status: 'later' }),
  ];

  const sched = (id: number, title: string, labelId: string, start: number, duration: number, done = false, day = today) =>
    tasks.push(
      t(id, title, labelId, duration, { status: done ? 'done' : 'scheduled', date: day, start }),
    );
  sched(22, 'Yoga buổi sáng', 'sk', 480, 30, true);
  sched(26, 'Học tiếng Anh', 'hoc', 570, 90, true);
  sched(20, 'Gọi điện chốt tiến độ với nhóm thiết kế', 'viec', 840, 45);
  sched(21, 'Rà soát biểu đồ báo cáo', 'viec', 915, 30);
  sched(27, 'Đi chợ', 'canhan', 1020, 45);
  sched(28, 'Tổng kết tuần', 'canhan', 1230, 30);
  sched(30, 'Đề 4', 'hoc', 1140, 60, false, addDays(today, 2));
  sched(23, 'Thuyết trình môn Marketing', 'hoc', 840, 90, false, addDays(today, 4));
  sched(24, 'Ăn tối với Mai', 'canhan', 1110, 90, false, addDays(today, 4));

  // lịch sử 20 ngày qua để Lịch tháng và Thống kê có dữ liệu thật
  const PAST: Array<[string, string]> = [
    ['Họp nhóm đồ án', 'hoc'],
    ['Đọc tài liệu', 'hoc'],
    ['Viết báo cáo tuần', 'viec'],
    ['Tập gym', 'sk'],
    ['Gọi điện cho khách', 'viec'],
    ['Dọn nhà', 'canhan'],
    ['Ôn bài', 'hoc'],
  ];
  for (let k = 1; k <= 20; k++) {
    const n = 2 + Math.floor(rnd(k * 7) * 3);
    for (let j = 0; j < n; j++) {
      const [title, labelId] = PAST[Math.floor(rnd(k * 13 + j * 5) * PAST.length)];
      const day = addDays(today, -k);
      const doneChance = k <= 11 ? 0.8 : 0.45;
      tasks.push(t(100 + k * 10 + j, title, labelId, 60, { status: rnd(k * 31 + j) < doneChance ? 'done' : 'scheduled', date: day, start: 540 + j * 120, age: k }));
    }
  }

  const habit = (id: string, name: string, labelId: string, perWeek: number, at: string, k0: number): Habit => {
    const log: Record<string, true> = {};
    for (let k = 1; k <= 84; k++) {
      const p = (perWeek / 7) * (k <= 14 ? 0.86 : 0.8);
      if (rnd(k0 * 97 + k * 3.1) < p) log[addDays(today, -k)] = true;
    }
    return { id, name, labelId, perWeek, at, log };
  };
  const habits: Habit[] = [
    habit('h1', 'Thiền 10 phút', 'canhan', 7, '06:30', 1),
    habit('h2', 'Thể dục', 'sk', 4, '17:30', 2),
    habit('h3', 'Đọc sách 20 trang', 'hoc', 5, '21:30', 3),
    habit('h4', 'Ngủ trước 23h', 'canhan', 6, '23:00', 4),
  ];
  habits[0].log[today] = true;
  habits[1].log[today] = true;

  const gtask = (id: string, title: string, done = false, taskId?: string) => ({ id, title, done, ...(taskId ? { taskId } : {}) });
  const goals: Goal[] = [
    {
      id: 'g1',
      title: 'Đạt TOEIC 750',
      doneWhen: '750 điểm',
      hours: 4,
      why: 'Điều kiện để tốt nghiệp đúng hạn',
      labelId: 'hoc',
      start: addDays(today, -60),
      due: addDays(today, 128),
      milestones: [
        { id: 'g1m1', title: 'Nắm chắc ngữ pháp nền', due: addDays(today, -20), tasks: ['Thì và câu điều kiện', 'Mệnh đề quan hệ', 'Câu bị động', 'Từ loại', 'Làm 100 câu Part 5'].map((t, i) => gtask(`g1m1t${i}`, t, true)) },
        {
          id: 'g1m2',
          title: 'Luyện 8 đề Listening',
          due: addDays(today, 20),
          tasks: [gtask('g1m2t1', 'Đề 1', true), gtask('g1m2t2', 'Đề 2', true), gtask('g1m2t3', 'Đề 3', true), gtask('g1m2t4', 'Đề 4', false, 't30'), ...[5, 6, 7, 8].map((n) => gtask(`g1m2t${n}`, `Đề ${n}`))],
        },
        { id: 'g1m3', title: 'Thi thử 2 đề, bấm giờ', due: addDays(today, 70), tasks: [] },
        { id: 'g1m4', title: 'Đăng ký và đi thi', due: addDays(today, 128), tasks: [] },
      ],
    },
    {
      id: 'g2',
      title: 'Hoàn thành đồ án tốt nghiệp',
      doneWhen: 'Bảo vệ đạt 8 điểm',
      hours: 8,
      why: 'Sản phẩm đầu tiên hoàn chỉnh để đưa vào hồ sơ',
      labelId: 'viec',
      start: addDays(today, -30),
      due: addDays(today, 45),
      milestones: [
        { id: 'g2m1', title: 'Chốt đề cương với thầy', due: addDays(today, -15), tasks: ['Viết đề cương 2 trang', 'Gửi email cho thầy', 'Sửa theo góp ý'].map((t, i) => gtask(`g2m1t${i}`, t, true)) },
        {
          id: 'g2m2',
          title: 'Xây dựng bản mẫu',
          due: addDays(today, 10),
          tasks: [gtask('g2m2t1', 'Thiết kế cơ sở dữ liệu', true), gtask('g2m2t2', 'Màn hình đăng nhập', true), gtask('g2m2t3', 'Sửa lỗi đăng nhập trên app', false, 't1'), gtask('g2m2t4', 'Màn hình báo cáo'), gtask('g2m2t5', 'Kiểm thử với 3 người dùng')],
        },
        { id: 'g2m3', title: 'Viết báo cáo', due: addDays(today, 35), tasks: [gtask('g2m3t1', 'Chương 1–2'), gtask('g2m3t2', 'Chương 3–4'), gtask('g2m3t3', 'Chuẩn bị slide thuyết trình nhóm', false, 't3')] },
        { id: 'g2m4', title: 'Bảo vệ thử', due: addDays(today, 45), tasks: [] },
      ],
    },
    {
      id: 'g3',
      title: 'Chạy 5 km không nghỉ',
      doneWhen: '5 km liên tục',
      hours: 2,
      why: 'Khỏe hơn, ngủ sâu hơn và ít ốm vặt',
      labelId: 'sk',
      start: addDays(today, -20),
      due: addDays(today, 40),
      milestones: [
        { id: 'g3m1', title: 'Chạy liền 2 km', due: addDays(today, -8), tasks: [gtask('g3m1t1', '3 buổi chạy 2 km', true)] },
        { id: 'g3m2', title: 'Chạy liền 3 km', due: addDays(today, 10), tasks: [gtask('g3m2t1', 'Buổi 1: 3 km', true), gtask('g3m2t2', 'Buổi 2: 3 km'), gtask('g3m2t3', 'Buổi 3: 3 km')] },
        { id: 'g3m3', title: 'Chạy liền 5 km', due: addDays(today, 40), tasks: [gtask('g3m3t1', 'Tăng dần 4 km'), gtask('g3m3t2', 'Chạy thử 5 km')] },
      ],
    },
    {
      id: 'g4',
      title: 'Đọc xong 6 cuốn sách',
      doneWhen: '6 cuốn',
      hours: 3,
      why: 'Giữ thói quen đọc sâu mỗi tối',
      labelId: 'canhan',
      start: addDays(today, -200),
      due: addDays(today, -5),
      done: true,
      milestones: [{ id: 'g4m1', title: '6 cuốn', due: addDays(today, -5), tasks: ['Atomic Habits', 'Deep Work', 'Nhà giả kim', 'Đắc nhân tâm', 'Tuổi trẻ đáng giá bao nhiêu', 'Sapiens'].map((t, i) => gtask(`g4m1t${i}`, t, true)) }],
    },
  ];

  return {
    labels: CORE_LABELS,
    tasks,
    habits,
    goals,
    focus: [
      ...focusHistory(today, weekday),
      { id: 'f1', date: today, start: 540, minutes: 25, title: 'Học tiếng Anh', labelId: 'hoc' },
      { id: 'f2', date: today, start: 600, minutes: 25, title: 'Học tiếng Anh', labelId: 'hoc' },
      { id: 'f3', date: today, start: 850, minutes: 25, title: 'Gọi điện chốt tiến độ với nhóm thiết kế', labelId: 'viec' },
    ],
    journal: seedJournal(today),
    settings: { glass: 'canbang', focusGoalMinutes: 120 },
    memories: [],
  };
}
