import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { seedData } from '../store/seed';
import { buildSnapshot, snapshotVersion } from './agentSnapshot';

// process chỉ có khi chạy test bằng Node; không khai báo toàn cục để mã chạy trên trình duyệt không lỡ dùng nó
const nodeProcess = (globalThis as unknown as { process: { cwd(): string; env: Record<string, string | undefined> } }).process;
const FIXTURE = resolve(nodeProcess.cwd(), 'agent/fixtures/seed-snapshot.json');
const TODAY = '2026-11-22';
const NOW = 870; // 14:30

describe('ảnh chụp cho Trợ lý Nhịp', () => {
  const snap = buildSnapshot(seedData(TODAY), TODAY, NOW);

  it('không có Nhật ký, chỉ có dữ liệu cần thiết', () => {
    expect(Object.keys(snap)).not.toContain('journal');
    expect(snap.focus.every((f) => f.date <= TODAY)).toBe(true);
    expect(snap.habits.every((h) => Object.keys(h.log).every((k) => k <= TODAY))).toBe(true);
  });

  it('giữ tiến độ nhưng không gửi nội dung riêng hay danh sách việc con của mục tiêu', () => {
    const data = seedData(TODAY);
    const secret = 'Nội dung riêng không gửi';
    const result = buildSnapshot({
      ...data,
      focus: data.focus.map(f => ({ ...f, title: secret })),
      goals: data.goals.map(g => ({ ...g, why: secret, doneWhen: secret })),
      habits: data.habits.map(h => ({ ...h, goalId: secret, privateNote: secret })),
    }, TODAY, NOW);
    expect(JSON.stringify(result)).not.toContain(secret);
    expect(result.views?.goals).toEqual(snap.views?.goals);
    expect(result.views?.goals.some(g => g.tasksTotal > 0 && g.nextTask)).toBe(true);
    expect(result.goals.flatMap(g => g.milestones).every(m => !('tasks' in m))).toBe(true);
    expect(result.focus.every(f => !('title' in f))).toBe(true);
  });

  it('sở thích buổi gửi bằng trường period, kể cả bản lưu trước khi có trường này', () => {
    const data = seedData(TODAY);
    data.memories = [
      { id: 'old', text: 'Ưu tiên xếp việc vào buổi tối', kind: 'pref', source: 'schedule_feedback', createdAt: TODAY },
      { id: 'note', text: 'Ưu tiên xếp việc vào buổi tối', kind: 'pref', createdAt: TODAY },
    ];
    const sent = buildSnapshot(data, TODAY, NOW).memories;
    expect(sent.find((m) => m.id === 'old')?.period).toBe('toi');
    expect(sent.find((m) => m.id === 'note')?.period).toBeUndefined(); // chỉ bản app tự ghi sau thẻ xếp lịch
    expect(data.memories[0].period).toBeUndefined(); // không sửa dữ liệu đã lưu
  });

  it('không gửi số lần dời (moves) cho Trợ lý và không đổi dấu vân tay', () => {
    const d = seedData(TODAY);
    const marked = { ...d, tasks: d.tasks.map((t, i) => (i === 0 ? { ...t, moves: 3 } : t)) };
    const withMoves = buildSnapshot(marked, TODAY, NOW);
    expect(JSON.stringify(withMoves)).not.toContain('moves');
    expect(withMoves).toEqual(snap);
    expect(snapshotVersion(marked.tasks)).toBe(snapshotVersion(d.tasks));
  });

  it('phiên bản đổi khi việc đổi, không đổi khi thứ tự đổi', () => {
    const d = seedData(TODAY);
    const v = snapshotVersion(d.tasks);
    expect(snapshotVersion([...d.tasks].reverse())).toBe(v);
    expect(snapshotVersion(d.tasks.map((t, i) => (i === 0 ? { ...t, start: 600 } : t)))).not.toBe(v);
  });

  // Hợp đồng với phía Python: agent/fixtures/seed-snapshot.json phải trùng với ảnh chụp app tạo ra.
  // Cập nhật: UPDATE_FIXTURES=1 npx vitest run src/lib/agentSnapshot.test.ts
  it('dữ liệu mẫu dùng chung với Python còn khớp', () => {
    const json = JSON.stringify(snap, null, 2) + '\n';
    if (nodeProcess.env.UPDATE_FIXTURES) writeFileSync(FIXTURE, json);
    expect(readFileSync(FIXTURE, 'utf8').replace(/\r\n/g, '\n')).toBe(json);
  });

  it('giới hạn danh sách gửi lên AI đúng ngưỡng schema khi dữ liệu lớn', () => {
    const base = seedData(TODAY);
    const bigTasks = Array.from({ length: 620 }, (_, i) => ({
      ...base.tasks[0],
      id: `bulk-${i}`,
      title: `Việc ${i}`,
      status: (i < 550 ? 'done' : 'inbox') as 'done' | 'inbox',
      date: TODAY,
      doneAt: TODAY,
      moves: 0,
    }));
    const bigFocus = Array.from({ length: 1200 }, (_, i) => ({
      id: `f-${i}`,
      date: TODAY,
      start: 480 + (i % 60),
      minutes: 25,
      title: `Phiên ${i}`,
      labelId: base.labels[0].id,
    }));
    const capped = buildSnapshot({ ...base, tasks: bigTasks, focus: bigFocus }, TODAY, NOW);
    expect(capped.tasks).toHaveLength(500);
    // Tất cả 70 việc inbox chưa xong phải được giữ lại trước khi lấp bằng việc đã xong
    expect(capped.tasks.filter((t) => t.status === 'inbox')).toHaveLength(70);
    expect(capped.focus).toHaveLength(1000);
  });

  it('giữ khoảng bận trong ngày của các việc bị bỏ khỏi ảnh chụp khi vượt trần', () => {
    const d = seedData(TODAY);
    const base = { ...d.tasks[0], status: 'scheduled' as const, duration: 15 };
    const tasks = [
      ...Array.from({ length: 500 }, (_, i) => ({ ...base, id: `xa${i}`, date: '2027-01-01', start: 600 })),
      { ...base, id: 'xong1', status: 'done' as const, date: TODAY, start: 900, duration: 30 },
      { ...base, id: 'xong2', status: 'done' as const, date: TODAY, start: 920, duration: 30 },
    ];
    const snapshot = buildSnapshot({ ...d, tasks }, TODAY, NOW);
    expect(snapshot.omitted?.tasks).toBe(2);
    expect(snapshot.coveredDates).toContain(TODAY);
    expect(snapshot.additionalBusy).toEqual([{ date: TODAY, start: 900, duration: 50 }]);
  });

  it('gửi việc cũ và ưu tiên đúng ngày người dùng hỏi khi lịch vượt trần', () => {
    const d = seedData(TODAY);
    const old = { ...d.tasks[0], id: 'old', status: 'scheduled' as const, date:'2025-01-01', start:540 };
    expect(buildSnapshot({ ...d, tasks:[old] }, TODAY, NOW).tasks.map(t=>t.id)).toEqual(['old']);
    const many = Array.from({length:510}, (_,i)=>({...old, id:'today'+i,date:TODAY}));
    const full = {...d, tasks:[old,...many]};
    const limited = buildSnapshot(full, TODAY, NOW);
    expect(limited.incompleteCalendarDates).toContain(old.date);
    const targeted = buildSnapshot(full, TODAY, NOW, 'Ngày 01/01/2025 có việc nào?');
    expect(targeted.tasks[0].id).toBe(old.id);
    expect(targeted.incompleteCalendarDates).not.toContain(old.date);
  });
});
