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
    if body["message"] in ("Có", "Không") and (body["history"] or [{}])[-1].get("pending"):
        # Short reply to a recorded question: the browser sent the record back on that assistant turn.
        intent = body["history"][-1]["pending"]["intent"]
        exact = tool_calls("propose_schedule", [{"task_id": intent["target_id"], "date": intent["date"], "start": intent["start"]}])
        if body["message"] == "Có":
            other_time = tool_calls("propose_schedule", [{"task_id": intent["target_id"], "date": intent["date"], "start": "18:00"}])
            return [other_time, exact, tool_calls("finalize_plan", [{"ready_ids": ["op1"]}])]
        return [exact, AIMessage("Vâng, mình chưa xếp.")]
    if body["message"].startswith("Ôn bài chiều nay"):
        intent = {"quote": "Ôn bài chiều nay", "action": "schedule", "target_id": "review", "date": day, "start": "17:00"}
        ask = {"ready_ids": [], "follow_up": "Chiều nay bạn còn trống.", "confirm": {"kind": "confirm", "intent": intent}}
        return [tool_calls("finalize_plan", [ask])]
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
    if body["message"].startswith("Gọi Nộp báo cáo"):
        # Hai việc cùng tên khác giờ, người dùng không nói giờ: mô hình đoán một việc thì bị chặn (cần evidence), phải hỏi lại.
        link = {"alias": "Rồng Đỏ", "task_id": "one", "text": "Rồng Đỏ là Nộp báo cáo", "quote": body["message"]}
        return [tool_calls("propose_remember", [link]), AIMessage("Bạn chọn buổi nào?")]
    if body["message"].startswith("Lên lịch đọc"):
        requests = tool_calls(
            "declare_requests",
            [
                {
                    "items": [
                        {
                            "id": "read",
                            "action": "add_task",
                            "quote": "Lên lịch đọc sách 1.5 tiếng lúc 17:00 hôm nay",
                            "date": day,
                            "start": "17:00",
                            "duration": "1.5 tiếng",
                        },
                        {"id": "call", "action": "add_task", "quote": "gọi bác An", "needs_time": True},
                    ]
                }
            ],
        )
        draft = {"title": "Đọc sách", "date": day, "start": "17:00", "intent_id": "read"}
        return [
            requests,
            tool_calls("propose_add_task", [{**draft, "duration": 30}]),
            tool_calls("propose_add_task", [{**draft, "duration": 90}]),
            tool_calls("finalize_plan", [{"ready_ids": ["op1"]}]),
            tool_calls(
                "finalize_plan",
                [{"ready_ids": ["op1"], "deferred": [{"intent_id": "call", "title": "Gọi bác An", "reason": "needs_date"}]}],
            ),
        ]
    if body["message"].startswith("Ghi nhớ biệt danh"):
        link = {"alias": "Mây Tím", "task_id": "slide", "quote": body["message"], "text": "Mây Tím là Soạn slide nhóm"}
        return [tool_calls("propose_remember", [link]), tool_calls("finalize_plan", [{"ready_ids": ["op1"]}])]
    if body["message"].startswith("Xếp Mây Tím"):
        return [
            tool_calls("get_tasks", [{"query": "Mây Tím"}]),
            tool_calls("propose_schedule", [{"task_id": "slide", "date": day, "start": "17:00"}]),
            tool_calls("finalize_plan", [{"ready_ids": ["op1"]}]),
        ]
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
    if body["message"].startswith("Xếp làm deck"):
        # "deck" không phải chữ nào trong tên việc: get_tasks chỉ đưa ứng viên dự phòng, mô hình đoán "slide" thì bị chặn.
        request = {"id": "deck", "action": "schedule", "quote": body["message"], "date": day, "start": "17:00"}
        return [
            tool_calls("declare_requests", [{"items": [request]}]),
            tool_calls("get_tasks", [{"query": "làm deck"}]),
            tool_calls("propose_schedule", [{"task_id": "slide", "date": day, "start": "17:00"}]),
            AIMessage("Bạn muốn xếp slide nhóm hay slide khách hàng?"),
        ]
    if body["message"].startswith("Đừng ghi nhớ"):
        quote = "mình bận sau 18 giờ"
        return [
            tool_calls("propose_remember", [{"text": quote, "quote": quote, "rule_type": "no_after", "end": "18:00"}]),
            AIMessage("Chưa lưu luật."),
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
        # mỗi giờ người dùng nói là một yêu cầu có giờ riêng; phần "thử biên giờ" còn lại là một mục nhóm
        items = [
            {"id": "a", "quote": "0h", "action": "add_task", "start": "00:00"},
            {"id": "b", "quote": "24h", "action": "add_task", "end": "24:00"},
            {"id": "g", "quote": "Thử biên giờ", "action": "add_task", "scope": "group"},
        ]
        drafts = tool_calls(
            "propose_add_task",
            [
                {"title": "Nửa đêm", "date": "2026-12-11", "start": "00:00", "duration": 30, "user_specified": True, "intent_id": "a"},
                {"title": "Giờ lẻ", "date": day, "start": "16:35", "duration": 15, "intent_id": "g"},
                {"title": "Cuối ngày", "date": day, "start": "23:30", "end": "24:00", "user_specified": True, "intent_id": "b"},
            ],
        )
        declared = tool_calls("declare_requests", [{"items": items}])
        return [declared, drafts, tool_calls("finalize_plan", [{"ready_ids": ["op1", "op2", "op3"]}])]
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


def reviewed_script(body):
    """Declare user requests independently of the scripted tool responses, as production requires."""
    steps = script(body)
    message = body["message"]
    if any(call["name"] == "declare_requests" for step in steps for call in step.tool_calls):
        return steps
    if message.startswith(("Ôn bài chiều nay", "Còn những")) or message in ("Có", "Không"):
        return steps

    def item(action, **constraints):
        return {"id": "r", "quote": message, "action": action, **constraints}

    if message.startswith("Xếp API"):
        items = [
            {"id": key, "quote": quote, "action": "add_task"}
            for key, quote in zip(
                ("a", "b", "c", "d"), ("Xếp API", "review PR", "slide", "email. Email cuối ngày trước 17:30"), strict=True
            )
        ]
    elif message.startswith("Từ giờ đừng xếp việc"):
        items = [
            {"id": "task", "action": "add_task", "quote": "Thêm Tập đàn lúc 19:00 hôm nay", "start": "19:00"},
            {"id": "rule", "action": "remember", "quote": "Từ giờ đừng xếp việc sau 18 giờ", "rule_type": "no_after", "end": "18:00"},
        ]
    elif message.startswith(("Gọi Nộp", "Ghi nhớ biệt danh", "Đừng ghi nhớ", "Từ giờ đừng xếp sau")):
        items = [item("remember")]
    elif message.startswith("Dừng"):
        items = [item("stop_series", scope="group")]
    elif message.startswith(("Xếp Mây", "Xếp Báo cáo")):
        items = [item("schedule", start="17:00")]
    elif message.startswith(("Xếp tất cả", "Xếp tự động")):
        items = [item("plan", scope="group")]
    elif message.startswith(("Lưu bốn", "Thêm Gọi bác", "Xếp hai việc")):
        items = [item("add_task", scope="group")]
    else:
        items = [item("add_task", start="17:00", duration=90 if "1.5 tiếng" in message or "90 phút" in message else 30)]
    if len(items) > 1:
        writes = [call for step in steps for call in step.tool_calls if call["name"].startswith("propose_")]
        for call, request in zip(writes, items, strict=True):
            call["args"]["intent_id"] = request["id"]
    return [tool_calls("declare_requests", [{"items": items}]), *steps]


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
                main.app.state.graph = build_graph(ScriptedModel(reviewed_script(body)), require_final_plan=True, require_intent=True)
            response = client.post(path, json=body)
            print(json.dumps([response.status_code, response.text]), flush=True)


if __name__ == "__main__":
    serve()
