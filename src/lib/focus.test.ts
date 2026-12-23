import {
  FLOW_PING_SEC,
  GRACE_SEC,
  canExtend,
  nacPhien,
  dayStats,
  extendRun,
  fitSessions,
  fmtTimer,
  focusChoices,
  fractionLeft,
  goalDots,
  graceSeconds,
  isFlowCapped,
  isGraceOver,
  isInGrace,
  isOver,
  isOvertime,
  isPaused,
  labelOfTitle,
  leftSeconds,
  nextOnCalendar,
  overtimeSeconds,
  parseFocusParams,
  parseMinutes,
  parseStoredRun,
  pauseRun,
  resumeRun,
  sessionStamp,
  startRun,
  suggestBreak,
  tabTitleForRun,
  workedMinutes,
  RUN_MAX_SEC,
} from './focus';
import { seedData } from '../store/seed';

const T0 = 1_700_000_000_000;
const mk = (minutes = 25) => startRun({ phase: 'work', minutes, title: 'Viết báo cáo', labelId: 'viec', work: minutes, brk: 5 }, T0);

describe('đồng hồ theo mốc thời gian', () => {
  it('số giây còn lại tính từ mốc kết thúc, không phụ thuộc số lần gọi', () => {
    const r = mk();
    expect(leftSeconds(r, T0)).toBe(1500);
    expect(leftSeconds(r, T0 + 1)).toBe(1500);
    expect(leftSeconds(r, T0 + 1000)).toBe(1499);
    // tab nằm nền 10 phút rồi mở lại: vẫn đúng
    expect(leftSeconds(r, T0 + 600_000)).toBe(900);
    expect(leftSeconds(r, T0 + 99_999_999)).toBe(0);
  });

  it('phát hiện hết giờ', () => {
    const r = mk(1);
    expect(isOver(r, T0 + 59_999)).toBe(false);
    expect(isOver(r, T0 + 60_000)).toBe(true);
    expect(isOver({ ...r, ended: true }, T0 + 99_999_999)).toBe(false);
  });

  it('tạm dừng giữ nguyên số giây còn lại, tiếp tục tính lại mốc kết thúc', () => {
    const r = mk();
    const p = pauseRun(r, T0 + 300_000);
    expect(p.left).toBe(1200);
    expect(leftSeconds(p, T0 + 9_000_000)).toBe(1200);
    expect(isOver(p, T0 + 99_999_999)).toBe(false);
    const q = resumeRun(p, T0 + 1_000_000);
    expect(q.left).toBeUndefined();
    expect(leftSeconds(q, T0 + 1_000_000)).toBe(1200);
    expect(q.end).toBe(T0 + 1_000_000 + 1_200_000);
  });

  it('thêm 5 phút khi chạy và khi tạm dừng, có trần', () => {
    const r = mk();
    expect(leftSeconds(extendRun(r), T0)).toBe(1800);
    expect(extendRun(r).total).toBe(1800);
    const p = pauseRun(r, T0 + 60_000);
    expect(extendRun(p).left).toBe(1440 + 300);
    const full = { ...mk(), total: RUN_MAX_SEC - 60 };
    expect(canExtend(full)).toBe(false);
    expect(extendRun(full)).toBe(full);
  });

  it('số phút đã làm và phần còn lại của vòng', () => {
    const r = mk(25);
    expect(workedMinutes(r, T0)).toBe(0);
    expect(workedMinutes(r, T0 + 10 * 60_000)).toBe(10);
    expect(workedMinutes(r, T0 + 25 * 60_000)).toBe(25);
    expect(workedMinutes(r, T0 + 60 * 60_000)).toBe(25);
    expect(fractionLeft(null, T0)).toBe(1);
    expect(fractionLeft(r, T0 + 750_000)).toBeCloseTo(0.5, 5);
  });

  it('hiển thị đồng hồ', () => {
    expect(fmtTimer(1500)).toBe('25:00');
    expect(fmtTimer(65)).toBe('1:05');
    expect(fmtTimer(-3)).toBe('0:00');
  });
});

describe('thời lượng nhập tay', () => {
  it('nhận số nguyên trong hạn mức', () => {
    expect(parseMinutes('30', 1, 240)).toBe(30);
    expect(parseMinutes(' 240 ', 1, 240)).toBe(240);
    expect(parseMinutes('0', 0, 60)).toBe(0);
  });
  it('bỏ qua giá trị vô lý', () => {
    for (const bad of ['', 'abc', '0', '-5', '241', '1e2', '2.5', '99999', '١٢']) expect(parseMinutes(bad, 1, 240)).toBeNull();
    expect(parseMinutes('61', 0, 60)).toBeNull();
  });
  it('gợi ý số phút nghỉ', () => {
    expect([25, 50, 90, 30, 120].map(suggestBreak)).toEqual([5, 10, 15, 5, 15]);
  });
});

