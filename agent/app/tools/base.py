"""Nền chung của công cụ: ngữ cảnh một lượt (Ctx), mã lỗi, kiểu tham số và các giới hạn."""

from __future__ import annotations

import re
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date
from functools import cached_property
from typing import Annotated, Any, Literal

from pydantic import BeforeValidator, Field

from ..recurrence import SERIES_DEFAULT_PERIODS, series_occurs
from ..scheduling import (
    GRID_END,
    GRID_START,
)
from ..schemas import Op, Snapshot, Task, TaskSeries
from ..timeparse import (
    WhenError,
    fold,
    parse_clock,
)

MAX_LIST = 40
# get_tasks không khớp tên nào: trả tối đa chừng này việc chưa xong trong phạm vi để mô hình chọn hoặc hỏi lại
MAX_FALLBACK = 20
# Một thời khóa biểu cả tuần cần ~20 tiết; khớp trần 24 quyết định của /agent/resume.
MAX_OPS = 24
# Chuỗi lặp người dùng không nói ngày kết thúc: lặp 12 chu kỳ (12 tuần; 12 × N tuần với chuỗi N tuần một lần; 12 tháng với
# chuỗi hằng tháng) rồi để họ đổi
SERIES_DEFAULT_WEEKS = SERIES_DEFAULT_PERIODS
# Thời lượng: việc người dùng chỉ định dài tới hết lưới Lịch (0:00–24:00, khớp MAX_DURATION ở src/lib/agentOps.ts);
# trên LONG_DURATION thì đề xuất mang cờ long_duration để giao diện nhắc.
MAX_DURATION = GRID_END - GRID_START


Duration = Annotated[int, Field(ge=5, le=MAX_DURATION)]
DURATION_DESC = "số phút"


def _clock_value(v: Any) -> Any:
    """Giờ dạng 'HH:MM' (mô hình đổi từ cách nói thường) hoặc số phút -> phút. Mã tính, mô hình không tự nhân 60."""
    if v is None or (isinstance(v, int) and not isinstance(v, bool)):
        return v
    if isinstance(v, str):
        try:
            return parse_clock(v)
        except WhenError as e:
            raise ValueError(str(e)) from e
    raise ValueError("Giờ phải là chuỗi 'HH:MM'.")


CLOCK_DESC = "giờ 'HH:MM' 24 giờ"
Clock = Annotated[int, BeforeValidator(_clock_value, json_schema_input_type=str)]
USER_SPECIFIED_DESC = (
    "true khi CHÍNH người dùng nói rõ giờ: trùng giờ, quá tải thành cờ cảnh báo thay vì chặn. Tự chọn giờ thì false, chọn giờ trống."
)


REMIND_DESC = "Chỉ khi yêu cầu nhắc: 0..1440 phút, 0 = đúng giờ."
REMIND_EDIT_DESC = "phút nhắc trước, -1 = theo cài đặt chung"


RemindArg = Annotated[int, Field(ge=0, le=1440)] | None
RemindEditArg = Annotated[int, Field(ge=-1, le=1440)] | None


NEW_LABEL_DESC = "tên nhãn mới (≤30 ký tự) cho cả nhóm khi không nhãn có sẵn nào hợp; thay label_id"
MAX_LABEL_NAME = 30


# mô tả tham số dùng chung (mô hình đọc các mô tả này để biết cách gọi công cụ)
TASK_ID_DESC = "id từ get_tasks; buổi lặp dạng <series_id>:YYYY-MM-DD"
PERIOD_FIELD_DESC = "buổi người dùng nói khi không nói giờ cụ thể (khung giờ ở mục Buổi của lời nhắc)"
START_DESC = "giờ bắt đầu 'HH:MM' 24 giờ, bước 5 phút"


