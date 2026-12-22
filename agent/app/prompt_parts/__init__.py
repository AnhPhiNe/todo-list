"""Phần cố định của lời nhắc, dùng chung cho mọi người dùng. Mỗi tệp giữ một nhóm chỉ dẫn."""

from . import actions, core, memory, policy, recurrence, scheduling

STATIC_TEMPLATE = "\n\n".join(part.TEXT for part in (core, scheduling, actions, recurrence, memory, policy)) + "\n"