describe('phiên đã lưu', () => {
  it('đọc lại đúng phiên hợp lệ', () => {
    const r = pauseRun(mk(), T0 + 1000);
    expect(parseStoredRun(JSON.parse(JSON.stringify(r)))).toEqual(r);
  });
  it('bỏ dữ liệu hỏng', () => {
    expect(parseStoredRun(null)).toBeNull();
    expect(parseStoredRun('x')).toBeNull();
    expect(parseStoredRun({ ...mk(), phase: 'sleep' })).toBeNull();
    expect(parseStoredRun({ ...mk(), end: 'mai' })).toBeNull();
    expect(parseStoredRun({ ...mk(), total: 99_999_999 })).toBeNull();
    expect(parseStoredRun({ ...mk(), work: 0 })).toBeNull();
    expect(parseStoredRun({ ...mk(), left: -4 })).toBeNull();
  });
});

describe('ghi phiên vào lịch sử', () => {
  it('giờ bắt đầu = giờ kết thúc trừ số phút', () => {
    expect(sessionStamp('2026-11-22', 870, 25)).toEqual({ date: '2026-11-22', start: 845 });
  });
  it('phiên vắt qua nửa đêm thuộc về ngày trước', () => {
    expect(sessionStamp('2026-11-22', 10, 25)).toEqual({ date: '2026-11-21', start: 1425 });
    expect(sessionStamp('2026-11-01', 0, 50)).toEqual({ date: '2026-10-31', start: 1390 });
  });
  it('tổng hợp các phiên trong ngày, mới nhất trước', () => {
    const d = seedData('2026-11-22');
    const s = dayStats(d.focus, '2026-11-22');
    expect(s.total).toBe(75);
    expect(s.list.map((x) => x.start)).toEqual([850, 600, 540]);
    expect(dayStats(d.focus, '2026-11-23').total).toBe(0); // ngày mai chưa có phiên
  });
  it('chấm theo mục tiêu', () => {
    expect(goalDots(75, 120)).toEqual({ count: 5, filled: 3 });
    expect(goalDots(500, 120)).toEqual({ count: 5, filled: 5 });
    expect(goalDots(0, 100000).count).toBe(12);
  });
});

describe('việc trên lịch và việc để chọn', () => {
  const data = seedData('2026-11-22');
  it('việc kế tiếp trên lịch là việc có giờ gần nhất sau bây giờ', () => {
    const n = nextOnCalendar(data.tasks, '2026-11-22', 870);
    expect(n).not.toBeNull();
    expect(n!.start!).toBeGreaterThan(870);
    const later = data.tasks.filter((t) => t.date === '2026-11-22' && t.start !== undefined && t.status === 'scheduled' && t.start > 870);
    expect(Math.min(...later.map((t) => t.start!))).toBe(n!.start);
    expect(nextOnCalendar(data.tasks, '2026-11-22', 1439)).toBeNull();
    // bỏ qua đúng việc đang chọn, không bỏ việc khác trùng tên
    const hai = [{ ...n!, id: 'a', start: 900 }, { ...n!, id: 'b', start: 960 }];
    expect(nextOnCalendar(hai, '2026-11-22', 870, { title: n!.title, taskId: 'a' })?.id).toBe('b');
  });
  it('khoảng trống chứa được mấy phiên 25 phút', () => {
    expect([29, 30, 45, 60, 95].map(fitSessions)).toEqual([0, 1, 1, 2, 3]);
  });
  it('danh sách việc để chọn: hôm nay trước, Hộp việc có giới hạn', () => {
    const c = focusChoices(data.tasks, '2026-11-22', 3);
    expect(c.today.every((t) => t.date === '2026-11-22' && t.status === 'scheduled')).toBe(true);
    expect(c.inbox.length).toBeLessThanOrEqual(3);
    expect(c.inbox.every((t) => t.status === 'inbox')).toBe(true);
    const starts = c.today.filter((t) => t.start !== undefined).map((t) => t.start!);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
  });
  it('tìm nhãn theo tên việc', () => {
    const t = data.tasks[0];
    expect(labelOfTitle(data.tasks, t.title.toUpperCase())).toBe(t.labelId);
    expect(labelOfTitle(data.tasks, 'không có việc này')).toBeNull();
  });
});