# Mã lỗi công cụ gắn ngay tại chỗ phát sinh; đồ thị đọc error_code/retryable thay vì đoán từ câu chữ.
ErrorCode = Literal["INVALID_ARGUMENT", "NOT_FOUND", "TIME_CONFLICT", "NEED_CONFIRMATION", "DUPLICATE", "TOOL_REJECTED"]
# gọi lại trong cùng lượt không giúp được: phải hỏi người dùng hoặc hoãn mục đó
FINAL_ERRORS = frozenset({"NEED_CONFIRMATION", "DUPLICATE"})


def tool_error(code: ErrorCode, message: str, retry: bool | None = None, **details: Any) -> dict[str, Any]:
    """Lỗi công cụ có mã. retry mặc định theo mã: NEED_CONFIRMATION và DUPLICATE không gọi lại được."""
    return {"error": message, "error_code": code, "retryable": code not in FINAL_ERRORS if retry is None else retry, **details}


class Reason(str):
    """Câu lý do từ chối kèm mã lỗi, gắn ngay tại chỗ phát sinh. Bước kiểm cuối dùng như chuỗi thường; công cụ đổi thành lỗi
    bằng rejected(), không phải dò lại câu chữ để đoán mã."""

    code: ErrorCode
    retry: bool | None

    def __new__(cls, text: str, code: ErrorCode, retry: bool | None = None) -> Reason:
        self = super().__new__(cls, text)
        self.code, self.retry = code, retry
        return self


def rejected(reason: str, default: ErrorCode = "INVALID_ARGUMENT") -> dict[str, Any]:
    """Lỗi công cụ từ một lý do; lý do là chuỗi thường thì dùng mã default."""
    if isinstance(reason, Reason):
        return tool_error(reason.code, str(reason), reason.retry)
    return tool_error(default, reason)


def unchanged(message: str, **details: Any) -> dict[str, Any]:
    """Yêu cầu trùng hiện trạng: không tạo đề xuất (duyệt xong không có gì đổi mà người dùng vẫn mất một lượt)."""
    return tool_error("DUPLICATE", f"{message} Không tạo đề xuất: nói rõ với người dùng là giữ nguyên.", unchanged=True, **details)


