import { layoutLanes, type Ev } from '../../lib/calendar';

/** Chia làn cho các khối chồng nhau; trả về từng việc kèm làn của nó. */
export function layoutLanesMin(list: readonly Ev[]): Array<{ ev: Ev; lane: number; lanes: number }> {
  const byId = new Map(list.map((e) => [e.id, e]));
  return layoutLanes([...list], 0).map((l) => ({ ev: byId.get(l.id)!, lane: l.lane, lanes: l.lanes }));
}
