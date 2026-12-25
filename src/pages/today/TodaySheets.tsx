import { useEffect, useMemo, useState } from "react";
import { Button, List, Row, Sheet } from "../../ui";
import { Icon } from "../../components/Icon";
import { TaskForm } from "../../components/task-form/TaskForm";
import { fmtClock, fmtDurationShort } from "../../lib/time";
import { isPastAt } from "../../lib/nextUp";
import {
  fmtHm,
  loadOf,
  suggestMove,
  DAY_END,
  LOAD_LIMIT,
  isLive,
  type DayTask,
} from "../../lib/todayState";
import { addDays } from "../../lib/time";
import { useMedia, MOBILE_Q } from "../../lib/useMedia";
import { useStore } from "../../store/store";
import type { Task } from "../../store/types";

export { ScenePanel } from "../../components/ScenePanel";

/** Bộ lọc của danh sách cả ngày; "late" là các việc đã qua giờ mà chưa xong (mockup: "N việc đã lỡ ›" mở thẳng bộ lọc Đã lỡ). */
export type DayFilter = "all" | "late" | "open" | "done";
/** Nhóm việc của một thẻ trên hồ: các việc đã xong, hoặc các việc nằm ở cụm xa. */
export type NhomViec = { k: "xong" } | { k: "nua"; ids: string[] };

