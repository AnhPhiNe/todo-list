/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import base from '../vite.config';

// Config for scripts/eval-e2e.ts only (not part of the normal `npx vitest run`): same jsdom environment and setup as the app tests.
export default defineConfig({
  ...base,
  test: { ...base.test, include: ['scripts/eval-e2e.ts'], testTimeout: 600_000 },
});
