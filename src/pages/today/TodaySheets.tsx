import { useEffect, useMemo, useState } from "react";
import { Button, List, Row, Sheet, Tabs, type TabItem } from "../../ui";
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

/** Lịch trình hôm nay: lọc Tất cả / Đã lỡ / Chưa xong / Đã xong, tích xong, chạm tên để sửa, Thêm việc, Xếp lại hôm nay. */
export function DayListSheet({
  open,
  onClose,
  tasks,
  now,
  focusId,
  filter = "all",
  onReplan,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  tasks: Task[];
  now: number;
  /** chỉ để cuộn tới việc đang chọn */
  focusId?: string | null;
  /** bộ lọc lúc mở bảng */
  filter?: DayFilter;
  onReplan: () => void;
  onDone: (t: Task) => void;
}) {
  const mobile = useMedia(MOBILE_Q);
  const [editId, setEditId] = useState<string | null>(null);
  const [tab, setTab] = useState<DayFilter>(filter);
  useEffect(() => {
    if (!open) setEditId(null);
    else setTab(filter);
  }, [open, filter]);
  const lateTasks = tasks.filter(
    (t) =>
      t.status === "scheduled" &&
      t.start !== undefined &&
      isPastAt(t.start, t.duration, now),
  );
  const late = lateTasks.length;
  // hết việc lỡ (đã xếp lại hoặc làm xong) thì bộ lọc Đã lỡ biến mất và quay về Tất cả
  const active: DayFilter = tab === "late" && !late ? "all" : tab;
  const shown =
    active === "late"
      ? lateTasks
      : active === "open"
        ? tasks.filter((t) => t.status !== "done")
        : active === "done"
          ? tasks.filter((t) => t.status === "done")
          : tasks;
  const tabs: TabItem<DayFilter>[] = [
    { key: "all", label: "Tất cả" },
    ...(late ? [{ key: "late" as const, label: "Đã lỡ", count: late }] : []),
    { key: "open", label: "Chưa xong" },
    { key: "done", label: "Đã xong" },
  ];
  const close = () => {
    setEditId(null);
    onClose();
  };
  if (editId)
    return <TaskForm taskId={editId} onClose={() => setEditId(null)} />;
  return (
    <Sheet
      open={open}
      onClose={close}
      title="Lịch trình hôm nay"
      footer={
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
          {tasks.length > 0 && (
            <Button
              variant="text"
              onClick={() => {
                close();
                onReplan();
              }}
            >
              Xếp lại hôm nay
            </Button>
          )}
        </div>
      }
    >
      {tasks.length === 0 ? (
        <p className="hn-sh-p">
          Chưa có việc nào hôm nay. Thêm một việc, hoặc xếp từ Hộp việc nhé.
        </p>
      ) : (
        <>
          <Tabs
            items={tabs}
            value={active}
            onChange={setTab}
            aria-label="Lọc việc hôm nay"
          />
          {active === "late" && !mobile && (
            <p className="hn-sh-p hn-sh-s">
              Chọn một việc để sửa giờ, hoặc Xếp lại hôm nay để dời vào giờ còn
              trống.
            </p>
          )}
          {shown.length === 0 && (
            <p className="hn-sh-p">Không có việc nào trong mục này.</p>
          )}
          <List>
            {shown.map((t) => {
              const done = t.status === "done";
              return (
                <Row
                  key={t.id}
                  className={"hn-row" + (t.id === focusId ? " is-chosen" : "")}
                >
                  <button
                    type="button"
                    className={"hn-tick" + (done ? " on" : "")}
                    aria-pressed={done}
                    aria-label={`${done ? "Mở lại" : "Đánh dấu xong"}: ${t.title}`}
                    onClick={() => onDone(t)}
                  >
                    <Icon name="check" />
                  </button>
                  <button
                    type="button"
                    className="hn-row-b"
                    aria-label={`Sửa việc: ${t.title}`}
                    onClick={() => setEditId(t.id)}
                  >
                    <span className={"hn-row-t" + (done ? " done" : "")}>
                      {t.title}
                    </span>
                    <span className="hn-row-s">
                      {t.start !== undefined
                        ? fmtClock(t.start)
                        : "Hôm nay, chưa có giờ"}{" "}
                      · {t.duration} phút
                    </span>
                  </button>
                </Row>
              );
            })}
          </List>
        </>
      )}
      {late > 0 && active !== "late" && !mobile && (
        <p className="hn-sh-p hn-sh-s">
          {late} việc đã qua giờ mà chưa xong. Xếp lại hôm nay để dời vào giờ
          còn trống, bạn duyệt trước khi lưu.
        </p>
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