/** Lịch trình hôm nay: một danh sách chia nhóm Đã lỡ (kèm Xếp lại) · Còn lại · Đã xong (gập). Tích xong, chạm tên để sửa. */
export function DayListSheet({
  open,
  onClose,
  tasks,
  now,
  focusId,
  filter = "all",
  nhom = null,
  onCaNgay,
  onReplan,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  tasks: Task[];
  now: number;
  /** chỉ để cuộn tới việc đang chọn */
  focusId?: string | null;
  /** "done": mở sẵn nhóm Đã xong; các giá trị khác chỉ để tương thích */
  filter?: DayFilter;
  /** có thì bảng chỉ hiện nhóm này, kèm nút xem cả ngày */
  nhom?: NhomViec | null;
  onCaNgay?: () => void;
  onReplan: () => void;
  onDone: (t: Task) => void;
}) {
  const [editId, setEditId] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(filter === "done");
  const labels = useStore((s) => s.data.labels);
  useEffect(() => {
    if (!open) setEditId(null);
    else setShowDone(filter === "done");
  }, [open, filter]);
  const isLate = (t: Task) =>
    t.status === "scheduled" && t.start !== undefined && isPastAt(t.start, t.duration, now);
  const lateTasks = tasks.filter(isLate);
  const rest = tasks.filter((t) => t.status !== "done" && !isLate(t));
  const doneTasks = tasks.filter((t) => t.status === "done");
  const rieng = !nhom ? null : nhom.k === "xong" ? doneTasks : tasks.filter((t) => t.status !== "done" && nhom.ids.includes(t.id));
  const close = () => {
    setEditId(null);
    onClose();
  };
  if (editId)
    return <TaskForm taskId={editId} onClose={() => setEditId(null)} />;
  const rows = (list: Task[], late = false) => (
    <List>
      {list.map((t) => {
        const done = t.status === "done";
        return (
          <Row key={t.id} className={"hn-row" + (t.id === focusId ? " is-chosen" : "")} style={{ ["--c" as string]: labels.find((l) => l.id === t.labelId)?.color ?? "var(--acc)" }}>
            <button
              type="button"
              className={"hn-tick" + (done ? " on" : "")}
              aria-pressed={done}
              aria-label={`${done ? "Mở lại" : "Đánh dấu xong"}: ${t.title}`}
              onClick={() => onDone(t)}
            >
              <Icon name="check" />
            </button>
            <button type="button" className="hn-row-b hn-row-b--one" aria-label={`Sửa việc: ${t.title}`} onClick={() => setEditId(t.id)}>
              <span className={"hn-row-t" + (done ? " done" : "")}>{t.title}</span>
              <span className={"hn-row-s" + (late ? " late" : "")}>
                {t.start !== undefined ? fmtClock(t.start) : "Chưa giờ"} · {fmtDurationShort(t.duration)}
              </span>
            </button>
          </Row>
        );
      })}
    </List>
  );
  return (
    <Sheet
      open={open}
      onClose={close}
      title={!nhom ? "Lịch trình hôm nay" : nhom.k === "xong" ? `${doneTasks.length} việc đã xong` : `Còn ${rieng!.length} việc nữa`}
      className="hn-day"
      footer={
        rieng ? (
          <div className="hn-sh-act">
            <Button variant="text" onClick={onCaNgay}>
              Xem cả ngày
            </Button>
          </div>
        ) : (
        <div className="hn-sh-act">
          <Button
            icon="plus"
            onClick={() => {
              close();
              window.dispatchEvent(new Event("nhip:add"));
            }}
          >
            Thêm việc
          </Button>
        </div>
        )
      }
    >
      {rieng ? (
        rieng.length ? (
          <section className="hn-grp">{nhom!.k === "xong" ? rows(rieng) : <>{rows(rieng.filter((t) => !isLate(t)))}{rows(rieng.filter(isLate), true)}</>}</section>
        ) : (
          <p className="hn-sh-p">{nhom!.k === "xong" ? "Chưa có việc nào xong." : "Xong hết nhóm này rồi."}</p>
        )
      ) : tasks.length === 0 ? (
        <p className="hn-sh-p">Chưa có việc nào hôm nay. Thêm một việc, hoặc xếp từ Hộp việc nhé.</p>
      ) : (
        <>
          {lateTasks.length > 0 && (
            <section className="hn-grp" aria-label="Đã lỡ">
              <div className="hn-grp-h">
                <h3>Đã lỡ<small>{lateTasks.length}</small></h3>
                <button
                  type="button"
                  className="hn-grp-a"
                  onClick={() => {
                    close();
                    onReplan();
                  }}
                >
                  Xếp lại vào giờ trống ›
                </button>
              </div>
              {rows(lateTasks, true)}
            </section>
          )}
          {rest.length > 0 && (
            <section className="hn-grp" aria-label="Còn lại">
              {lateTasks.length > 0 && (
                <div className="hn-grp-h">
                  <h3>Còn lại<small>{rest.length}</small></h3>
                </div>
              )}
              {rows(rest)}
            </section>
          )}
          {doneTasks.length > 0 && (
            <section className="hn-grp" aria-label="Đã xong">
              <button type="button" className="hn-grp-h hn-grp-t" aria-expanded={showDone} onClick={() => setShowDone((v) => !v)}>
                <h3>Đã xong <small>{doneTasks.length}</small></h3>
                <span className="hn-grp-chev" aria-hidden="true">
                  <Icon name="chevR" />
                </span>
              </button>
              {showDone && rows(doneTasks)}
            </section>
          )}
        </>
      )}
    </Sheet>
  );
}

