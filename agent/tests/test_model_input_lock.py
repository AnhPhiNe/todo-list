"""Nội dung gửi cho mô hình phải giống hệt tệp khóa (xem tests/model_input_lock.py)."""

from tests.model_input_lock import LOCK, build, dump


def test_model_input_matches_the_lock():
    current = dump(build())
    locked = LOCK.read_text(encoding="utf-8")
    assert current == locked, "Nội dung gửi mô hình đã đổi. Nếu đổi có chủ đích: python -m tests.model_input_lock --write"