describe('tham số đường dẫn', () => {
  it('đọc tên việc, số phút, nhãn', () => {
    expect(parseFocusParams(new URLSearchParams('task=Viết%20báo%20cáo&min=45&p=viec'))).toEqual({ title: 'Viết báo cáo', taskId: null, labelId: 'viec', work: 45 });
  });
  it('bỏ qua số phút vô lý, thiếu thì để trống', () => {
    expect(parseFocusParams(new URLSearchParams('min=100000')).work).toBeNull();
    expect(parseFocusParams(new URLSearchParams('min=abc')).work).toBeNull();
    expect(parseFocusParams(new URLSearchParams('min=0')).work).toBeNull();
    expect(parseFocusParams(new URLSearchParams(''))).toEqual({ title: '', taskId: null, labelId: null, work: null });
  });
});

describe('10s chờ tự động nghỉ và đếm dư flow', () => {
  it('đếm ngược 10s chờ và khóa bấm +5 phút / tạm dừng trong lúc chờ', () => {
    const base = mk(25);
    const graced = { ...base, graceEnd: base.end + GRACE_SEC * 1000 };
    expect(isInGrace(graced)).toBe(true);
    expect(isOver(graced, graced.end + 1000)).toBe(false);
    expect(graceSeconds(graced, base.end)).toBe(10);
    expect(graceSeconds(graced, base.end + 3500)).toBe(7);
    expect(isGraceOver(graced, base.end + 9999)).toBe(false);
    expect(isGraceOver(graced, base.end + 10000)).toBe(true);
    expect(canExtend(graced)).toBe(false);
    expect(pauseRun(graced, base.end + 2000)).toBe(graced);
    expect(fractionLeft(graced, base.end + 5000)).toBeCloseTo(0.5, 5);
  });

  it('đếm dư flow tính tổng phút làm, tạm dừng giữ nguyên và chạm trần 5 giờ', () => {
    const base = mk(25);
    const flow = { ...base, overtime: true as const };
    expect(isOvertime(flow)).toBe(true);
    expect(leftSeconds(flow, base.end + 60_000)).toBe(0);
    expect(overtimeSeconds(flow, base.end + 12 * 60_000)).toBe(12 * 60);
    expect(workedMinutes(flow, base.end + 12 * 60_000)).toBe(37);
    expect(fractionLeft(flow, base.end + 12 * 60_000)).toBe(1);
    expect(canExtend(flow)).toBe(false);

    const paused = pauseRun(flow, base.end + 185_000);
    expect(isPaused(paused)).toBe(true);
    expect(overtimeSeconds(paused, base.end + 999_000)).toBe(185);
    const resumed = resumeRun(paused, base.end + 500_000);
    expect(isPaused(resumed)).toBe(false);
    expect(overtimeSeconds(resumed, base.end + 500_000)).toBe(185);
    expect(overtimeSeconds(resumed, base.end + 505_000)).toBe(190);

    expect(isFlowCapped(flow, base.end + (RUN_MAX_SEC - base.total) * 1000 - 1)).toBe(false);
    expect(isFlowCapped(flow, base.end + (RUN_MAX_SEC - base.total) * 1000)).toBe(true);
    expect(overtimeSeconds(flow, base.end + 99_999_999)).toBe(RUN_MAX_SEC - base.total);
  });

  it('đọc/lưu trạng thái chờ và đếm dư flow, tạo đúng tiêu đề tab', () => {
    const base = mk(25);
    const flow = { ...base, overtime: true as const, overSec: 90, flowPing: 1 };
    expect(parseStoredRun(JSON.parse(JSON.stringify(flow)))).toEqual(flow);
    expect(parseStoredRun({ ...base, overtime: true, overSec: -5 })).toBeNull();
    expect(parseStoredRun({ ...base, graceEnd: base.end - 1 })).toBeNull();

    expect(tabTitleForRun({ ...base, graceEnd: base.end + 10_000 }, base.end + 3000)).toBe('Nghỉ 5p sau 7s · Nhịp');
    expect(tabTitleForRun({ ...base, overtime: true }, base.end + 65_000)).toBe('+1:05 · Đang flow');
    expect(tabTitleForRun({ ...base, overtime: true }, base.end + FLOW_PING_SEC * 1000)).toBe('+15:00 · Nghỉ chút nhé?');
  });
});

it('chia nấc: phiên 25 phút có năm nấc, thêm giờ thì thêm nấc, nấc cuối có thể ngắn hơn', () => {
  const a = nacPhien(1500, 450);
  expect(a.map((x) => x.day)).toEqual([1, 0.5, 0, 0, 0]);
  expect(nacPhien(1800, 0)).toHaveLength(6);
  expect(nacPhien(52 * 60, 0).at(-1)!.dai).toBe(120);
  expect(nacPhien(180 * 60, 180 * 60).every((x) => x.day === 1)).toBe(true);
});
