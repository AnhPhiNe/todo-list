"""Redeploy order is Supabase migration -> HF Space backend -> Vercel frontend.

So the previous backend must keep working against the migrated database (the migration is additive), and the new backend may only
call database functions that some migration defines (otherwise deploying the backend before the migration breaks it).
"""

import re
from pathlib import Path

import pytest

MIGRATIONS = Path(__file__).resolve().parents[2] / "supabase" / "migrations"
# The previous backend (daa8059) called these functions; later migrations must leave them in place.
PREVIOUS_BACKEND_RPCS = ("reserve_beta_ai_turn", "extend_beta_ai_turn", "settle_beta_ai_turn", "prepare_account_deletion")
LAST_BASELINE_MIGRATION = "20261209090000"

pytestmark = pytest.mark.skipif(not MIGRATIONS.exists(), reason="chỉ có trong repo, không có trên Space")


def sql_after(baseline: str) -> dict[str, str]:
    return {p.name: p.read_text(encoding="utf-8") for p in sorted(MIGRATIONS.glob("*.sql")) if p.name.split("_")[0] > baseline}


def test_every_function_the_backend_calls_is_defined_by_a_migration():
    source = (Path(__file__).resolve().parents[1] / "app" / "supabase_auth.py").read_text(encoding="utf-8")
    called = set(re.findall(r'_budget_rpc\(\s*"(\w+)"', source))
    assert {"reserve_beta_ai_turn", "extend_beta_ai_turn_once", "settle_beta_ai_turn", "prepare_account_deletion"} <= called
    defined = set(
        re.findall(
            r"create (?:or replace )?function public\.(\w+)",
            "\n".join(p.read_text(encoding="utf-8") for p in MIGRATIONS.glob("*.sql")),
            flags=re.I,
        )
    )
    assert called <= defined


def test_migrations_since_the_previous_release_are_additive_so_the_old_backend_keeps_working():
    migrations = sql_after(LAST_BASELINE_MIGRATION)
    assert migrations, "the release adds at least the extension-receipts migration"
    for name, sql in migrations.items():
        code = re.sub(r"--[^\n]*", "", sql)
        # "drop trigger/policy if exists" ngay trước khi tạo lại (feedback_inbox) không đụng bảng hay hàm của backend cũ
        code = re.sub(r"\bdrop (trigger|policy) if exists\b", "", code, flags=re.I)
        assert not re.search(r"\b(drop|rename|truncate)\b", code, re.I), f"{name} is not additive"
        for column in re.findall(r"add column(?: if not exists)?\s+\w+\s+[^,;]*", code, re.I):
            assert "default" in column.lower() or "not null" not in column.lower(), (
                f"{name}: a new NOT NULL column without a default breaks inserts of the old backend: {column}"
            )
    everything = "\n".join(p.read_text(encoding="utf-8") for p in MIGRATIONS.glob("*.sql"))
    for rpc in PREVIOUS_BACKEND_RPCS:
        assert re.search(rf"function public\.{rpc}\b", everything, re.I)
