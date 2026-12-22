import { useStore } from '../../store/store';

/** Hoàn thành nhiều việc, một bước hoàn tác. */
export function doneTaskIds(ids: string[]) {
  useStore.getState().patchTasks(ids, { status: 'done' }, `Đã hoàn thành ${ids.length} việc`);
}
