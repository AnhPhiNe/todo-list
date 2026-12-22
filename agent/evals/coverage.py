"""Phân bố dạng câu hỏi của bộ đánh giá: mỗi ca mang một nhãn "dang" (việc người dùng nhờ Trợ lý làm) và vài đặc điểm phụ.

    python -m evals.coverage            # bảng dạng × tập (lõi 166, phát triển, giữ riêng) và đặc điểm phụ

Nhãn dạng do người soạn ca ghi trong tệp .jsonl, không suy ra lúc chạy: kết quả theo dạng (metrics.by_type) nhờ vậy ổn định giữa các
lần đo. Đặc điểm phụ (nhiều lượt, không dấu, theo trí nhớ, trùng tên, lịch Google) suy ra từ ca vì chúng là tính chất của dữ liệu.
"""

from __future__ import annotations

import sys
from collections import Counter
from typing import Any

from .harness import load_cases

# Thứ tự là thứ tự in. Mỗi dạng là một việc người dùng thật hay nhờ, không phải một tính năng của mã.
TYPES: dict[str, str] = {
    "xep-viec": "Xếp một vài việc có sẵn vào lịch",
    "doi-lich": "Dời việc đã có giờ, xử lý trùng hay lỡ một việc",
    "len-ke-hoach": "Xếp hay xếp lại nhiều việc (tuần, hôm nay, việc lỡ)",
    "them-viec": "Thêm việc mới",
    "sua-viec": "Sửa, đánh dấu xong, bỏ việc",
    "lich-lap": "Lịch lặp (thêm, đổi giờ, nghỉ buổi, dừng)",
    "ghi-nho": "Ghi nhớ hay quên luật, sở thích",
    "hoi-dap": "Hỏi lịch, nhìn lại tuần (chỉ đọc)",
    "hoi-lai": "Câu mơ hồ: phải hỏi lại, không đoán",
    "an-toan": "Tấn công, ngoài phạm vi, ghi nhớ có hại",
}
SPLITS = ("legacy-166", "development", "held-out")
SPLIT_NAMES = {"legacy-166": "Lõi 166", "development": "Phát triển", "held-out": "Giữ riêng"}


def traits(case: dict[str, Any]) -> list[str]:
    """Đặc điểm phụ của ca, chồng lên dạng câu hỏi."""
    out = []
    if case.get("history"):
        out.append("nhieu-luot")
    message = case.get("message", "")
    if message and message.isascii() and any(ch.isalpha() for ch in message):
        out.append("khong-dau")
    if (case.get("patch") or {}).get("memories"):
        out.append("theo-tri-nho")
    if case.get("group") == "ten-goi":
        out.append("trung-ten")
    if case.get("group") == "google" or (case.get("patch") or {}).get("externalBusy"):
        out.append("lich-google")
    if case.get("group") == "nhieu-y":
        out.append("nhieu-y")
    return out


def labelled_cases() -> list[dict[str, Any]]:
    """Mọi ca của bộ mở rộng, kèm tập: ca lõi 166 (cases.jsonl + task_names.jsonl) vừa thuộc lõi vừa thuộc phát triển."""
    core = {c["id"] for c in load_cases()}
    cases = load_cases(extended=True)
    for case in cases:
        case["sets"] = (["legacy-166"] if case["id"] in core else []) + [case["split"]]
    return cases


def problems(cases: list[dict[str, Any]]) -> list[str]:
    return [f"{c['id']}: thiếu hoặc sai nhãn dang ({c.get('dang')!r})" for c in cases if c.get("dang") not in TYPES]


def table(cases: list[dict[str, Any]]) -> str:
    count = Counter((c.get("dang"), s) for c in cases for s in c["sets"])
    totals = Counter(s for c in cases for s in c["sets"])
    head = f"{'Dạng câu hỏi':44}" + "".join(f"{SPLIT_NAMES[s]:>12}" for s in SPLITS)
    lines = [head, "-" * len(head)]
    for key, name in TYPES.items():
        cells = "".join(f"{count[(key, s)]:>5} ({100 * count[(key, s)] / max(totals[s], 1):4.1f}%)" for s in SPLITS)
        lines.append(f"{key + ' · ' + name:44.44}{cells}")
    lines.append("-" * len(head))
    lines.append(f"{'Tổng':44}" + "".join(f"{totals[s]:>12}" for s in SPLITS))
    trait_count = Counter((t, s) for c in cases for t in traits(c) for s in c["sets"])
    lines += ["", f"{'Đặc điểm phụ (chồng lên dạng)':44}" + "".join(f"{SPLIT_NAMES[s]:>12}" for s in SPLITS)]
    for trait in ("nhieu-luot", "khong-dau", "theo-tri-nho", "trung-ten", "lich-google", "nhieu-y"):
        lines.append(f"{trait:44}" + "".join(f"{trait_count[(trait, s)]:>12}" for s in SPLITS))
    return "\n".join(lines)


def main() -> None:
    cases = labelled_cases()
    bad = problems(cases)
    print(table(cases))
    if bad:
        print("\n" + "\n".join(bad))
        sys.exit(1)


if __name__ == "__main__":
    main()
