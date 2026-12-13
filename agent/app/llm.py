"""Tạo mô hình. Đổi nhà cung cấp hay bậc mô hình chỉ cần sửa ở đây và biến môi trường."""

from __future__ import annotations

from typing import Any

import httpx
from langchain_core.messages import AIMessage

from .budget import current_meter
from .config import Settings
from .images import MAX_IMAGE_DATA_URL_CHARS, request_text_bytes
from .prompts import PROMPT_CACHE_KEY


def make_model(
    settings: Settings, model: str | None = None, *, bounded: bool = False, responses: bool = False, retries: int | None = None
) -> Any:
    from langchain_openai import ChatOpenAI

    if settings.openai_api_key is None:
        raise RuntimeError("Máy chủ chưa có OPENAI_API_KEY.")
    limits: dict[str, Any] = {}
    if bounded:

        async def check_payload(request: httpx.Request) -> None:
            # Phần chữ bị chặn theo byte; ảnh (tối đa một, đã kiểm cỡ) có dự trù token riêng nên byte base64 không tính vào.
            text_bytes, images = request_text_bytes(await request.aread())
            if text_bytes > settings.max_model_input_bytes or len(images) > 1 or any(n > MAX_IMAGE_DATA_URL_CHARS for n in images):
                raise ValueError("input_too_large")
            # Ảnh chỉ được đi cùng lượt đã khai có ảnh (mọi bước của lượt đó đã dự trù phần ảnh).
            meter = current_meter.get()
            if images and meter is not None and not meter.has_image:
                raise ValueError("input_too_large")

        limits = {
            "base_url": "https://api.openai.com/v1",
            "max_completion_tokens": settings.max_model_output_tokens,
            "service_tier": "default",
            "use_responses_api": True,
            "store": False,
            "use_previous_response_id": False,
            "http_async_client": httpx.AsyncClient(event_hooks={"request": [check_payload]}, trust_env=False),
        }
    elif responses:
        # Gọi giống máy chủ thật (Responses API, cùng trần đầu ra) nhưng không chặn byte: dùng cho bộ chấm.
        limits = {
            "max_completion_tokens": settings.max_model_output_tokens,
            "use_responses_api": True,
            "store": False,
            "use_previous_response_id": False,
        }
    return ChatOpenAI(
        model=model or settings.openai_model,
        api_key=settings.openai_api_key,
        streaming=True,
        stream_usage=True,
        **({"reasoning_effort": settings.openai_reasoning_effort} if settings.openai_reasoning_effort else {}),
        max_retries=0 if bounded else (2 if retries is None else retries),
        timeout=60,
        # cùng khóa cho mọi người dùng: tiền tố (lời nhắc cố định + công cụ) giống hệt nên gom về cùng máy đệm
        model_kwargs={"prompt_cache_key": PROMPT_CACHE_KEY},
        **limits,
    )


class ScriptedModel:
    """Mô hình giả cho kiểm thử: trả lần lượt các câu trả lời đã soạn sẵn, ghi lại những gì nó nhận."""

    def __init__(self, replies: list[AIMessage]):
        self.replies = list(replies)
        self.seen: list[list[Any]] = []
        self.tools: list[dict[str, Any]] = []

    def bind_tools(self, tools: list[dict[str, Any]]) -> ScriptedModel:
        self.tools = tools
        return self

    async def ainvoke(self, messages: list[Any]) -> AIMessage:
        self.seen.append(messages)
        if not self.replies:
            return AIMessage("(hết câu trả lời soạn sẵn)")
        return self.replies.pop(0)


class RuleModel:
    """Mô hình giả theo luật, CHỈ để thử giao diện khi chưa có khóa (AGENT_FAKE=1). Không dùng để đánh giá.

    Hỏi về tập trung thì xem số liệu; còn lại thì xếp việc chưa có giờ đầu tiên vào giờ trống sớm nhất ngày mai.
    """

    def bind_tools(self, tools: list[dict[str, Any]]) -> RuleModel:
        self.require_intent = any(t["function"]["name"] == "declare_requests" for t in tools)
        return self

    async def ainvoke(self, messages: list[Any]) -> AIMessage:
        import json
        import re
        from datetime import date, timedelta

        from langchain_core.messages import HumanMessage, SystemMessage, ToolMessage

        last_human = max(i for i, m in enumerate(messages) if isinstance(m, HumanMessage))
        content = messages[last_human].content
        # câu kèm ảnh là danh sách phần: chỉ đọc phần chữ
        question = (content if isinstance(content, str) else " ".join(p.get("text", "") for p in content if isinstance(p, dict))).lower()
        responses = [m for m in messages[last_human:] if isinstance(m, ToolMessage)]
        results = [json.loads(m.content) for m in responses if m.name != "declare_requests"]
        # ngày hôm nay nằm trong khối bối cảnh (message hệ thống thứ hai, từ v16), không ở message đầu
        context = " ".join(str(m.content) for m in messages if isinstance(m, SystemMessage))
        found = re.search(r"\(\d{4}-\d{2}-\d{2}\)", context)
        today = date.fromisoformat(found.group(0)[1:-1]) if found else date.today()
        call = lambda name, args: AIMessage("", tool_calls=[{"name": name, "args": args, "id": f"f{len(responses)}", "type": "tool_call"}])  # noqa: E731
        if "tập trung" in question:
            if not results:
                return call("get_focus_stats", {"days": 7})
            r = results[0]
            return AIMessage(f"7 ngày qua bạn tập trung {r['total_minutes']} phút, trung bình {r['avg_minutes_per_day']} phút mỗi ngày.")
        tomorrow = (today + timedelta(days=1)).isoformat()
        if "chuẩn bị" in question or ("ngày mai" in question and "xếp" not in question and "dời" not in question):
            if not results:
                return call("get_day_brief", {"date": tomorrow})
            r = results[0]
            blocks = r.get("blocks", [])
            slots = r.get("free_slots", [])
            return AIMessage(
                f"Ngày mai ({r.get('date')}) bạn có {len(blocks)} việc đã xếp"
                + (f", còn trống {len(slots)} khung giờ từ {slots[0]['from']}." if slots else ".")
            )
        if getattr(self, "require_intent", False) and not responses:
            action = "plan" if "tuần" in question else "schedule"
            return call("declare_requests", {"items": [{"id": "r", "quote": question, "action": action}]})
        if "tuần" in question:
            if not results:
                end = (today + timedelta(days=7)).isoformat()
                return call("propose_week_plan", {"date_from": tomorrow, "date_to": end})
            ready = [row["op_id"] for row in results[0].get("placed", []) if "op_id" in row]
            return call("finalize_plan", {"ready_ids": ready}) if ready else AIMessage("Mình chưa xếp được việc nào.")
        if not results:
            return call("get_tasks", {"status": "unscheduled"})
        tasks = results[0].get("tasks", [])
        if not tasks:
            return AIMessage("Hộp việc đang trống, không có gì để xếp.")
        if len(results) == 1:
            return call("find_free_slots", {"date": tomorrow, "duration": tasks[0]["duration"]})
        if len(results) == 2:
            starts = results[1].get("suggested_starts_min") or []
            if not starts:
                return AIMessage("Ngày mai kín lịch rồi.")
            return call("propose_schedule", {"task_id": tasks[0]["id"], "date": tomorrow, "start": starts[0]})
        op_id = results[-1].get("op_id")
        return call("finalize_plan", {"ready_ids": [op_id]}) if op_id else AIMessage("Mình chưa xếp được việc này.")
