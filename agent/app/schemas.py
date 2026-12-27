"""Mô hình dữ liệu trao đổi với trình duyệt. Bám sát src/store/types.ts (tên trường camelCase qua alias)."""

from __future__ import annotations

import re
from datetime import date
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import AfterValidator, BaseModel, BeforeValidator, ConfigDict, Field, field_validator, model_validator
from pydantic.alias_generators import to_camel
from pydantic.json_schema import SkipJsonSchema

DATE = r"^\d{4}-\d{2}-\d{2}$"
MAX_MEMORIES = 30  # trần số điều Nhịp nhớ, khớp MAX_MEMORIES của app


def _valid_iso_date(v: str) -> str:
    if not re.fullmatch(DATE, v):
        raise ValueError("Ngày phải có dạng YYYY-MM-DD")
    date.fromisoformat(v)
    return v


IsoDate = Annotated[str, AfterValidator(_valid_iso_date)]


def _int_in(lo: int, hi: int):  # noqa: ANN202
    """Trường số tùy chọn thêm sau (nhắc riêng, lặp cách tuần, hằng tháng): giá trị lạ thành None thay vì làm hỏng cả yêu cầu
    (app cũng đọc lỏng các trường này, xem looseNumber ở src/store/types.ts)."""

    def check(v: Any) -> int | None:
        return v if isinstance(v, int) and not isinstance(v, bool) and lo <= v <= hi else None

    return BeforeValidator(check)


RemindMinutes = Annotated[int | None, _int_in(0, 1440)]


class Camel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="ignore")


class Label(Camel):
    id: str
    name: str = Field(min_length=1, max_length=200)


class Task(Camel):
    id: str
    title: str = Field(min_length=1, max_length=300)
    label_id: str
    duration: int = Field(gt=0, le=1440)
    status: Literal["inbox", "scheduled", "done", "later"]
    date: IsoDate | None = None
    start: int | None = Field(default=None, ge=0, le=1439)
    due: IsoDate | None = None
    due_time: int | None = Field(default=None, ge=0, le=1439)
    urgent: bool | None = None
    created_at: str | None = None
    habit_id: str | None = None
    repeat_series_id: str | None = None
    repeat_on: IsoDate | None = None
    # nhắc riêng (phút trước giờ bắt đầu, 0 = đúng giờ); None = theo cài đặt chung của app
    remind_before: RemindMinutes = None


class TaskSeries(Camel):
    id: str
    title: str
    label_id: str
    first_date: IsoDate
    until: IsoDate | None = None
    cadence: Literal["daily", "weekly"]
    weekdays: list[Annotated[int, Field(ge=0, le=6)]] | None = Field(default=None, max_length=7)
    skipped: list[IsoDate] = Field(default_factory=list, max_length=512)
    start: int | None = Field(default=None, ge=0, le=1439)
    duration: int = Field(ge=1, le=1440)
    # mỗi N tuần (chỉ với cadence weekly); hằng tháng vào ngày month_day (xem app/recurrence.py)
    interval: Annotated[int | None, _int_in(1, 52)] = None
    month_day: Annotated[int | None, _int_in(1, 31)] = None
    remind_before: RemindMinutes = None


class Habit(Camel):
    id: str
    name: str
    label_id: str
    per_week: int = Field(ge=1, le=7)
    at: str | None = None
    log: dict[str, bool] = Field(default_factory=dict)


class GoalTask(Camel):
    id: str
    title: str
    done: bool = False
    task_id: str | None = None
    suggested: bool | None = None


class Milestone(Camel):
    id: str
    title: str
    due: str | None = None
    tasks: list[GoalTask] = Field(default_factory=list)


class Goal(Camel):
    id: str
    title: str
    label_id: str
    due: str | None = None
    done: bool | None = None
    milestones: list[Milestone] = Field(default_factory=list)


class FocusSession(Camel):
    date: IsoDate
    start: int = Field(ge=0, le=1439)
    minutes: int = Field(gt=0, le=1440)
    title: str = ""
    label_id: str


class SnapshotSettings(Camel):
    focus_goal_minutes: int = Field(default=120, ge=1, le=1440)


DayCode = Literal["t2", "t3", "t4", "t5", "t6", "t7", "cn"]


