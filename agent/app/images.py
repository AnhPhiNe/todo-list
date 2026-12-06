"""Ảnh người dùng gửi kèm câu hỏi (thời khóa biểu, lịch ca, tờ thông báo…): kiểm tra, đính vào bước đầu và thay bằng dòng ghi chú.

- Chỉ nhận MỘT ảnh mỗi lượt, dạng data URL JPEG/PNG/WebP, tối đa `MAX_IMAGE_BYTES` sau khi giải base64 và
  `MAX_IMAGE_SIDE` px mỗi cạnh (đọc kích thước từ phần đầu tệp, không giải mã ảnh).
- Ảnh không nằm trong trạng thái đồ thị (checkpoint) mà đi qua `current_image` của lượt, nên không nằm lại trong bộ nhớ của
  lượt đang chờ duyệt. MỌI lần gọi model của lượt có ảnh đều nhận ảnh, ở đúng vị trí cũ (câu người dùng của lượt) để tiền tố
  giống hệt và từ bước 2 ảnh tính giá đệm prompt; mô hình đọc lại được ảnh sau các bước tra cứu. Lượt sau không còn ảnh:
  lịch sử chỉ mang dấu "[đã gửi kèm 1 ảnh]" do app thêm.
- Mức chi tiết cố định `IMAGE_DETAIL = "high"`: thời khóa biểu chữ nhỏ, "low" (thu về 512 px) đọc không ra; "auto" để model tự
  chọn nên chi phí không đoán trước được. Số token của ảnh bị chặn bởi kích thước tối đa và được dự trù riêng
  (`Settings.max_image_input_tokens`, xem budget.step_reserve_micros).
"""

from __future__ import annotations

import base64
import binascii
import re
from contextvars import ContextVar
from typing import Any

