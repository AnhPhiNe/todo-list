import { appDataSchema, type AppData, type HangSettings } from '../store/types';
import { followsSeriesTemplate, seriesOccursOn } from '../store/repeat';
import { fmtClock, fmtDayMonth, fmtDuration } from './time';

export type CloudChoice = 'local' | 'remote';

export interface CloudConflict {
  key: string;
  title: string;
  local: string;
  remote: string;
}

const collections = {
  tasks: 'Việc',
  labels: 'Nhãn',
  habits: 'Thói quen',
  goals: 'Mục tiêu',
  focus: 'Phiên tập trung',
  journal: 'Nhật ký',
  memories: 'Trí nhớ',
  taskSeries: 'Lịch lặp',
} as const;
type Collection = keyof typeof collections;
type RecordValue = Record<string, unknown>;

export function canonical(value: unknown): string | undefined {
  return JSON.stringify(value, (_key, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

const same = (a: unknown, b: unknown) => a === b || canonical(a) === canonical(b);

function describe(value: unknown): string {
  if (value === undefined) return 'Đã xóa';
  if (!value || typeof value !== 'object') return String(value);
  if (Array.isArray(value)) return 'Đổi thứ tự danh sách';
  const row = value as RecordValue;
  const name = row.title ?? row.name ?? row.text ?? row.free ?? (Array.isArray(row.answers) ? row.answers.filter(Boolean).join(' · ') : '');
  const details = [
    typeof name === 'string' ? name.trim() : '',
    typeof row.date === 'string' ? fmtDayMonth(row.date) : '',
    typeof row.start === 'number' ? fmtClock(row.start) : '',
    typeof row.duration === 'number' ? fmtDuration(row.duration) : '',
    typeof row.due === 'string' ? `hạn ${fmtDayMonth(row.due)}` : '',
    row.status === 'done' ? 'Đã xong' : row.status === 'later' ? 'Để sau' : '',
  ].filter(Boolean);
  return details.join(' · ').slice(0, 180) || 'Đã cập nhật';
}

function indexRows(data: AppData, field: Collection) {
  const rows = new Map<string, RecordValue>();
  const key = field === 'journal' ? 'date' : 'id';
  for (const row of (data[field] ?? []) as RecordValue[]) {
    const id = row[key];
    // Một bản sao cũ có thể có hai bản ghi trùng khóa. Không tự bỏ bản nào.
    if (typeof id !== 'string' || rows.has(id)) return null;
    rows.set(id, row);
  }
  return rows;
}

/** Giữ thứ tự ưu tiên và chèn mục chỉ có ở nguồn kia gần mục kề nhau. */
function mergeOrder(primary: string[], secondary: string[], kept: Map<string, RecordValue>): RecordValue[] {
  const primaryIds = new Set(primary.filter((id) => kept.has(id)));
  const before = new Map<string | null, string[]>();
  let anchor: string | null = null;
  for (let i = secondary.length - 1; i >= 0; i--) {
    const id = secondary[i];
    if (primaryIds.has(id)) anchor = id;
    else if (kept.has(id)) {
      const bucket = before.get(anchor) ?? [];
      bucket.push(id);
      before.set(anchor, bucket);
    }
  }
  return [...primaryIds, null].flatMap((id) => {
    const items = (before.get(id) ?? []).reverse().map((key) => kept.get(key)!);
    if (id !== null) items.push(kept.get(id)!);
    return items;
  });
}

/** Hạng không bao giờ hỏi người dùng: lấy hạng cao hơn, công tắc tắt thì theo bên vừa đổi. */
function mergeHang(base: HangSettings | undefined, local: HangSettings | undefined, remote: HangSettings | undefined): HangSettings | undefined {
  if (!local && !remote) return undefined;
  const cao = Math.max(local?.cao ?? 0, remote?.cao ?? 0);
  const tat = !!local?.tat === !!base?.tat ? remote?.tat : local?.tat;
  return { ...remote, ...local, cao, tat };
}

/**
 * App tự tạo bản ghi cho buổi lặp khi người dùng xem Lịch. Máy này vừa tạo bản ghi mà máy kia đã dừng, dời lịch hay bỏ buổi đó thì
 * bản ghi không còn chuỗi nào chứa: bỏ đi. Buổi đã sửa riêng, đã xong, hay cả hai máy đều có thì giữ.
 */
function dropLeftoverSessions(merged: AppData, local: AppData, remote: AppData): void {
  const byId = <T extends { id: string }>(rows: readonly T[] = []) => new Map(rows.map((row) => [row.id, row]));
  const live = byId(merged.taskSeries);
  const sides = [local, remote].map((side) => ({ tasks: byId(side.tasks), series: byId(side.taskSeries) }));
  merged.tasks = merged.tasks.filter((t) => {
    if (!t.repeatSeriesId || !t.repeatOn || t.status !== 'scheduled') return true;
    const now = live.get(t.repeatSeriesId);
    if (now && seriesOccursOn(now, t.repeatOn)) return true;
    const holders = sides.filter((side) => side.tasks.has(t.id));
    const own = holders.length === 1 ? holders[0]!.series.get(t.repeatSeriesId) : undefined;
    return !(own && seriesOccursOn(own, t.repeatOn) && followsSeriesTemplate(t, own));
  });
}

/** Mỗi bản ghi là một đơn vị để không ghép trạng thái, ngày và giờ từ hai lần sửa khác nhau. */
export function mergeCloudData(
  base: AppData,
  local: AppData,
  remote: AppData,
  choices: ReadonlyMap<string, CloudChoice> = new Map(),
): { data: AppData; conflicts: CloudConflict[] } | null {
  const conflicts: CloudConflict[] = [];
  const pick = <T,>(key: string, title: string, original: T, here: T, there: T, show: (value: T) => string = describe): T => {
    if (same(here, there) || same(there, original)) return here;
    if (same(here, original)) return there;
    const choice = choices.get(key);
    if (!choice) conflicts.push({ key, title, local: show(here), remote: show(there) });
    return choice === 'remote' ? there : here;
  };
  const data: RecordValue = {};
  for (const field of Object.keys(collections) as Collection[]) {
    if (base[field] === undefined && local[field] === undefined && remote[field] === undefined) continue;
    const original = indexRows(base, field);
    const here = indexRows(local, field);
    const there = indexRows(remote, field);
    if (!original || !here || !there) return null;
    const hereOrder = [...here.keys()];
    const thereOrder = [...there.keys()];
    const keys = new Set([...hereOrder, ...thereOrder]);
    const kept = new Map<string, RecordValue>();
    for (const id of keys) {
      const h = here.get(id);
      const r = there.get(id);
      const label = h?.title ?? h?.name ?? r?.title ?? r?.name ?? (field === 'journal' ? fmtDayMonth(id) : '');
      const title = typeof label === 'string' && label ? `${collections[field]} · ${label}` : collections[field];
      const chosen = pick(JSON.stringify([field, id]), title, original.get(id), h, r);
      if (chosen) kept.set(id, chosen);
    }
    const common = [...original.keys()].filter((id) => here.has(id) && there.has(id) && kept.has(id));
    const commonIds = new Set(common);
    const h = hereOrder.filter((id) => commonIds.has(id));
    const r = thereOrder.filter((id) => commonIds.has(id));
    const order = pick(JSON.stringify(['order', field]), `Thứ tự · ${collections[field]}`, common, h, r,
      (ids) => ids.slice(0, 4).map((id) => describe(kept.get(id))).join(' → ') + (ids.length > 4 ? '…' : ''),
    );
    data[field] = order === r ? mergeOrder(thereOrder, hereOrder, kept) : mergeOrder(hereOrder, thereOrder, kept);
  }
  const mergeFields = (section: string, initial: RecordValue, here: RecordValue, there: RecordValue, reserved?: ReadonlySet<string>) =>
    Object.fromEntries([...new Set([...Object.keys(here), ...Object.keys(there)])].filter((key) => !reserved?.has(key)).map((key) =>
      [key, pick(JSON.stringify([section, key]), `${section} · ${key}`, initial[key], here[key], there[key])],
    ));
  const hang = mergeHang(base.settings.hang, local.settings.hang, remote.settings.hang);
  data.settings = { ...mergeFields('Cài đặt', base.settings, local.settings, remote.settings, new Set(['hang'])), ...(hang && { hang }) };
  const additional = mergeFields('Dữ liệu', base, local, remote, new Set([...Object.keys(collections), 'settings']));
  const parsed = appDataSchema.safeParse({ ...data, ...additional });
  if (!parsed.success) return null;
  const merged = parsed.data;
  dropLeftoverSessions(merged, local, remote);
  const labels = new Set(merged.labels.map((label) => label.id));
  if (labels.has('canhan')) {
    const allLabels = new Set([...base.labels, ...local.labels, ...remote.labels].map((label) => label.id));
    const repairLabels = <T extends { labelId: string }>(rows: T[]): T[] => rows.map((row) =>
      allLabels.has(row.labelId) && !labels.has(row.labelId) ? { ...row, labelId: 'canhan' } : row,
    );
    merged.tasks = repairLabels(merged.tasks);
    merged.habits = repairLabels(merged.habits);
    merged.goals = repairLabels(merged.goals);
    merged.focus = repairLabels(merged.focus);
    if (merged.taskSeries) merged.taskSeries = repairLabels(merged.taskSeries);
  }
  return { data: merged, conflicts };
}
