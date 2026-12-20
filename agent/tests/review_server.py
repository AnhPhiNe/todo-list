"""Local TestClient transport for the React approval-flow integration test."""

import json
import sys
import tempfile
from pathlib import Path

from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage

from app import main
from app.graph import build_graph
from app.llm import ScriptedModel


def tool_calls(name, arguments):
    return AIMessage("", tool_calls=[{"id": f"{name}-{i}", "name": name, "args": args} for i, args in enumerate(arguments)])


def script(body):
    day = body["snapshot"]["today"]
    if body["message"].startswith("Xếp tất cả slide"):
        return [
            tool_calls("get_tasks", [{"query": "slide"}]),
            tool_calls("propose_week_plan", [{"task_ids": ["one", "two"], "date_from": "2026-12-11", "date_to": "2026-12-11"}]),
            tool_calls("finalize_plan", [{"ready_ids": ["op1", "op2"]}]),
        ]
    if body["message"].startswith("Xếp tự động"):
        return [
            tool_calls("propose_week_plan", [{"task_ids": ["night"], "date_from": "2026-12-11", "date_to": "2026-12-11"}]),
            tool_calls("finalize_plan", [{"ready_ids": ["op1"]}]),
        ]
    if body["message"].startswith("Xếp Báo cáo cuối kỳ"):
        return [
            tool_calls("get_tasks", [{"query": "Báo cáo cuối kỳ"}]),
            tool_calls("propose_schedule", [{"task_id": "buried", "date": day, "start": "17:00"}]),
            tool_calls("finalize_plan", [{"ready_ids": ["op1"]}]),
        ]
    if body["message"].startswith("Lên lịch đọc"):
        draft = {"title": "Đọc sách", "date": day, "start": "17:00", "duration": 90}
        deferred = [{"title": "Gọi bác An", "reason": "needs_time", "question": "Bạn gọi lúc mấy giờ?"}]
        return [tool_calls("propose_add_task", [draft]), tool_calls("finalize_plan", [{"ready_ids": ["op1"], "deferred": deferred}])]
    if body["message"].startswith("Thêm họp Delta"):
        meeting = {"title": "Họp Delta", "date": day, "start": "17:00"}
        return [
            tool_calls("propose_add_task", [{**meeting, "duraton": 90}]),
            tool_calls("propose_add_task", [{**meeting, "duration": 90}]),
            tool_calls("finalize_plan", [{"ready_ids": ["op1"]}]),
        ]
    if body["message"].startswith("Thêm Gọi bác"):
        return [
            tool_calls("propose_add_task", [{"title": "Gọi bác", "date": d} for d in [day, "2026-12-11", "2026-12-11"]]),
            tool_calls("finalize_plan", [{"ready_ids": [], "save_without_time_ids": ["op1", "op2"]}]),
        ]
    if body["message"].startswith("Từ giờ đừng xếp sau"):
        # Trích ngắn bỏ mất giờ, luật ghi 08:00: giờ của luật phải là chữ số người dùng nói (18), nên bị chặn.
        quote = "Từ giờ đừng xếp"
        rule = {"text": quote, "quote": quote, "rule_type": "no_after", "end": "08:00"}
        return [tool_calls("propose_remember", [rule]), AIMessage("Chưa lưu luật.")]
    if body["message"].startswith("Email nhãn Work"):
        draft = tool_calls("propose_add_task", [{"title": "Email", "date": day, "start": "17:00", "label_id": "work", "duration": 30}])
        return [draft, tool_calls("finalize_plan", [{"ready_ids": ["op1"]}])]
    if body["message"].startswith("Thử biên giờ"):
        # Tên và giờ của mỗi việc đều do người dùng nói rõ.
        drafts = tool_calls(
            "propose_add_task",
            [
                {"title": "Nửa đêm", "date": "2026-12-11", "start": "00:00", "duration": 30, "user_specified": True},
                {"title": "Giờ lẻ", "date": day, "start": "16:35", "duration": 15},
                {"title": "Cuối ngày", "date": day, "start": "23:30", "end": "24:00", "user_specified": True},
            ],
        )
        return [drafts, tool_calls("finalize_plan", [{"ready_ids": ["op1", "op2", "op3"]}])]
    if "18 giờ" in body["message"]:
        quote = "Từ giờ đừng xếp việc sau 18 giờ"
        memory = tool_calls("propose_remember", [{"text": quote, "quote": quote, "rule_type": "no_after", "end": "18:00"}])
        task = tool_calls("propose_add_task", [{"title": "Tập đàn", "date": day, "start": "19:00", "duration": 30}])
        return [task, memory, tool_calls("finalize_plan", [{"ready_ids": ["op1", "op2"]}])]
    if "1.5 tiếng" in body["message"]:
        draft = tool_calls("propose_add_task", [{"title": "Viết tài liệu", "date": day, "start": "17:00", "duration": "1.5 tiếng"}])
        return [draft, tool_calls("finalize_plan", [{"ready_ids": ["op1"]}])]
    if body["message"].startswith("Còn những"):
        return [AIMessage("Đã nhận kết quả của lượt trước.")]
    if body["message"].startswith("Lưu bốn"):
        drafts = tool_calls("propose_add_task", [{"title": title} for title in ["API", "PR", "Slide", "Email"]])
        return [drafts, tool_calls("finalize_plan", [{"ready_ids": [], "save_without_time_ids": ["op1", "op2", "op3", "op4"]}])]
    if body["message"].startswith("Xếp hai việc"):
        drafts = tool_calls(
            "propose_add_task",
            [
                {"title": "Gọi điện", "date": day, "duration": 15, "start": "16:45"},
                {"title": "Email", "date": day, "duration": 30, "start": "17:00"},
            ],
        )
        return [drafts, tool_calls("finalize_plan", [{"ready_ids": ["op1", "op2"]}])]
    if body["message"].startswith("Dừng"):
        series = body["snapshot"]["taskSeries"]
        drafts = tool_calls("propose_update_series", [{"series_id": s["id"], "stop": True} for s in series])
        return [drafts, tool_calls("finalize_plan", [{"ready_ids": [f"op{i + 1}" for i in range(len(series))]}])]
    drafts = tool_calls(
        "propose_add_task",
        [
            {"title": title, "date": day, "duration": duration, **({"start": "17:00"} if title == "Email" else {})}
            for title, duration in [("API", 120), ("Review PR", 45), ("Slide", 90), ("Email", 30)]
        ],
    )
    return [
        drafts,
        tool_calls(
            "finalize_plan",
            [
                {
                    "ready_ids": ["op4"],
                    "deferred": [
                        {"title": t, "draft_id": f"op{i}", "reason": "Không đủ giờ hôm nay"}
                        for i, t in enumerate(["API", "Review PR", "Slide"], 1)
                    ],
                    "follow_up": "Chuyển ba việc còn lại sang mai?",
                }
            ],
        ),
    ]


def serve():
    with tempfile.TemporaryDirectory() as temp:
        main.settings.telemetry_path = str(Path(temp) / "usage.jsonl")
        main.settings.require_auth = False
        main.settings.supabase_url = None
        main.settings.supabase_service_role_key = None
        main.settings.agent_fake = True
        client = TestClient(main.app)
        for line in sys.stdin:
            path, body = json.loads(line)
            if path == "/agent/chat":
                main.app.state.graph = build_graph(ScriptedModel(script(body)), require_final_plan=True)
            response = client.post(path, json=body)
            print(json.dumps([response.status_code, response.text]), flush=True)


if __name__ == "__main__":
    serve()
