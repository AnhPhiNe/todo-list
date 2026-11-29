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
});
