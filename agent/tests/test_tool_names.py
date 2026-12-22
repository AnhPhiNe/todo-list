"""Chữ gửi cho mô hình (lời nhắc, ghi chú và câu lỗi của công cụ) chỉ được nhắc tới công cụ đang có thật."""

import ast
import re
from pathlib import Path

from app.prompts import STATIC
from app.tools.registry import BY_NAME

TOOL_LIKE = re.compile(r"\b(?:get|find|resolve|propose|withdraw)_[a-z_]+\b")
APP = Path(__file__).parents[1] / "app"


def _strings(path: Path) -> list[str]:
    """Mọi chuỗi trong mã, trừ docstring (docstring không tới mô hình)."""
    tree = ast.parse(path.read_text(encoding="utf-8"))
    docs = {
        id(n.body[0].value)
        for n in ast.walk(tree)
        if isinstance(n, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)) and n.body and isinstance(n.body[0], ast.Expr)
    }
    return [n.value for n in ast.walk(tree) if isinstance(n, ast.Constant) and isinstance(n.value, str) and id(n) not in docs]


def test_tool_messages_name_only_real_tools():
    wrong = {
        (path.name, name)
        for path in (APP / "tools").glob("*.py")
        for text in _strings(path)
        for name in TOOL_LIKE.findall(text)
        if name not in BY_NAME
    }
    assert not wrong


def test_prompt_names_only_real_tools():
    assert not {name for name in TOOL_LIKE.findall(STATIC) if name not in BY_NAME}
