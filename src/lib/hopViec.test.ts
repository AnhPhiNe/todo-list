import { describe, expect, it } from 'vitest';
import { appDataSchema, type Label, type Task } from '../store/types';
import { seedData } from '../store/seed';
import { migrateCoreLabelColors } from '../store/labelColors';
import { applyFilter, boardColumns, doneGroups, donOrder, groupInbox, isGentle, laterGroups, matchQuery, nextAvail, NO_FILTER, pendingTasks, planTight, splitLines, todayLoad } from './hopViec';

const TODAY = '2026-12-13';
const mk = (id: string, o: Partial<Task> = {}): Task => ({ id, title: id, labelId: 'hoc', duration: 30, status: 'inbox', createdAt: TODAY, ...o });

describe('splitLines', () => {
  it('bỏ ký hiệu đầu dòng và dòng trống', () => {
    expect(splitLines('- một\n• hai\n* ba\n+ bốn\n1. năm\n2) sáu\n[ ] bảy\n\n  tám  ')).toEqual(['một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám']);
  });
  it('giữ chữ số đầu câu không phải số thứ tự', () => {
    expect(splitLines('20 từ vựng')).toEqual(['20 từ vựng']);
  });
});

describe('lọc theo thời gian rảnh và Việc nhẹ', () => {
  const ts = [mk('a', { duration: 10 }), mk('b', { duration: 45 }), mk('c', { duration: 20, urgent: true }), mk('d', { duration: 20, due: '2026-12-14' }), mk('e', { duration: 20, due: '2026-12-12' }), mk('f', { duration: 25, due: '2026-12-20' })];
  it('avail giữ việc vừa khoảng rảnh', () => {
    expect(applyFilter(ts, { ...NO_FILTER, avail: 15 }, TODAY, 600).map((t) => t.id)).toEqual(['a']);
  });
  it('Việc nhẹ loại gấp, quá hạn, hạn trong 1 ngày, dài hơn 30 phút', () => {
    expect(applyFilter(ts, { ...NO_FILTER, gentle: true }, TODAY, 600).map((t) => t.id)).toEqual(['a', 'f']);
    expect(isGentle(mk('x', { duration: 31 }), TODAY, 0)).toBe(false);
  });
  it('mốc kế tiếp', () => {
    expect(nextAvail(15)).toBe(30);
    expect(nextAvail(30)).toBe(60);
    expect(nextAvail(60)).toBeNull();
    expect(nextAvail(null)).toBeNull();
  });
});

describe('nhóm', () => {
  it('đúng thứ tự năm nhóm', () => {
    const ts = [
      mk('con'), mk('ghim', { pinned: true }), mk('qua', { due: '2026-12-01' }), mk('gap', { urgent: true }), mk('sap', { due: '2026-12-15' }),
    ];
    const g = groupInbox(ts, TODAY, 600);
    expect(g.map((x) => x.key)).toEqual(['ghim', 'gap', 'conLai']);
    expect(g[1].tasks.map((t) => t.id)).toEqual(['qua', 'gap', 'sap']);
    expect(g[2].minutes).toBe(30);
  });
  it('việc có ngày chưa giờ vẫn nằm trong Đang chờ', () => {
    expect(pendingTasks([mk('a'), mk('b', { status: 'scheduled', date: '2026-12-14' }), mk('c', { status: 'scheduled', date: TODAY, start: 600 })]).map((t) => t.id).sort()).toEqual(['a', 'b']);
  });
});

describe('Nhịp vừa đủ', () => {
  const ts = [mk('s1', { status: 'scheduled', date: TODAY, start: 14 * 60, duration: 120 })];
  it('tính tải hôm nay', () => {
    const l = todayLoad(ts, TODAY, 17 * 60);
    expect(l.left).toBe(0);
    expect(l.room).toBe(5 * 60);
  });
  it('quá sức khi vượt 8 giờ hoặc chỗ trống ít', () => {
    expect(planTight({ total: 7 * 60, room: 300 }, 90)).toBe(true);
    expect(planTight({ total: 60, room: 40 }, 30)).toBe(true);
    expect(planTight({ total: 60, room: 300 }, 30)).toBe(false);
  });
});

