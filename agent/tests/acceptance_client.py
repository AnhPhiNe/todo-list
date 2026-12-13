"""Driver shared by the API-level acceptance and compatibility tests: tasks, a scripted production-graph chat and SSE parsing."""

import json
import re

from fastapi.testclient import TestClient

from app import main
from app.llm import ScriptedModel
from tests.acceptance_server import SCENARIOS, production_graph

TODAY = "2026-12-10"
TOMORROW = "2026-12-11"


def task(id, title, duration=30, status="inbox", **fields):
    return {"id": id, "title": title, "labelId": "canhan", "duration": duration, "status": status, "createdAt": TODAY, **fields}


def alias(task_id):
    return {"id": "m1", "text": "Mây Tím → Soạn slide nhóm", "kind": "pref", "alias": "Mây Tím", "taskId": task_id, "createdAt": TODAY}


GROUP_AND_CLIENT = [task("slide", "Soạn slide nhóm", 120), task("client", "Soạn slide khách hàng", 60)]
MOMS = [task("gm1", "Gọi mẹ", 15), task("gm2", "Gọi mẹ", 30)]
REPORTS = [
    task("b1", "Nộp báo cáo", status="scheduled", date=TOMORROW, start=1080),
    task("b2", "Nộp báo cáo", status="scheduled", date="2026-12-12", start=1080),
]
LIBRARY_AND_MAIL = [task("lib", "Gia hạn thẻ thư viện"), task("mail", "Gửi email cho thầy")]
REVIEW = [task("review", "Ôn bài", 60)]


class Turn:
    def __init__(self, text: str):
        self.events = [(m[1], json.loads(m[2])) for m in re.finditer(r"event: (\w+)\r?\ndata: (.*)", text)]
        self.final = next(data for name, data in self.events if name == "final")
        self.ops = next((data["ops"] for name, data in self.events if name == "proposal"), [])
        self.steps = [data for name, data in self.events if name == "step" and data["phase"] == "end"]

    @property
    def text(self) -> str:
        return self.final["text"]

    @property
    def failed(self) -> list[str]:
        return [step["tool"] for step in self.steps if step.get("ok") is False]

    @property
    def errors(self) -> str:
        """The rejection messages of the failed steps, to prove each was refused for the reason under test."""
        return " | ".join(str(step.get("error")) for step in self.steps if step.get("ok") is False)


class Chat:
    def __init__(self, scenario: str, tasks, memories=(), legacy: bool = False):
        main.limiter.reset()  # 20 turns a minute per client is production's limit; every scenario starts a fresh client
        self.script = SCENARIOS[scenario]
        self.client = TestClient(main.app)
        self.turns = 0
        self.history: list[dict] = []
        self.tasks, self.memories = list(tasks), list(memories)
        self.legacy = legacy  # app cũ: không gửi các cờ năng lực mới (supportsMemoryScope)

    def say(self, message: str) -> Turn:
        self.turns += 1
        body = {
            "message": message,
            "history": self.history,
            "snapshot": {
                "version": "acceptance",
                "today": TODAY,
                "nowMinutes": 16 * 60 + 32,
                "labels": [{"id": "canhan", "name": "Cá nhân"}],
                "tasks": self.tasks,
                "memories": self.memories,
                **({} if self.legacy else {"supportsMemoryScope": True}),
            },
        }
        main.app.state.graph = production_graph(ScriptedModel(self.script(body, self.turns)))
        response = self.client.post("/agent/chat", json=body)
        assert response.status_code == 200, response.text
        turn = Turn(response.text)
        self.history += [{"role": "user", "content": message}, {"role": "assistant", "content": turn.text}]
        if confirm := turn.final.get("confirm"):
            self.history[-1]["pending"] = confirm  # what the browser sends back while the question is still open
        return turn

    def approve(self, turn: Turn, note: str = "đã áp") -> None:
        decisions = [{"op_id": op["id"], "accept": True, "applied": True} for op in turn.ops]
        assert self.client.post("/agent/resume", json={"thread_id": turn.final["thread_id"], "decisions": decisions}).status_code == 200
        # the browser closes the record by writing the outcome into the history note
        self.history[-1]["content"] += f"\n\n[Kết quả: {note} {len(turn.ops)}/{len(turn.ops)}]"
        self.history[-1].pop("pending", None)
