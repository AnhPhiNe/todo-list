"""Khóa nguyên tắc "mô hình hiểu, mã tính": mã chỉ được dùng câu chữ để TÌM / XẾP THỨ TỰ ứng viên hay kiểm CẤU TRÚC
(trùng hệt tên, định dạng do mô hình hay app viết), không bao giờ để chặn, bỏ hay đổi đề xuất theo nghĩa câu người dùng.

Test này đếm mọi chỗ trong app/ có xử lý chữ (bỏ dấu, so tên, chấm điểm tên, regex, chữ thường) và so với danh sách được
phép bên dưới, mỗi file kèm lý do. Thêm một chỗ xử lý chữ mới là test đỏ: đọc lại nguyên tắc, rồi hoặc bỏ chỗ đó, hoặc thêm
vào danh sách kèm lý do nó chỉ tìm / xếp thứ tự hay kiểm cấu trúc (người duyệt mã kiểm lý do này).
"""

from __future__ import annotations

import dataclasses
import re
from pathlib import Path

from app.tools import Ctx

APP = Path(__file__).resolve().parents[1] / "app"

TEXT_HANDLING = re.compile(
    r"\b(?:fold|norm|match_score|_name_score|_words)\("
    r"|\bre\.(?:search|match|fullmatch|findall|finditer|sub|split|compile)\("
    r"|\.lower\(\)|\.casefold\(\)|\bunicodedata\."
)

# file -> (số chỗ, lý do). Chỉ hai loại được phép: tìm / xếp thứ tự ứng viên cho mô hình chọn, hoặc kiểm cấu trúc.
ALLOWED: dict[str, tuple[int, str]] = {
    "guard.py": (1, "định dạng: ngày YYYY-MM-DD trong đề xuất do mô hình viết"),
    "history.py": (1, "định dạng máy: mã mục thẻ cũ '12.op1' do app ghi vào lịch sử"),
    "llm.py": (2, "RuleModel: mô hình giả cho kiểm thử và eval giả, không chạy thật"),
    "main.py": (1, "định dạng: tiêu đề Authorization 'Bearer …'"),
    "memory.py": (1, "nhất quán: giờ ghi trong text của luật phải đúng giờ của luật (cả hai do mô hình viết)"),
    "schemas.py": (1, "định dạng: ngày YYYY-MM-DD app gửi"),
    "telemetry.py": (2, "tên model trong cấu hình để tra bảng giá"),
    "timeparse.py": (5, "định nghĩa fold (bỏ dấu) và đọc giờ 'HH:MM' do mô hình viết"),
    "tools/base.py": (4, "định nghĩa norm, kiểm ngày YYYY-MM-DD"),
    "tools/common.py": (8, "cấu trúc: việc mới trùng hệt tên, nháp trùng hệt, nhãn trùng hệt tên"),
    "tools/read.py": (16, "tìm: chấm điểm tên để tìm và xếp ứng viên cho mô hình chọn; gom việc trùng hệt tên"),
    "tools/registry.py": (2, "cấu trúc: nháp thêm việc trùng hệt tên cùng ngày giờ thì thay nháp cũ"),
    "tools/remember.py": (3, "cấu trúc: điều cần nhớ trùng hệt câu đã nhớ hay đang chờ duyệt"),
    "tools/selection.py": (4, "cấu trúc: liệt kê việc trùng hệt tên (peer_ids) để thẻ để trống ô chọn"),
    "tools/series.py": (4, "cấu trúc: chuỗi trùng hệt tên; định dạng ngày và khoảng ngày nghỉ do mô hình viết"),
    "tools/tasks.py": (1, "định dạng: hạn chót YYYY-MM-DD do mô hình viết"),
}


def _count(path: Path) -> int:
    lines = path.read_text(encoding="utf-8").splitlines()
    return sum(len(TEXT_HANDLING.findall(line)) for line in lines if not line.lstrip().startswith("#"))


def test_text_handling_only_where_allowed():
    found = {p.relative_to(APP).as_posix(): n for p in sorted(APP.rglob("*.py")) if (n := _count(p))}
    extra = {f: n for f, n in found.items() if n > ALLOWED.get(f, (0, ""))[0]}
    assert not extra, (
        f"Có chỗ xử lý câu chữ mới ngoài danh sách được phép: {extra}. Mã không được dùng câu chữ để chặn, bỏ hay đổi đề xuất; "
        "chỉ tìm / xếp thứ tự hay kiểm cấu trúc. Bỏ chỗ đó, hoặc thêm vào ALLOWED kèm lý do."
    )
    stale = {f: (ALLOWED[f][0], found.get(f, 0)) for f in ALLOWED if found.get(f, 0) < ALLOWED[f][0]}
    assert not stale, f"Danh sách ALLOWED cũ hơn mã (được phép, đang có): {stale}. Hạ số cho khớp để danh sách luôn đúng."


def test_tools_never_receive_the_users_words():
    """Công cụ và bước kiểm cuối chỉ thấy ảnh chụp và đề xuất, không thấy câu người dùng: không thể quyết theo câu chữ."""
    fields = {f.name for f in dataclasses.fields(Ctx)}
    assert not fields & {"user_message", "user_text", "message"}
