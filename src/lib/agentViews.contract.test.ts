// @vitest-environment node
/**
 * Hợp đồng dùng chung với Trợ lý: contracts/views.json. App phải tính ra đúng `expected`;
 * agent/tests/test_contract_views.py kiểm cách Trợ lý tự tính (khi app cũ không gửi views) cũng ra đúng như vậy.
 * Đổi cách tính có chủ đích thì chạy UPDATE_CONTRACT=1 npx vitest run src/lib/agentViews.contract.test.ts rồi sửa Trợ lý cho khớp.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildViews, type AgentViews } from './agentViews';
import type { Goal, Habit, Task } from '../store/types';

// process chỉ có khi chạy test bằng Node; không khai báo toàn cục (như agentSnapshot.test.ts)
const nodeProcess = (globalThis as unknown as { process: { cwd(): string; env: Record<string, string | undefined> } }).process;
const FILE = resolve(nodeProcess.cwd(), 'contracts/views.json');

interface Contract {
  note: string;
  today: string;
  now: number;
  data: { tasks: Task[]; habits: Habit[]; goals: Goal[] };
  expected: AgentViews | null;
}

describe('hợp đồng số liệu gửi Trợ lý', () => {
  it('app tính ra đúng bộ số trong contracts/views.json', () => {
    const c = JSON.parse(readFileSync(FILE, 'utf8')) as Contract;
    const got = buildViews(c.data, c.today, c.now);
    if (nodeProcess.env.UPDATE_CONTRACT === '1') {
      writeFileSync(FILE, JSON.stringify({ ...c, expected: got }, null, 2) + '\n');
      return;
    }
    expect(got).toEqual(c.expected);
  });
});
