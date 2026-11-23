import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { seedData } from '../store/seed';
import { buildSnapshot, snapshotVersion } from './agentSnapshot';

const FIXTURE = resolve(process.cwd(), 'agent/fixtures/seed-snapshot.json');
const TODAY = '2026-11-22';
const NOW = 870; // 14:30

describe('ảnh chụp cho Trợ lý Nhịp', () => {
  const snap = buildSnapshot(seedData(TODAY), TODAY, NOW);

  it('không có Nhật ký, chỉ có dữ liệu cần thiết', () => {
    expect(Object.keys(snap)).not.toContain('journal');
    expect(snap.focus.every((f) => f.date <= TODAY)).toBe(true);
    expect(snap.habits.every((h) => Object.keys(h.log).every((k) => k <= TODAY))).toBe(true);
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
    if (process.env.UPDATE_FIXTURES) writeFileSync(FIXTURE, json);
    expect(readFileSync(FIXTURE, 'utf8').replace(/\r\n/g, '\n')).toBe(json);
  });
});