IMAGE_MIMES = ("image/jpeg", "image/png", "image/webp")
MAX_IMAGE_BYTES = 1_500_000  # khớp SERVER_MAX_IMAGE_BYTES ở src/lib/imageAttach.ts; tiền tính theo điểm ảnh, không theo byte
MAX_IMAGE_SIDE = 2048
IMAGE_DETAIL = "high"
_PREFIX_MAX = len("data:image/jpeg;base64,")
# Độ dài tối đa của data URL: tiền tố + base64 của MAX_IMAGE_BYTES (4 ký tự cho mỗi 3 byte, làm tròn lên).
MAX_IMAGE_DATA_URL_CHARS = _PREFIX_MAX + 4 * -(-MAX_IMAGE_BYTES // 3)

IMAGE_PLACEHOLDER = "[Ảnh người dùng gửi kèm không còn được gửi lại; dùng các lời gọi công cụ và ghi chú đã có.]"

_DECLARED = re.compile(r"data:([\w.+-]+/[\w.+-]+)[;,]")
_DATA_URL = re.compile(r"data:(image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]*={0,2})")
# Chỉ khớp data URL là GIÁ TRỊ của khóa "image_url" trong JSON gửi đi (phần input_image). Chữ người dùng gõ giống data URL
# nằm trong một chuỗi JSON nên dấu ngoặc kép bị thoát (\"), không khớp được và vẫn bị tính vào phần chữ.
_DATA_URL_BYTES = re.compile(rb'"image_url":"(data:image/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+)"')

# Ảnh của lượt đang chạy. LangGraph chạy node trong task con, chép ngữ cảnh này (giống budget.current_meter).
current_image: ContextVar[str | None] = ContextVar("nhip_turn_image", default=None)


class ImageError(ValueError):
    """Ảnh không hợp lệ; thông điệp là câu tiếng Việt hiện cho người dùng."""


def _u16be(b: bytes) -> int:
    return int.from_bytes(b, "big")


def _jpeg_size(data: bytes) -> tuple[int, int] | None:
    if data[:2] != b"\xff\xd8":
        return None
    i = 2
    while i + 9 <= len(data):
        if data[i] != 0xFF:
            return None
        marker = data[i + 1]
        if marker == 0xFF:  # byte đệm
            i += 1
            continue
        if marker == 0x01 or 0xD0 <= marker <= 0xD7:
            i += 2
            continue
        if marker in (0xD9, 0xDA):  # hết ảnh hoặc bắt đầu dữ liệu mà chưa gặp khung SOF
            return None
        seg = _u16be(data[i + 2 : i + 4])
        if seg < 2:
            return None
        if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
            return _u16be(data[i + 7 : i + 9]), _u16be(data[i + 5 : i + 7])
        i += 2 + seg
    return None


def _png_size(data: bytes) -> tuple[int, int] | None:
    if len(data) < 24 or data[:8] != b"\x89PNG\r\n\x1a\n" or data[12:16] != b"IHDR":
        return None
    return int.from_bytes(data[16:20], "big"), int.from_bytes(data[20:24], "big")


def _webp_size(data: bytes) -> tuple[int, int] | None:
    if len(data) < 30 or data[:4] != b"RIFF" or data[8:12] != b"WEBP":
        return None
    chunk = data[12:16]
    if chunk == b"VP8 ":
        if data[23:26] != b"\x9d\x01\x2a":
            return None
        return int.from_bytes(data[26:28], "little") & 0x3FFF, int.from_bytes(data[28:30], "little") & 0x3FFF
    if chunk == b"VP8L":
        if data[20] != 0x2F:
            return None
        bits = int.from_bytes(data[21:25], "little")
        return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
    if chunk == b"VP8X":
        return int.from_bytes(data[24:27], "little") + 1, int.from_bytes(data[27:30], "little") + 1
    return None


def image_size(data: bytes, mime: str) -> tuple[int, int] | None:
    """Rộng × cao đọc từ phần đầu tệp; None nếu nội dung không khớp định dạng đã khai."""
    reader = {"image/jpeg": _jpeg_size, "image/png": _png_size, "image/webp": _webp_size}.get(mime)
    return reader(data) if reader else None


def validate_image_data_url(url: str) -> tuple[str, int, int]:
    """Kiểm data URL ảnh; trả (mime, rộng, cao). Sai thì ném ImageError với câu tiếng Việt."""
    if len(url) > MAX_IMAGE_DATA_URL_CHARS:
        raise ImageError(f"Ảnh quá lớn, tối đa {MAX_IMAGE_BYTES // 1000} KB sau khi nén.")
    declared = _DECLARED.match(url)
    if not declared or declared.group(1) not in IMAGE_MIMES:
        raise ImageError("Chỉ gửi kèm được ảnh JPEG, PNG hoặc WebP.")
    m = _DATA_URL.fullmatch(url)
    if not m:
        raise ImageError("Ảnh gửi kèm bị hỏng, bạn chọn lại ảnh nhé.")
    mime, payload = m.group(1), m.group(2)
    if len(payload) % 4:
        raise ImageError("Ảnh gửi kèm bị hỏng, bạn chọn lại ảnh nhé.")
    try:
        data = base64.b64decode(payload, validate=True)
    except (binascii.Error, ValueError):
        raise ImageError("Ảnh gửi kèm bị hỏng, bạn chọn lại ảnh nhé.") from None
    if not data:
        raise ImageError("Ảnh gửi kèm bị hỏng, bạn chọn lại ảnh nhé.")
    if len(data) > MAX_IMAGE_BYTES:
        raise ImageError(f"Ảnh quá lớn, tối đa {MAX_IMAGE_BYTES // 1000} KB sau khi nén.")
    size = image_size(data, mime)
    if not size or size[0] < 1 or size[1] < 1:
        raise ImageError("Không đọc được ảnh này, bạn chọn ảnh JPEG, PNG hoặc WebP khác nhé.")
    if max(size) > MAX_IMAGE_SIDE:
        raise ImageError(f"Ảnh quá lớn, tối đa {MAX_IMAGE_SIDE} px mỗi cạnh.")
    return mime, size[0], size[1]


def image_part(url: str) -> dict[str, Any]:
    """Phần ảnh theo định dạng langchain; langchain_openai đổi sang input_image của Responses API."""
    return {"type": "image_url", "image_url": {"url": url, "detail": IMAGE_DETAIL}}


def has_image_part(content: Any) -> bool:
    return isinstance(content, list) and any(isinstance(p, dict) and p.get("type") in ("image_url", "input_image") for p in content)


def sized_content(content: Any) -> Any:
    """Nội dung để đo byte phần chữ: bỏ dữ liệu ảnh (token ảnh được dự trù riêng, không theo số byte base64)."""
    if not isinstance(content, list):
        return content
    out: list[Any] = []
    for p in content:
        if isinstance(p, dict) and p.get("type") == "image_url":
            out.append({**p, "image_url": {**(p.get("image_url") or {}), "url": ""}})
        elif isinstance(p, dict) and p.get("type") == "input_image":
            out.append({**p, "image_url": ""})
        else:
            out.append(p)
    return out


def request_text_bytes(body: bytes) -> tuple[int, list[int]]:
    """Số byte của yêu cầu gửi nhà cung cấp khi bỏ các data URL ảnh, kèm độ dài từng data URL."""
    lengths = [m.end(1) - m.start(1) for m in _DATA_URL_BYTES.finditer(body)]
    return len(body) - sum(lengths), lengths


def _text(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(p.get("text", "") if isinstance(p, dict) and p.get("type") in ("text", "input_text") else "" for p in content)
    return ""


def with_turn_image(messages: list[Any], image_turn: bool) -> list[Any]:
    """Đính ảnh của lượt vào câu người dùng mới nhất, ở mọi bước của lượt; ngữ cảnh không còn ảnh thì thay bằng dòng ghi chú.

    Mọi câu người dùng cũ hơn còn phần ảnh (không xảy ra với lịch sử dạng chữ) cũng bị thay, để ảnh không gửi sang lượt khác.
    """
    from langchain_core.messages import HumanMessage

    out = list(messages)
    last = next((i for i in range(len(out) - 1, -1, -1) if isinstance(out[i], HumanMessage)), None)
    for i, msg in enumerate(out):
        if not isinstance(msg, HumanMessage):
            continue
        is_turn = i == last and image_turn
        if not is_turn and not has_image_part(msg.content):
            continue
        url = current_image.get() if is_turn else None
        part = image_part(url) if url else {"type": "text", "text": IMAGE_PLACEHOLDER}
        out[i] = msg.model_copy(update={"content": [{"type": "text", "text": _text(msg.content)}, part]})
    return out
