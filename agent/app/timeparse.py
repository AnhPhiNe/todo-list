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
    "dem": (1260, 1440),  # đêm 21:00–24:00: người dùng nói "đêm" là chủ động chọn giờ muộn, tới cuối lưới Lịch
}
_QTY_WORDS = {
    "vai", "may", "nhung", "cac", "it", "nhieu",
    "mot", "hai", "ba", "bon", "tu", "nam", "sau", "bay", "tam", "chin", "muoi",
}  # fmt: skip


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
    # chữ gõ không dấu trùng nhiều nghĩa (toi/sang/dem/mot) mà ngữ cảnh trong cụm không phân định:
    # code không tự đoán; Agent gọi lại với cụm có dấu theo nghĩa nó hiểu, hoặc hỏi người dùng nếu chính nó không chắc
    rewrite: list[str] = field(default_factory=list)

    def as_dict(self) -> dict:
        d: dict = {"date": self.date, "start": self.start, "window": list(self.window) if self.window else None}
        if self.date:
            dd = date.fromisoformat(self.date)
            d["weekday"] = WEEKDAY_LONG[dd.weekday()]
        if self.rewrite:
            d["rewrite"] = self.rewrite
            d["note"] = (
                "Cụm có chữ gõ không dấu mang nhiều nghĩa ("
                + ", ".join(f"'{x}'" for x in self.rewrite)
                + "), chưa dùng để tính. Gọi lại resolve_when với cụm CÓ DẤU đúng ý người dùng "
                "(ví dụ 'sáng thứ 3' hoặc chỉ 'thứ 3' nếu là 'dời sang thứ 3'); nếu chính bạn không chắc thì hỏi lại."
            )
            return d
        if self.ambiguous:
            d["ambiguous"] = self.ambiguous
            d["note"] = "Cụm này có nhiều cách hiểu. HỎI LẠI người dùng (đưa các lựa chọn) trước khi đề xuất."
        elif not self.date and self.start is None and not self.window:
            d["note"] = "Không hiểu được ngày giờ trong câu này; hãy hỏi lại người dùng."
        return d


def _monday(d: date) -> date:
    return d - timedelta(days=d.weekday())


