"""Mô hình dữ liệu trao đổi với trình duyệt. Bám sát src/store/types.ts (tên trường camelCase qua alias)."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic.alias_generators import to_camel

IsoDate = str  # "YYYY-MM-DD", kiểm bằng pattern ở trường


class Camel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="ignore")


DATE = r"^\d{4}-\d{2}-\d{2}$"
MAX_MEMORIES = 30  # trần số điều Nhịp nhớ, khớp MAX_MEMORIES của app


class Label(Camel):
    id: str
    name: str


class Task(Camel):
    id: str
    title: str = Field(min_length=1)
    label_id: str
    duration: int = Field(gt=0)
    status: Literal["inbox", "scheduled", "done", "later"]
    date: str | None = Field(default=None, pattern=DATE)
    start: int | None = Field(default=None, ge=0, le=1439)
    due: str | None = Field(default=None, pattern=DATE)
    due_time: int | None = None
    urgent: bool | None = None
    created_at: str | None = None
    done_at: str | None = None
    habit_id: str | None = None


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
    done_when: str | None = None
    due: str | None = None
    done: bool | None = None
    milestones: list[Milestone] = Field(default_factory=list)


class FocusSession(Camel):
    date: str = Field(pattern=DATE)
    start: int
    minutes: int
    title: str = ""
    label_id: str


class SnapshotSettings(Camel):
    focus_goal_minutes: int = 120


DayCode = Literal["t2", "t3", "t4", "t5", "t6", "t7", "cn"]


class Rule(Camel):
    """Luật đo được của một điều nhớ. Phút tính từ 0h."""

    type: Literal["no_after", "no_before", "day_off", "busy"]
    days: list[DayCode] | None = None
    start: int | None = Field(default=None, ge=0, le=1440)
    end: int | None = Field(default=None, ge=0, le=1440)


class Memory(Camel):
    """Một điều Nhịp nhớ về người dùng. Người dùng đã duyệt khi ghi, xem và xóa được trong Cài đặt."""

    id: str
    text: str = Field(min_length=1, max_length=200)
    kind: Literal["rule", "pref"] = "pref"
    rule: Rule | None = None
    created_at: str | None = None


class Snapshot(Camel):
    """Ảnh chụp dữ liệu tối thiểu trình duyệt gửi kèm mỗi câu hỏi. Không có Nhật ký."""

    version: str
    today: str = Field(pattern=DATE)
    now_minutes: int = Field(ge=0, le=1439)
    labels: list[Label] = Field(default_factory=list)
    tasks: list[Task] = Field(default_factory=list)
    habits: list[Habit] = Field(default_factory=list)
    goals: list[Goal] = Field(default_factory=list)
    focus: list[FocusSession] = Field(default_factory=list)
    settings: SnapshotSettings = Field(default_factory=SnapshotSettings)
    memories: list[Memory] = Field(default_factory=list)

    @field_validator("memories")
    @classmethod
    def _cap_memories(cls, v: list[Memory]) -> list[Memory]:
        # bản sao lưu nhập vào có thể nhiều hơn trần: dùng 30 điều đầu, không làm hỏng cả yêu cầu
        return v[:MAX_MEMORIES]


OpType = Literal["schedule", "add_task", "move", "complete", "remember", "forget"]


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


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    history: list[ChatTurn] = Field(default_factory=list, max_length=20)
    snapshot: Snapshot


class Decision(BaseModel):
    op_id: str
    accept: bool


class ResumeRequest(BaseModel):
    thread_id: str
    decisions: list[Decision]
