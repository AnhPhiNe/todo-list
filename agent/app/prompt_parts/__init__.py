"""Versioned, shared static prefix. Each part owns a single set of instructions."""

from . import actions, core, memory, policy, recurrence, scheduling

STATIC_TEMPLATE = "\n\n".join(part.TEXT for part in (core, scheduling, actions, recurrence, memory, policy)) + "\n"