describe('Để sau và Đã xong', () => {
  it('gom Để sau theo độ lâu', () => {
    const ts = [mk('a', { status: 'later', createdAt: '2026-12-10' }), mk('b', { status: 'later', createdAt: '2026-11-25' }), mk('c', { status: 'later', createdAt: '2026-09-01' })];
    expect(laterGroups(ts, TODAY).map((g) => g.name)).toEqual(['Tuần này', 'Tháng này', 'Lâu hơn']);
  });
  it('Đã xong mặc định 5 ngày, Xem cũ hơn mở thêm 30 ngày, không giới hạn 200', () => {
    const many = Array.from({ length: 260 }, (_, i) => mk('d' + i, { status: 'done', doneAt: '2026-12-13' }));
    const old = mk('old', { status: 'done', doneAt: '2026-12-01' });
    const older = mk('older', { status: 'done', doneAt: '2026-10-01' });
    const r0 = doneGroups([...many, old, older], TODAY, 0);
    expect(r0.shown).toBe(260);
    expect(r0.older).toBe(2);
    const r1 = doneGroups([...many, old, older], TODAY, 1);
    expect(r1.shown).toBe(261);
    expect(doneGroups([...many, old, older], TODAY, 3).shown).toBe(262);
  });
  it('mở đúng việc cũ khi có ?id=', () => {
    const o = mk('o', { status: 'done', doneAt: '2026-01-01' });
    expect(doneGroups([o], TODAY, 0, 'o').shown).toBe(1);
  });
});

describe('tìm, Dọn, Bảng', () => {
  const labels: Label[] = [{ id: 'hoc', name: 'Học tập', color: '#fff' }, { id: 'viec', name: 'Công việc', color: '#000' }];
  it('tìm không dấu, cả theo tên nhãn', () => {
    expect(matchQuery(mk('Gửi báo cáo'), labels, 'bao cao')).toBe(true);
    expect(matchQuery(mk('x', { labelId: 'viec' }), labels, 'cong viec')).toBe(true);
    expect(matchQuery(mk('x'), labels, 'zzz')).toBe(false);
  });
  it('Dọn: việc cũ hơn 7 ngày lên trước', () => {
    const r = donOrder([mk('moi'), mk('cu', { createdAt: '2026-12-01' })], TODAY);
    expect(r[0].id).toBe('cu');
  });
  it('Bảng có cột Chưa có nhãn', () => {
    const cols = boardColumns([mk('a'), mk('b', { labelId: 'zz' })], labels);
    expect(cols.map((c) => c.id)).toEqual(['hoc', '']);
  });
});

describe('pinned và màu nhãn lõi', () => {
  it('dữ liệu cũ không có pinned vẫn đọc được', () => {
    const d = seedData(TODAY);
    const r = appDataSchema.safeParse(JSON.parse(JSON.stringify(d)));
    expect(r.success).toBe(true);
    expect(r.success && r.data.tasks.every((t) => t.pinned === undefined)).toBe(true);
    const withPin = appDataSchema.parse({ ...d, tasks: [{ ...d.tasks[0], pinned: true }] });
    expect(withPin.tasks[0].pinned).toBe(true);
  });
  it('đổi màu mặc định cũ, giữ màu người dùng đã đổi', () => {
    const out = migrateCoreLabelColors([
      { id: 'hoc', color: '#7CE3B0' },
      { id: 'viec', color: '#123456' },
      { id: 'sk', color: '#9ec2ff' },
      { id: 'tuy', color: '#ff9ac6' },
    ]);
    expect(out.map((l) => l.color)).toEqual(['#7fd6b8', '#123456', '#8fb8ff', '#ff9ac6']);
  });
  it('không có gì đổi thì giữ tham chiếu', () => {
    const a = [{ id: 'hoc', color: '#7fd6b8' }];
    expect(migrateCoreLabelColors(a)).toBe(a);
  });
});