class Rule(Camel):
    """Luật đo được của một điều nhớ. Phút tính từ 0h."""

    type: Literal["no_after", "no_before", "day_off", "busy"]
    days: list[DayCode] | None = None
    start: int | None = Field(default=None, ge=0, le=1440)
    end: int | None = Field(default=None, ge=0, le=1440)


class Memory(Camel):
    """Một điều Nhịp nhớ về người dùng. Người dùng đã duyệt khi ghi, xem và xóa được trong Cài đặt."""

    source: str | None = None
    valid_from: IsoDate | None = None
    valid_until: IsoDate | None = None
    label_id: str | None = None
    # sở thích buổi người dùng chọn sau một thẻ xếp lịch (source schedule_feedback)
    period: Literal["sang", "chieu", "toi"] | None = None
    id: str
    text: str = Field(min_length=1, max_length=200)
    kind: Literal["rule", "pref"] = "pref"
    rule: Rule | None = None
    created_at: str | None = None


class BusyBlock(Camel):
    date: IsoDate
    start: int = Field(ge=0, le=1439)
    duration: int = Field(gt=0, le=1440)

    @model_validator(mode="after")
    def _within_day(self) -> BusyBlock:
        if self.start + self.duration > 1440:
            raise ValueError("Khung bận phải nằm trong một ngày")
        return self


class PendingBlock(BusyBlock):
    """Giờ mà một mục trên thẻ cũ chưa duyệt đang giữ (src/lib/agentPending.ts). key là mã mục "<tin nhắn>.<op>"."""

    key: str = Field(min_length=1, max_length=64)
    title: str = Field(default="", max_length=300)
    task_id: str | None = None


class MissedView(Camel):
    id: str
    date: IsoDate


class HabitView(Camel):
    id: str
    per_week: int
    done_today: bool = False
    this_week: int = 0
    rest_left: int = 0
    streak: int = 0
    rate30: int = 0


class GoalView(Camel):
    id: str
    progress_pct: int = 0
    tasks_done: int = 0
    tasks_total: int = 0
    stages_done: int = 0
    stages_total: int = 0
    empty_stages: int = 0
    current_stage: int | None = None
    next_task: str | None = None
    pace: str | None = None


class Views(Camel):
    """Các con số app đang hiển thị (src/lib/agentViews.ts). Có thì công cụ đọc dùng đúng các số này, không tự tính lại."""

    unscheduled_ids: list[str] = Field(default_factory=list, max_length=500)
    missed: list[MissedView] = Field(default_factory=list, max_length=500)
    habits: list[HabitView] = Field(default_factory=list, max_length=100)
    goals: list[GoalView] = Field(default_factory=list, max_length=100)


