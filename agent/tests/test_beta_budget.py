from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from httpx import Request
from langchain_core.messages import HumanMessage
from pydantic import SecretStr

from app.budget import reserve_micros, used_micros
from app.config import Settings
from app.llm import make_model
from app.main import app
from app.telemetry import UsageBreakdown


def test_cost_reserves_each_step_and_treats_unknown_usage_as_unknown():
    settings = Settings(_env_file=None, agent_fake=False, input_usd_per_million=Decimal(1), output_usd_per_million=Decimal(5))
    assert reserve_micros(settings) == 805960
    assert used_micros(settings, UsageBreakdown(input_tokens=100, output_tokens=25, cached_tokens=100), True) == 225
    assert used_micros(settings, UsageBreakdown(), False) is None


def test_agent_rejects_large_chat_before_running_graph():
    client = TestClient(app)
    response = client.post("/agent/chat", json={"message": "a" * 300_001, "snapshot": {}})
    assert response.status_code == 413


async def test_preview_model_payload_limits_without_provider_calls():
    settings = Settings(_env_file=None, openai_api_key=SecretStr("local-test"), max_model_input_bytes=4096)
    model = make_model(settings, bounded=True)
    client = model.http_async_client
    try:
        payload = model._get_request_payload([HumanMessage("Thử giới hạn lượt")])
        assert payload["max_output_tokens"] == settings.max_model_output_tokens
        assert payload["store"] is False and payload["service_tier"] == "default"
        assert model.max_retries == 0
        guard = client.event_hooks["request"][0]
        await guard(Request("POST", "https://api.openai.com/v1/responses", content=b"short"))
        with pytest.raises(ValueError, match="input_too_large"):
            await guard(Request("POST", "https://api.openai.com/v1/responses", content=b"x" * 4097))
    finally:
        await client.aclose()
