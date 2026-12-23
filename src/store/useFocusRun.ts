import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { isInGrace, isOvertime, isPaused, type FocusRun } from '../lib/focus';
import { RUN_EVENT, RUN_KEY, loadRun, saveRun } from './focus';
import { workspaceKey } from './workspace';

/** Nghe mọi thay đổi của phiên đang chạy và phiên vừa ghi, kể cả từ tab khác. */
export const theoDoiPhien = (fn: () => void) => {
  window.addEventListener(RUN_EVENT, fn);
  window.addEventListener('storage', fn);
  return () => {
    window.removeEventListener(RUN_EVENT, fn);
    window.removeEventListener('storage', fn);
  };
};
export const usePhienVuaGhi = (doc: () => string | null) => useSyncExternalStore(theoDoiPhien, doc);

/** Nhịp chạy theo mốc thời gian: đợi đúng lúc số giây tiếp theo đổi (hỗ trợ cả đếm ngược và đếm dư flow). */
const delayToNextSecond = (target: number, up = false) => {
  const diff = up ? Date.now() - target : target - Date.now();
  const rem = ((diff % 1000) + 1000) % 1000;
  const ms = up ? 1000 - rem : rem;
  return (ms > 0 ? ms : 1000) + 20;
};

/**
 * Phiên đang chạy và giây hiện tại, dùng chung cho trang Tập trung và phòng học.
 * Hết giờ do bộ theo dõi ở khung chung xử lý (ghi phiên, chuông); ở đây chỉ theo trạng thái đã lưu.
 */
export function useFocusRun(): { run: FocusRun | null; now: number; commit: (next: FocusRun | null) => void } {
  const [run, setRun] = useState<FocusRun | null>(() => loadRun());
  const [now, setNow] = useState(() => Date.now());
  const commit = useCallback((next: FocusRun | null) => {
    saveRun(next);
    setRun(next);
    setNow(Date.now());
  }, []);

  const ticking = !!run && !run.ended && !isPaused(run);
  const target = run ? (isInGrace(run) ? (run.graceEnd ?? run.end) : run.end) : 0;
  const up = !!run && isOvertime(run);
  useEffect(() => {
    if (!ticking) return;
    let id: number;
    const loop = () => {
      setNow(Date.now());
      id = window.setTimeout(loop, delayToNextSecond(target, up));
    };
    id = window.setTimeout(loop, delayToNextSecond(target, up));
    const wake = () => {
      if (document.visibilityState === 'visible') setNow(Date.now());
    };
    document.addEventListener('visibilitychange', wake);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [ticking, target, up]);

  useEffect(() => {
    const sync = () => {
      const stored = loadRun();
      setRun((cur) => (JSON.stringify(cur) === JSON.stringify(stored) ? cur : stored));
      setNow(Date.now());
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === workspaceKey(RUN_KEY) || e.key === null) sync();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(RUN_EVENT, sync);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(RUN_EVENT, sync);
    };
  }, []);
  return { run, now, commit };
}