class Snapshot(Camel):
    """Ảnh chụp dữ liệu tối thiểu trình duyệt gửi kèm mỗi câu hỏi. Không có Nhật ký."""

    version: str
    omitted: dict[Literal["tasks", "series", "focus", "habits", "goals", "labels"], int] = Field(default_factory=dict)
    additional_busy: list[BusyBlock] = Field(default_factory=list, max_length=500)
    # giờ của các mục trên thẻ cũ chưa duyệt: Trợ lý tự chọn giờ thì né; app cũ không gửi
    pending_busy: list[PendingBlock] = Field(default_factory=list, max_length=500)
    covered_dates: list[IsoDate] = Field(default_factory=list, max_length=15)
    incomplete_calendar: bool = False
    incomplete_calendar_dates: list[IsoDate] = Field(default_factory=list, max_length=128)
    today: IsoDate
    now_minutes: int = Field(ge=0, le=1439)
    labels: list[Label] = Field(default_factory=list, max_length=100)
    tasks: list[Task] = Field(default_factory=list, max_length=500)
    habits: list[Habit] = Field(default_factory=list, max_length=100)
    goals: list[Goal] = Field(default_factory=list, max_length=100)
    focus: list[FocusSession] = Field(default_factory=list, max_length=1000)
    settings: SnapshotSettings = Field(default_factory=SnapshotSettings)
    memories: list[Memory] = Field(default_factory=list)
    task_series: list[TaskSeries] = Field(default_factory=list, max_length=128)
    supports_series: bool = False
    supports_task_removal_actions: bool = False
    # app áp được chuỗi cách tuần / hằng tháng và nhắc riêng (bản cũ bỏ qua các trường này nên Trợ lý không đề xuất chúng)
    supports_repeat_every: bool = False
    supports_remind_before: bool = False
    # app áp được update_series (sửa tên, thời lượng, nhãn, ngày kết thúc, nhắc hay dừng cả chuỗi từ một ngày)
    supports_series_update: bool = False
    # app áp được update_series với skip_dates (nghỉ mọi buổi của chuỗi trong các ngày người dùng nói: lễ, Tết, tuần nghỉ)
    supports_series_skip: bool = False
    # app tạo được nhãn mới khi áp đề xuất thêm việc / chuỗi (new_label)
    supports_new_label: bool = False
    # app lưu được phạm vi ghi nhớ (valid_from, valid_until, label_id). App cũ bỏ các trường
    # này khi lưu: luật "đến hết 13/12, chỉ nhãn Cá nhân" thành luật lâu dài mọi nhãn, nên không đề xuất chúng cho app cũ.
    supports_memory_scope: bool = False
    # app áp được đề xuất xếp hay dời kèm sửa việc (set_duration, edits) và bỏ giờ kèm sửa. App cũ bỏ qua các trường này: thẻ
    # được duyệt mà độ dài, hạn, nhãn vẫn như cũ, nên không gộp cho app cũ.
    supports_place_edits: bool = False
    # app áp được nhiều đề xuất xóa việc / bỏ buổi trong một lần duyệt (app cũ chỉ nhận một)
    supports_multi_discard: bool = False
    # app cũ không gửi: công cụ tự tính theo cùng công thức (bản dự phòng)
    views: Views | None = None

    @field_validator("memories")
    @classmethod
    def _cap_memories(cls, v: list[Memory]) -> list[Memory]:
        # bản sao lưu nhập vào có thể nhiều hơn trần: dùng 30 điều đầu, không làm hỏng cả yêu cầu
        return v[:MAX_MEMORIES]


OpType = Literal[
    "schedule",
    "add_task",
    "move",
    "complete",
    "update_task",
    "remember",
    "forget",
    "add_series",
    "move_series",
    "reschedule_series",
    "update_series",
]


class Op(Camel):
    """Một đề xuất thay đổi. Máy chủ không bao giờ ghi; trình duyệt áp sau khi người dùng duyệt."""

    id: str
    type: OpType
    args: dict[str, Any]
    preview: str
    risk: Literal["low", "medium"] = "low"


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=4000)
    # App bản v26–v28 còn gửi `pending` (bản ghi câu hỏi chờ xác nhận): trường lạ, pydantic bỏ qua.


def _mend(v: Any) -> Any:
    """Thay nửa emoji lẻ (chữ bị cắt giữa chừng ở app bản cũ) bằng ký tự thay thế: Pydantic và UTF-8 không nhận ký tự đó."""
    if isinstance(v, str):
        return v if v.isascii() else v.encode("utf-16", "surrogatepass").decode("utf-16", "replace")
    if isinstance(v, list):
        return [_mend(x) for x in v]
    if isinstance(v, dict):
        return {_mend(k): _mend(x) for k, x in v.items()}
    return v


class ChatRequest(BaseModel):
    request_id: UUID | None = None
    message: str = Field(min_length=1, max_length=4000)  # khớp MAX_MESSAGE của src/lib/agentClient.ts
    history: list[ChatTurn] = Field(default_factory=list, max_length=20)
    snapshot: Snapshot
    # App bản cũ (trước v29.3) còn gửi kèm ảnh: chỉ nhận để từ chối rõ ràng trước khi giữ chỗ lượt; không bao giờ tới mô hình.
    image: SkipJsonSchema[Any] = Field(None, exclude=True)

    @model_validator(mode="before")
    @classmethod
    def _whole_characters(cls, v: Any) -> Any:
        return _mend(v)

    @field_validator("message")
    @classmethod
    def _not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Câu hỏi không được để trống.")
        return v


class Decision(BaseModel):
    op_id: str = Field(min_length=1, max_length=32)
    accept: bool
    applied: bool | None = None


class ResumeRequest(BaseModel):
    apply_ms: int | None = Field(None, ge=0)
    proposal_ms: int | None = Field(None, ge=0)
    thread_id: str = Field(min_length=1, max_length=64)
    decisions: list[Decision] = Field(max_length=24)