/** "Nhẹ bớt hôm nay": gợi ý dời các việc cuối ngày sang mai, bạn tick bỏ chọn tùy ý. Một bước Hoàn tác. */
export function LightenSheet({
  open,
  onClose,
  day,
  today,
  now,
}: {
  open: boolean;
  onClose: () => void;
  day: DayTask[];
  today: string;
  now: number;
}) {
  const patchTasks = useStore((s) => s.patchTasks);
  const { open: openTasks, min } = useMemo(() => loadOf(day, now), [day, now]);
  const suggested = useMemo(
    () => suggestMove(day, now).map((t) => t.id),
    [day, now],
  );
  const [picked, setPicked] = useState<string[]>(suggested);
  useEffect(() => {
    if (open) setPicked(suggested);
  }, [open, suggested]);
  const list = openTasks.filter((t) => !isLive(t, now));
  const chosenMin = list
    .filter((t) => picked.includes(t.id))
    .reduce((s, t) => s + t.duration, 0);
  const rest = min - chosenMin;
  const go = () => {
    const ids = picked.filter((id) => list.some((t) => t.id === id));
    if (!ids.length) return;
    patchTasks(
      ids,
      { date: addDays(today, 1) },
      `Đã dời ${ids.length} việc sang mai`,
    );
    onClose();
  };
  const mobile = useMedia(MOBILE_Q);
  const toggle = (id: string, on: boolean) =>
    setPicked((p) => (on ? [...p, id] : p.filter((x) => x !== id)));
  const verdict = `Sau khi dời: còn ${fmtDurationShort(rest)}${rest > LOAD_LIMIT ? ", vẫn hơi dày" : ", vừa sức"}`;
  const label = picked.length ? `Dời ${picked.length} việc sang mai` : "Chọn việc để dời";
  if (mobile) {
    // điện thoại (mockup mobile-goi ?s=nhe): tóm tắt 1 dòng, mỗi việc một hàng, dòng kết quả ngay trên nút chính
    const over = min - LOAD_LIMIT;
    return (
      <Sheet
        open={open}
        onClose={onClose}
        title="Nhẹ bớt hôm nay"
        className="hn-lighten"
        footer={
          <div className="hn-sh-act hn-sh-act--col">
            <p className="hn-lt-live" aria-live="polite">
              {verdict}
            </p>
            <Button disabled={!picked.length} onClick={go}>
              {label}
            </Button>
            <Button variant="text" onClick={onClose}>
              Để mình tự xếp
            </Button>
          </div>
        }
      >
        <p className="hn-lt-sub">
          {fmtDurationShort(min)} việc · sức chứa {fmtDurationShort(LOAD_LIMIT)}
          {over > 0 ? ` · dư ${fmtDurationShort(over)}` : ""}
        </p>
        <ul className="hn-pick hn-lt">
          {list.map((t) => (
            <li key={t.id}>
              <label className="hn-pickrow">
                <input
                  type="checkbox"
                  checked={picked.includes(t.id)}
                  aria-label={t.title}
                  onChange={(e) => toggle(t.id, e.target.checked)}
                />
                <span className="hn-lt-n">{t.title}</span>
                <span className="hn-lt-v">
                  {fmtClock(t.start as number)} · {fmtDurationShort(t.duration)}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </Sheet>
    );
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Nhẹ bớt hôm nay"
      footer={
        <div className="hn-sh-act">
          <Button disabled={!picked.length} onClick={go}>
            {picked.length
              ? `Dời ${picked.length} việc sang mai`
              : "Chọn việc để dời"}
          </Button>
          <Button variant="text" onClick={onClose}>
            Để mình tự xếp
          </Button>
        </div>
      }
    >
      <p className="hn-sh-p">
        Còn {fmtHm(min)} việc trước {fmtClock(DAY_END)}. Nhịp gợi ý dời các việc
        cuối ngày sang mai để còn chỗ nghỉ.
      </p>
      <ul className="hn-pick">
        {list.map((t) => (
          <li key={t.id}>
            <label className="hn-pickrow">
              <input
                type="checkbox"
                checked={picked.includes(t.id)}
                onChange={(e) =>
                  setPicked((p) =>
                    e.target.checked
                      ? [...p, t.id]
                      : p.filter((x) => x !== t.id),
                  )
                }
              />
              <span>
                <b>{t.title}</b>
                <small>
                  {fmtClock(t.start as number)} · {t.duration} phút
                </small>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p className="hn-sh-p hn-sh-s" aria-live="polite">
        Sau khi dời: còn {fmtHm(rest)}
        {rest > LOAD_LIMIT ? ", vẫn hơi dày." : ", vừa sức hơn."}
      </p>
    </Sheet>
  );
}