@dataclass
class Ctx:
    snap: Snapshot
    ops: list[Op] = field(default_factory=list)
    # mô hình rút lại các đề xuất chưa duyệt của lượt trước (withdraw_pending): app đóng các thẻ cũ còn chờ
    withdraw_pending: bool = False
    last_draft_number: int = 0
    reviewed_slots: set[tuple[str, int, int]] | None = None
    # mục trên thẻ cũ chưa duyệt (mã "<lượt>.<op_id>" -> nội dung), đọc từ ghi chú "[Kết quả: … chưa duyệt …]" của lịch sử
    pending_cards: dict[str, str] = field(default_factory=dict)
    # mã các mục thẻ cũ mô hình đã rút lại (withdraw_pending.pending_ids): app chỉ đóng đúng các mục này
    withdrawn_ids: list[str] = field(default_factory=list)
    # bản nháp của cùng việc mà lời gọi đang chạy sẽ thay: công cụ gộp phần còn đúng của nó vào đề xuất mới (run_tool đặt)
    earlier: Op | None = None

    @cached_property
    def task_index(self) -> dict[str, Task]:
        return {t.id: t for t in self.snap.tasks}

    @cached_property
    def series_index(self) -> dict[str, TaskSeries]:
        return {s.id: s for s in self.snap.task_series}

    @cached_property
    def events_by_day(self) -> dict[str, list[Task]]:
        days = defaultdict(list)
        for task in self.snap.tasks:
            if task.date:
                days[task.date].append(task)
        return days

    @cached_property
    def covered_by_day(self) -> dict[str, set[str]]:
        days = defaultdict(set)
        for task in self.snap.tasks:
            if task.repeat_on and task.repeat_series_id:
                days[task.repeat_on].add(task.repeat_series_id)
        return days

    @property
    def today(self) -> date:
        return date.fromisoformat(self.snap.today)

    def task(self, task_id: str) -> Task | None:
        if len(self.task_index) != len(self.snap.tasks):
            # nơi gọi có thể thêm việc trong lúc dựng lịch: dựng lại chỉ mục
            for key in ("task_index", "events_by_day", "covered_by_day"):
                self.__dict__.pop(key, None)
        saved = self.task_index.get(task_id) if isinstance(task_id, str) else None
        if saved or not isinstance(task_id, str):
            return saved
        _, _, day = task_id.rpartition(":")
        return next((t for t in self.virtual_on(day) if t.id == task_id), None)

    def virtual_on(self, day: str) -> list[Task]:
        try:
            d = date.fromisoformat(day)
        except ValueError:
            return []
        covered = self.covered_by_day.get(day, set())
        out = []
        for s in self.snap.task_series:
            if s.id in covered or not series_occurs(s, d):
                continue
            if (cut := self.rescheduled_from(s.id)) and day >= cut:
                continue  # chuỗi đang có đề xuất đổi lịch từ ngày này: các buổi theo lịch cũ nhường chỗ cho lịch mới
            if self.skip_pending(s.id, day):
                continue  # chuỗi đang có đề xuất nghỉ ngày này
            out.append(
                Task(
                    id=f"{s.id}:{day}",
                    title=s.title,
                    label_id=s.label_id,
                    duration=s.duration,
                    status="scheduled",
                    date=day,
                    start=s.start,
                    repeat_series_id=s.id,
                    repeat_on=day,
                    remind_before=s.remind_before,
                )
            )
        return out

    def rescheduled_from(self, series_id: str | None) -> str | None:
        """Ngày bắt đầu lịch mới nếu chuỗi này đã có đề xuất reschedule_series (hay update_series: từ from_date) trong lượt."""
        return next(
            (
                op.args["first_date"] if op.type == "reschedule_series" else op.args["from_date"]
                for op in self.ops
                if op.type in ("reschedule_series", "update_series")
                and op.args.get("series_id") == series_id
                and not op.args.get("skip_dates")
            ),
            None,
        )

    def skip_pending(self, series_id: str | None, day: str | None) -> bool:
        """Chuỗi đã có đề xuất nghỉ (update_series với skip_dates) phủ ngày này trong lượt."""
        return bool(series_id and day) and any(
            op.type == "update_series"
            and op.args.get("series_id") == series_id
            and in_ranges(_stored_ranges(op.args.get("skip_dates")), day)
            for op in self.ops
        )

    def series(self, series_id: Any) -> TaskSeries | None:
        return self.series_index.get(series_id) if isinstance(series_id, str) else None

    def label_name(self, label_id: str) -> str:
        return next((lb.name for lb in self.snap.labels if lb.id == label_id), label_id)


def short_date(iso: str) -> str:
    d = date.fromisoformat(iso)
    return f"{d.day}/{d.month}"


def is_int(v: Any) -> bool:
    """Số nguyên thật: True/False không tính."""
    return isinstance(v, int) and not isinstance(v, bool)


def valid_date(v: Any) -> bool:
    """Chuỗi YYYY-MM-DD là một ngày có thật."""
    if not isinstance(v, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
        return False
    try:
        date.fromisoformat(v)
    except ValueError:
        return False
    return True


def _stored_ranges(items: Any) -> list[tuple[str, str]]:
    """Khoảng nghỉ đã chuẩn hóa trong đề xuất ("YYYY-MM-DD" hoặc "YYYY-MM-DD/YYYY-MM-DD")."""
    out = []
    for item in items if isinstance(items, list) else []:
        a, _, b = str(item).partition("/")
        out.append((a, b or a))
    return out


def in_ranges(ranges: list[tuple[str, str]], day: str | None) -> bool:
    return day is not None and any(a <= day <= b for a, b in ranges)


def norm(s: str) -> str:
    """Bỏ dấu, chữ thường, mọi dấu câu thành khoảng trắng: để so trùng hệt tên và tìm theo tên."""
    return " ".join(re.sub(r"[^a-z0-9]+", " ", fold(s)).split())
