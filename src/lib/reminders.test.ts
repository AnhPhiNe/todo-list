import { emptyData } from '../store/seed';
import type { AppData, Habit, Task, TaskSeries } from '../store/types';
import { computeReminders, dueReminders, MAX_REMINDERS, noticePayloadForReminder, notificationText, notifyOf, skyBannerForHour } from './reminders';

// 10/12/2026, 09:00 giờ máy
const NOW = new Date(2026, 11, 10, 9, 0, 0);

const task = (over: Partial<Task>): Task => ({
  id: 't1', title: 'Gọi điện', labelId: 'viec', duration: 30, status: 'scheduled', date: '2026-12-10', start: 14 * 60, createdAt: '2026-12-01', ...over,
});
const habit = (over: Partial<Habit> = {}): Habit => ({ id: 'h1', name: 'Tập yoga', labelId: 'suckhoe', perWeek: 5, at: '07:30', log: {}, ...over });
const withData = (patch: Partial<AppData>): AppData => ({ ...emptyData(), tasks: [], habits: [], ...patch });
const on = { enabled: true, leadMinutes: 10 as const, habits: true };

describe('computeReminders', () => {
  it('báo trước giờ bắt đầu việc đúng leadMinutes, kèm khóa và nội dung', () => {
    const [r] = computeReminders(withData({ tasks: [task({})] }), NOW, on);
    expect(r.key).toBe('task:t1:2026-12-10:840');
    expect(new Date(r.fire_at).getTime()).toBe(new Date(2026, 11, 10, 13, 50).getTime());
    expect(r.title).toBe('Gọi điện');
    expect(r.body).toBe('Bắt đầu 14:00 · còn 10 phút');
    expect(r.url).toBe('/hom-nay');
  });

  it('chữ thông báo gọn: "giờ · tên"; nhắc đúng giờ và thói quen không có dòng phụ; nhắc lại giữ chữ "Nhắc lại"', () => {
    const [early] = computeReminders(withData({ tasks: [task({})] }), NOW, on);
    expect(notificationText(early)).toEqual({ title: '14:00 · Gọi điện', body: 'còn 10 phút' });
    const [onTime] = computeReminders(withData({ tasks: [task({})] }), NOW, { ...on, leadMinutes: 0 });
    expect(notificationText(onTime)).toEqual({ title: '14:00 · Gọi điện', body: '' });
    const [h] = computeReminders(withData({ habits: [habit({ at: '19:30' })] }), NOW, on);
    expect(notificationText(h)).toEqual({ title: '19:30 · Tập yoga', body: '' });
    expect(notificationText({ ...early, body: 'Nhắc lại · Bắt đầu 14:00 · còn 10 phút' }).body).toBe('Nhắc lại · còn 10 phút');
    expect(notificationText({ ...onTime, body: 'Nhắc lại · Đến giờ bắt đầu · 14:00' }).body).toBe('Nhắc lại');
  });

  it('leadMinutes đổi thì giờ báo và lời báo đổi theo', () => {
    const [r] = computeReminders(withData({ tasks: [task({})] }), NOW, { ...on, leadMinutes: 30 });
    expect(new Date(r.fire_at).getTime()).toBe(new Date(2026, 11, 10, 13, 30).getTime());
    expect(r.body).toContain('còn 30 phút');
  });

  it('bỏ việc đã xong, chưa có giờ hoặc ở hộp việc', () => {
    const data = withData({
      tasks: [task({ status: 'done' }), task({ id: 'a', start: undefined }), task({ id: 'b', status: 'inbox', date: undefined, start: undefined })],
    });
    expect(computeReminders(data, NOW, on)).toEqual([]);
  });

  it('bỏ mốc đã qua, kể cả việc bắt đầu chưa tới nhưng giờ báo đã qua', () => {
    const data = withData({ tasks: [task({ id: 'past', start: 8 * 60 }), task({ id: 'soon', start: 9 * 60 + 5 })] });
    expect(computeReminders(data, NOW, on)).toEqual([]);
  });

  it('sinceMs lùi mốc cắt để thấy nhắc vừa đến hạn', () => {
    const data = withData({ tasks: [task({ start: 9 * 60 + 8 })] });
    const list = computeReminders(data, NOW, on, NOW.getTime() - 5 * 60000);
    expect(list).toHaveLength(1);
    expect(dueReminders(list, NOW.getTime(), new Set())).toHaveLength(1);
    expect(dueReminders(list, NOW.getTime(), new Set([list[0].key]))).toHaveLength(0);
  });

  it('chỉ tính 7 ngày tới', () => {
    const data = withData({ tasks: [task({ id: 'in', date: '2026-12-16' }), task({ id: 'out', date: '2026-12-17' })] });
    expect(computeReminders(data, NOW, on).map((r) => r.key)).toEqual(['task:in:2026-12-16:840']);
  });

  it('cắt tên việc dài và giới hạn 200 phần tử theo thứ tự thời gian', () => {
    const tasks = Array.from({ length: 260 }, (_, i) => task({ id: `t${i}`, date: '2026-12-11', start: i % 1000 === 0 ? 600 : 600 + (i % 400), title: 'x'.repeat(300) }));
    const list = computeReminders(withData({ tasks }), NOW, on);
    expect(list).toHaveLength(MAX_REMINDERS);
    expect(list[0].title.length).toBeLessThanOrEqual(120);
    const times = list.map((r) => r.fire_at);
    expect([...times].sort()).toEqual(times);
  });

  it('buổi lặp ảo của chuỗi cũng được nhắc', () => {
    const series: TaskSeries = { id: 's1', title: 'Ôn TOEIC', labelId: 'hoc', duration: 60, start: 19 * 60, firstDate: '2026-12-01', cadence: 'daily', skipped: ['2026-12-12'] };
    const list = computeReminders(withData({ taskSeries: [series] }), NOW, on);
    const days = list.map((r) => r.key.split(':')[2]);
    expect(days).toEqual(['2026-12-10', '2026-12-11', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16']);
  });

  it('thói quen có giờ: nhắc đúng giờ mỗi ngày, bỏ ngày đã tick và giờ đã qua', () => {
    const data = withData({ habits: [habit({ log: { '2026-12-11': true } })] });
    const list = computeReminders(data, NOW, on);
    // 10/12 07:30 đã qua, 11/12 đã tick
    expect(list.map((r) => r.key)).toEqual(['12', '13', '14', '15', '16'].map((d) => `habit:h1:2026-12-${d}:450`));
    expect(list[0].body).toBe('Đến giờ thực hiện · 07:30');
    expect(new Date(list[0].fire_at).getTime()).toBe(new Date(2026, 11, 12, 7, 30).getTime());
  });

  it('thói quen không giờ hoặc tắt nhắc thói quen thì không có nhắc', () => {
    expect(computeReminders(withData({ habits: [habit({ at: undefined })] }), NOW, on)).toEqual([]);
    expect(computeReminders(withData({ habits: [habit()] }), NOW, { ...on, habits: false })).toEqual([]);
  });

  it('thói quen đã có khối riêng trên lịch hôm đó thì không nhắc đôi', () => {
    const data = withData({ habits: [habit({ at: '18:00' })], tasks: [task({ id: 'blk', habitId: 'h1', title: 'Tập yoga', date: '2026-12-10', start: 18 * 60 })] });
    const keys = computeReminders(data, NOW, on).map((r) => r.key);
    expect(keys).toContain('task:blk:2026-12-10:1080');
    expect(keys).not.toContain('habit:h1:2026-12-10:1080');
    expect(keys).toContain('habit:h1:2026-12-11:1080');
  });

  it('đổi giờ nhắc thói quen thì khóa đổi theo, để máy chủ không coi là nhắc đã gửi', () => {
    const keyToday = (at: string) => computeReminders(withData({ habits: [habit({ at })] }), NOW, on)[0].key;
    expect(keyToday('10:00')).toBe('habit:h1:2026-12-10:600');
    expect(keyToday('20:00')).toBe('habit:h1:2026-12-10:1200');
    // giữ nguyên giờ thì khóa giữ nguyên, không gửi lại
    expect(keyToday('10:00')).toBe(keyToday('10:00'));
  });

  it('notifyOf dùng mặc định khi chưa cài đặt', () => {
    expect(notifyOf(emptyData())).toEqual({ enabled: false, leadMinutes: 10, habits: true });
  });

  it('notifyOf giữ nguyên số phút nguyên hợp lệ (0..1440) và chỉ fallback về 10 khi không hợp lệ', () => {
    const withLead = (leadMinutes: number) =>
      notifyOf({ settings: { ...emptyData().settings, notify: { enabled: true, leadMinutes, habits: true } } }).leadMinutes;
    expect(withLead(0)).toBe(0);
    expect(withLead(60)).toBe(60);
    expect(withLead(1440)).toBe(1440);
    expect(withLead(-5)).toBe(10);
    expect(withLead(Number.NaN)).toBe(10);
    expect(withLead(12.5)).toBe(10);
    expect(withLead(9999)).toBe(10);
  });

  it('computeReminders với leadMinutes = 0 báo đúng giờ và không viết "còn 0 phút"', () => {
    const [r] = computeReminders(withData({ tasks: [task({})] }), NOW, { ...on, leadMinutes: 0 });
    expect(new Date(r.fire_at).getTime()).toBe(new Date(2026, 11, 10, 14, 0).getTime());
    expect(r.body).toBe('Đến giờ bắt đầu · 14:00');
    expect(r.body).not.toContain('còn 0 phút');
  });

  it('computeReminders với leadMinutes = 60 và guard khi leadMinutes không hợp lệ', () => {
    const [r60] = computeReminders(withData({ tasks: [task({})] }), NOW, { ...on, leadMinutes: 60 });
    expect(new Date(r60.fire_at).getTime()).toBe(new Date(2026, 11, 10, 13, 0).getTime());
    expect(r60.body).toBe('Bắt đầu 14:00 · còn 1 giờ');

    const [rInvalid] = computeReminders(withData({ tasks: [task({})] }), NOW, { ...on, leadMinutes: 9999 });
    expect(new Date(rInvalid.fire_at).getTime()).toBe(new Date(2026, 11, 10, 13, 50).getTime());
    expect(rInvalid.body).toBe('Bắt đầu 14:00 · còn 10 phút');
  });

  it('gắn icon theo nhãn, pushUrl <= 200 ký tự và dựng nút thao tác màn hình khóa + ảnh bầu trời theo giờ', () => {
    const [r] = computeReminders(withData({ tasks: [task({ labelId: 'hoc', duration: 45, title: 'Ôn giải tích chương 3' })] }), NOW, on);
    expect(r.kind).toBe('task');
    expect(r.icon).toBe('/notify/icon-hoc.png');
    expect(r.pushUrl).toBe('/hom-nay?n=task&p=hoc&m=45');
    expect(r.pushUrl!.length).toBeLessThanOrEqual(200);

    const payload = noticePayloadForReminder(r, 17);
    // thông báo gọn: giờ đứng đầu rồi tên việc; dòng phụ chỉ còn thời gian còn lại; nút Tập trung vẫn lấy đúng tên việc
    expect(payload.title).toBe('14:00 · Ôn giải tích chương 3');
    expect(payload.body).toBe('còn 10 phút');
    expect(payload.actionUrls.focus).toContain(`task=${encodeURIComponent('Ôn giải tích chương 3').replace(/%20/g, '+')}`);
    expect(payload.icon).toBe('/notify/icon-hoc.png');
    expect(payload.image).toBeUndefined();
    expect(payload.actions).toEqual([
      { action: 'focus', title: 'Tập trung 45p' },
      { action: 'calendar', title: 'Xem Lịch' },
    ]);
    expect(payload.actionUrls.focus).toContain('/tap-trung?');
    expect(payload.actionUrls.focus).toContain('min=45');
    expect(skyBannerForHour(7)).toBe('/notify/sky-morning.png');
    expect(skyBannerForHour(12)).toBe('/notify/sky-day.png');
    expect(skyBannerForHour(17)).toBe('/notify/sky-sunset.png');
    expect(skyBannerForHour(22)).toBe('/notify/sky-night.png');
  });

  it('Bản tin nhịp sáng: tóm tắt nhiều dòng <= 200 ký tự, bỏ ngày trống, đổi khóa theo giờ và dùng chung tag nhip-today-digest', () => {
    // Ngày hoàn toàn trống -> không sinh thông báo rác
    expect(computeReminders(withData({}), NOW, { ...on, morningDigest: true, digestMinutes: 600 })).toEqual([]);

    const data = withData({
      tasks: [
        task({ id: 't1', date: '2026-12-11', start: 510, duration: 45, title: 'Họp sản phẩm' }),
        task({ id: 't2', date: '2026-12-11', start: 840, duration: 60, title: 'Viết báo cáo tuần' }),
      ],
      habits: [habit({ at: undefined, name: 'Uống nước ấm' })],
    });
    const list = computeReminders(data, NOW, { ...on, morningDigest: true, digestMinutes: 450 });
    const d11 = list.find((r) => r.key === 'digest:2026-12-11:450');
    expect(d11).toBeDefined();
    expect(d11!.kind).toBe('digest');
    expect(d11!.icon).toBe('/notify/icon-sun.png');
    expect(d11!.title).toBe('Hôm nay · 2 việc · 1 thói quen');
    expect(d11!.body).toContain('08:30 Họp sản phẩm\n');
    expect(d11!.body).toContain('14:00 Viết báo cáo tuần');
    expect(d11!.body).not.toContain('(45p)');
    expect(d11!.body).toContain('Mầm hôm nay: Uống nước ấm');
    expect(d11!.body.length).toBeLessThanOrEqual(200);

    const notice = noticePayloadForReminder(d11!, 7);
    expect(notice.tag).toBe('nhip-today-digest');
    expect(notice.image).toBe('/notify/sky-morning.png');
    expect(notice.actions[0]).toEqual({ action: 'today', title: 'Mở Hôm nay' });
  });
});
