"""Giải cách nói ngày giờ tiếng Việt thành ngày và phút cụ thể.

Mô hình không tự tính ngày ("thứ 6 tuần sau" là ngày nào) vì dễ sai; nó gọi công cụ `resolve_when`, và công cụ dùng mã này.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date, timedelta

WEEKDAY_WORDS = {
    "hai": 0, "2": 0, "ba": 1, "3": 1, "tu": 2, "4": 2, "nam": 3, "5": 3, "sau": 4, "6": 4, "bay": 5, "7": 5,
}  # fmt: skip
WEEKDAY_SHORT = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"]
WEEKDAY_LONG = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"]

# buổi trong ngày: khoảng phút [từ, đến)
PERIOD_WORDS = {"sang": "sáng", "trua": "trưa", "chieu": "chiều", "toi": "tối", "dem": "đêm"}
PERIODS = {
    "sang": (480, 720),  # buổi sáng tính từ 8:00, 6:00 quá sớm với đa số
    "trua": (690, 810),
    "chieu": (780, 1080),
    "toi": (1080, 1320),
    "dem": (1200, 1320),
}


def fold(s: str) -> str:
    """Bỏ dấu, chữ thường: "Thứ Sáu" -> "thu sau"."""
    s = s.lower().replace("đ", "d")
    s = unicodedata.normalize("NFD", s)
    return "".join(c for c in s if unicodedata.category(c) != "Mn")


@dataclass
class When:
    date: str | None = None
    start: int | None = None
    window: tuple[int, int] | None = None
    notes: list[str] = field(default_factory=list)
    # các cách hiểu khác nhau dẫn tới ngày giờ khác nhau: Agent phải hỏi lại trước khi đề xuất
    ambiguous: list[str] = field(default_factory=list)

    def as_dict(self) -> dict:
        d: dict = {"date": self.date, "start": self.start, "window": list(self.window) if self.window else None}
        if self.date:
            dd = date.fromisoformat(self.date)
            d["weekday"] = WEEKDAY_LONG[dd.weekday()]
        if self.ambiguous:
            d["ambiguous"] = self.ambiguous
            d["note"] = "Cụm này có nhiều cách hiểu. HỎI LẠI người dùng (đưa các lựa chọn) trước khi đề xuất."
        elif not self.date and self.start is None and not self.window:
            d["note"] = "Không hiểu được ngày giờ trong câu này; hãy hỏi lại người dùng."
        return d


def _monday(d: date) -> date:
    return d - timedelta(days=d.weekday())


def resolve_when(text: str, today: date) -> When:
    t = " " + re.sub(r"\s+", " ", fold(text)).strip() + " "
    # chữ thường còn dấu, để phân biệt "mốt" (ngày kia) với "một" (số 1), "thứ" với "thử"
    raw = " " + re.sub(r"\s+", " ", unicodedata.normalize("NFC", text.lower())).strip() + " "
    w = When()

    # ---- ngày ----
    if re.search(r" (hom nay|nay) ", t) or re.search(r" (sang|trua|chieu|toi|dem) nay ", t):
        w.date = today.isoformat()
    if re.search(r" (ngay mai|mai) ", t):
        w.date = (today + timedelta(days=1)).isoformat()
    # gõ không dấu "mot" vẫn được hiểu là mốt, trừ khi câu có chữ "một"
    if re.search(r" ngay kia ", t) or re.search(r" (ngày mốt|mốt) ", raw) or (re.search(r" (ngay mot|mot) ", t) and "một" not in raw):
        w.date = (today + timedelta(days=2)).isoformat()
    if re.search(r" hom qua ", t):
        w.date = (today - timedelta(days=1)).isoformat()

    m = re.search(r" (?:thứ|t) ?(hai|ba|tư|năm|sáu|bảy|[2-7]) ", raw)
    if not m and "thử" not in raw:  # gõ không dấu: "thu 6"
        m = re.search(r" (?:thu|t) ?(hai|ba|tu|nam|sau|bay|[2-7]) ", t)
    wd: int | None = WEEKDAY_WORDS[fold(m.group(1))] if m else None
    if re.search(r" (chu nhat|cn) ", t):
        wd = 6
    if wd is not None:
        next_week = re.search(r" tuan (sau|toi) ", t) is not None
        if next_week:
            target = _monday(today) + timedelta(days=7 + wd)
        else:
            target = today + timedelta(days=(wd - today.weekday()) % 7)
        w.date = target.isoformat()

    m = re.search(r" (\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))? ", t)
    if m:
        d, mo = int(m.group(1)), int(m.group(2))
        y = int(m.group(3)) if m.group(3) else today.year
        try:
            cand = date(y, mo, d)
            if not m.group(3) and cand < today:
                cand = date(y + 1, mo, d)
            w.date = cand.isoformat()
        except ValueError:
            w.notes.append("ngày không hợp lệ")

    # ---- giờ ----
    # Buổi khớp trên chữ CÒN DẤU: bỏ dấu thì "tới" (kế tiếp) trùng "tối" (buổi tối), "sáng" thì không sao.
    # Người dùng gõ không dấu thì mới dùng bản bỏ dấu, và bỏ cụm "tuan toi" (tuần tới) trước khi tìm "toi".
    period = None
    toks = raw.split()
    for i, tok in enumerate(toks):
        for p, word in PERIOD_WORDS.items():
            # chữ có dấu khớp đúng ("tối"); chữ gõ không dấu ("toi") cũng nhận, trừ "tuan toi"/"tuần toi" (tuần tới)
            if tok == word or (tok == p and not (p == "toi" and i > 0 and fold(toks[i - 1]) == "tuan")):
                period = period or p
    m = re.search(r" (\d{1,2})\s*(?:h|g|gio|:)\s*(\d{1,2}|ruoi)?(?![\d/])", t)
    if m:
        h = int(m.group(1))
        mins = 30 if m.group(2) == "ruoi" else int(m.group(2) or 0)
        if period in ("chieu", "toi", "dem") and h < 12:
            h += 12
        if period == "trua" and h < 6:
            h += 12
        if 0 <= h <= 23 and 0 <= mins <= 59:
            w.start = h * 60 + mins
    elif period:
        w.window = PERIODS[period]

    # ---- các trường hợp đã biết là có hai cách hiểu ----
    toks = raw.split()
    if "mot" in toks:  # gõ không dấu: "một" (số 1) hay "mốt" (ngày kia)?
        w.ambiguous.append(f"'mot' là 'một' (số 1) hay 'mốt' (ngày kia, {(today + timedelta(days=2)).isoformat()})?")
    for i, tok in enumerate(toks):
        nxt = toks[i + 1] if i + 1 < len(toks) else ""
        prev = toks[i - 1] if i > 0 else ""
        if tok == "toi" and fold(prev) not in ("tuan", "buoi") and nxt not in ("nay", "mai"):
            w.ambiguous.append("'toi' là 'tối' (buổi tối) hay 'tới' (sắp tới)?")
    if today.weekday() == 6 and re.search(r" tuan (sau|toi) ", t) and (wd is not None or " dau tuan " in t):
        # Chủ nhật: "tuần sau" có thể là tuần bắt đầu từ mai hoặc tuần kế tiếp nữa
        a1 = (today + timedelta(days=1)).isoformat()
        a2 = (today + timedelta(days=8)).isoformat()
        w.ambiguous.append(f"Hôm nay là Chủ nhật: 'tuần sau' là tuần bắt đầu {a1} hay tuần bắt đầu {a2}?")
    return w