def resolve_when(text: str, today: date) -> When:
    # bỏ dấu câu ngoài (giữ :, /, - cho giờ và ngày) để "tối mai," hoặc "3h chiều." không làm trượt khớp từ
    cleaned = re.sub(r"[.,;!?()\[\]{}\"'“”‘’…–—]+", " ", unicodedata.normalize("NFC", text.lower()))
    # chữ thường còn dấu, để phân biệt "mốt" (ngày kia) với "một" (số 1), "thứ" với "thử", "này" với "nay"
    raw = " " + re.sub(r"\s+", " ", cleaned).strip() + " "
    t = " " + re.sub(r"\s+", " ", fold(cleaned)).strip() + " "
    w = When()

    # ---- chữ gõ không dấu trùng nhiều nghĩa: chỉ dùng khi chính cụm đã phân định, không thì để Agent viết lại có dấu ----
    toks0 = raw.split()
    unclear: set[str] = set()
    for i, tok in enumerate(toks0):
        nxt = toks0[i + 1] if i + 1 < len(toks0) else ""
        prev = fold(toks0[i - 1]) if i > 0 else ""
        prev2 = fold(toks0[i - 2]) if i > 1 else ""
        if tok == "toi":  # tối / tới
            clear = (
                nxt in ("nay", "mai")
                or prev in ("tuan", "thang", "nam", "buoi")
                or (prev == "ngay" and (prev2.isdigit() or prev2 in _QTY_WORDS))
            )
        elif tok == "sang":  # sáng / sang ("dời sang thứ 3")
            clear = nxt == "nay"
        elif tok == "dem":  # đêm / đếm
            clear = nxt in ("nay", "mai", "qua", "khuya")
        elif tok == "mot":  # mốt / một
            clear = prev == "ngay"  # "ngay mot" = ngày mốt; còn lại ("mot gio chieu") để Agent viết lại có dấu
        else:
            continue
        if not clear:
            unclear.add(tok)
    if unclear:
        w.rewrite = sorted(unclear)

    # ---- ngày ----
    if (
        re.search(r" (hôm nay|hom nay) ", raw)
        or re.search(r" (sang|trua|chieu|toi|dem) nay ", t)
        or (re.search(r" nay ", t) and "này" not in raw and not re.search(r" (tuan|thang|nam) nay ", t))
    ):
        w.date = today.isoformat()
    if re.search(r" (?:ngày |ngay )?mai ", raw):
        w.date = (today + timedelta(days=1)).isoformat()
    # gõ không dấu "mot" vẫn được hiểu là mốt, trừ khi câu có chữ "một"
    if (
        re.search(r" ngay kia ", t)
        or re.search(r" (ngày mốt|mốt) ", raw)
        or (re.search(r" (ngay mot|mot) ", t) and "một" not in raw and "mot" not in unclear)
    ):
        w.date = (today + timedelta(days=2)).isoformat()
    if re.search(r" hom qua ", t):
        w.date = (today - timedelta(days=1)).isoformat()

    m = re.search(r" (?:thứ|t) ?(hai|ba|tư|năm|sáu|bảy|[2-7]) ", raw)
    if not m:
        t_wd = " " + fold(re.sub(r"\bthử\b", "__thu_try__", raw)).strip() + " "
        m = re.search(r" (?:thu|t) ?(hai|ba|tu|nam|sau|bay|[2-7]) ", t_wd)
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

    if m_iso := re.search(r" (\d{4})-(\d{2})-(\d{2}) ", t):
        try:
            w.date = date(int(m_iso.group(1)), int(m_iso.group(2)), int(m_iso.group(3))).isoformat()
        except ValueError:
            w.notes.append("ngày không hợp lệ")
    elif m_vn := re.search(r" (?:ngay |mung )?(\d{1,2}) thang (\d{1,2})(?: nam (\d{4}))? ", t):
        d, mo = int(m_vn.group(1)), int(m_vn.group(2))
        y = int(m_vn.group(3)) if m_vn.group(3) else today.year
        try:
            cand = date(y, mo, d)
            if not m_vn.group(3) and cand < today:
                cand = date(y + 1, mo, d)
            w.date = cand.isoformat()
        except ValueError:
            w.notes.append("ngày không hợp lệ")
    elif m := re.search(r" (\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))? ", t):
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
    # Người dùng gõ không dấu thì mới dùng bản bỏ dấu, và bỏ cụm tuần/tháng/năm/nhiều ngày tới trước khi tìm "toi".
    period = None
    toks = raw.split()
    for i, tok in enumerate(toks):
        prev = fold(toks[i - 1]) if i > 0 else ""
        prev2 = fold(toks[i - 2]) if i > 1 else ""
        toi_next = prev in ("tuan", "thang", "nam") or (prev == "ngay" and (prev2.isdigit() or prev2 in _QTY_WORDS))
        for p, word in PERIOD_WORDS.items():
            # chữ có dấu khớp đúng ("tối"); chữ gõ không dấu ("toi") cũng nhận, trừ "tuần/tháng/năm/3 ngày tới"
            if tok == word or (tok == p and tok not in unclear and not (p == "toi" and toi_next)):
                period = period or p
    m = re.search(r" (\d{1,2})\s*(?:h|g|gio|:)\s*(\d{1,2}|ruoi)?(?![\d/])", t)
    if m:
        h = int(m.group(1))
        mins = 30 if m.group(2) == "ruoi" else int(m.group(2) or 0)
        if period == "dem" and (h == 12 or h <= 4):
            h = 0 if h == 12 else h  # "12h đêm" là nửa đêm, "1h đêm" là 1:00 sáng (ngoài lưới Lịch, công cụ sẽ báo)
        elif period in ("chieu", "toi", "dem") and h < 12:
            h += 12
        if period == "trua" and h < 6:
            h += 12
        if 0 <= h <= 23 and 0 <= mins <= 59:
            w.start = h * 60 + mins
    elif period:
        w.window = PERIODS[period]

    # Chủ nhật + "thứ X tuần sau" KHÔNG gắn cờ ở đây: Agent cũng tự gọi resolve_when("thứ 2 tuần tới") để tính
    # khoảng ngày, nên luật hỏi lại cho trường hợp này nằm trong lời nhắc và chỉ áp cho câu của người dùng.
    return w
