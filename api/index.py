import json
import random
import secrets
import threading
import time
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

try:  # run as package (uvicorn api.index:app)
    from .questions import QUESTION_BANK
except ImportError:  # run as a top-level module (e.g. serverless entry)
    from questions import QUESTION_BANK

app = FastAPI(docs_url="/api/py/docs", openapi_url="/api/py/openapi.json")

# Generic quotes for public mode (company mode uses each employee's own message)
QUOTES = [
    "Small steps every day build big things.",
    "Every bug you fix makes you a better developer.",
    "Your effort today is a gift to your future self.",
    "Stay curious. The next answer is closer than you think.",
    "A wrong answer is just the start of learning the right one.",
    "Good things grow from showing up again.",
]

# ---------------------------------------------------------------------------
# Employees, the 50-question bank and server-side quiz sessions (both modes)
# ---------------------------------------------------------------------------

EMPLOYEES = {e["id"]: e for e in json.loads(Path(__file__).with_name("employees.json").read_text(encoding="utf-8"))}
BANK = {q["id"]: q for q in QUESTION_BANK}
QUESTIONS_PER_QUIZ = 5

SCORE_MESSAGES = {
    5: "Brilliant! You made Santa's workshop proud!",
    4: "Wonderful work! Santa's elves are cheering for you!",
    3: "Great effort! You're learning and growing with every question!",
    2: "Nice work! Every question brings new skills your way!",
    1: "A great start! Every expert began with a single step!",
    0: "Every great developer starts somewhere. Keep exploring and learning!",
}

# In-memory sessions. Fine for a single server process (local dev, one container).
# On multi-instance/serverless hosting a session may land on another instance;
# the frontend then falls back to the per-answer results it already received.
SESSION_TTL = 2 * 60 * 60
MAX_SESSIONS = 2000
_sessions: dict[str, dict] = {}
_lock = threading.Lock()


def _prune(now: float):
    for sid in [s for s, v in _sessions.items() if now - v["created"] > SESSION_TTL]:
        del _sessions[sid]
    while len(_sessions) >= MAX_SESSIONS:
        del _sessions[min(_sessions, key=lambda s: _sessions[s]["created"])]


def _get_session(sid: str) -> dict:
    s = _sessions.get(sid)
    if not s or time.time() - s["created"] > SESSION_TTL:
        raise HTTPException(404, "Quiz session not found or expired")
    return s


def _employee(employee_id: str) -> dict:
    e = EMPLOYEES.get(employee_id)
    if not e:
        raise HTTPException(404, "Unknown employee")
    return e


@app.get("/api/py/employees")
def employees(q: str = ""):
    # Santa's list stays a secret: only names matching at least 3 typed letters
    q = q.strip().lower()
    if len(q) < 3:
        return []
    return [{"id": e["id"], "name": e["name"], "shortName": e["shortName"]}
            for e in EMPLOYEES.values() if q in e["name"].lower()]


@app.get("/api/py/questions")
def questions(employee: Optional[str] = None):
    # Both modes: five random questions from the bank. Company mode also ties the session to an employee.
    if employee is not None:
        _employee(employee)
    ids = random.sample(list(BANK), QUESTIONS_PER_QUIZ)  # unique, randomly ordered
    sid = secrets.token_urlsafe(16)
    now = time.time()
    with _lock:
        _prune(now)
        _sessions[sid] = {"employee": employee, "ids": ids, "results": {}, "created": now}
    return {
        "session": sid,
        "total": QUESTIONS_PER_QUIZ,
        "questions": [{"id": i, "q": BANK[i]["q"], "code": BANK[i].get("code"), "options": BANK[i]["options"]} for i in ids],
    }


class Answer(BaseModel):
    session: str
    id: str
    choice: str


@app.post("/api/py/answer")
def answer(a: Answer):
    with _lock:
        s = _get_session(a.session)
        if a.id not in s["ids"]:
            raise HTTPException(400, "Question is not part of this session")
        # The first answer to each question is final
        if a.id not in s["results"]:
            s["results"][a.id] = BANK[a.id]["answer"] == a.choice
        correct = s["results"][a.id]
    q = BANK[a.id]
    # The correct answer is revealed only once this question has been answered
    return {"correct": correct, "answer": q["answer"], "explanation": q["explanation"]}


class Submission(BaseModel):
    session: str
    employee: Optional[str] = None


@app.post("/api/py/submit")
def submit(data: Submission):
    with _lock:
        s = _get_session(data.session)
        if data.employee != s["employee"]:
            raise HTTPException(400, "Session belongs to someone else")
        results = dict(s["results"])
    score = sum(results.values())
    out = {
        "score": score,
        "total": QUESTIONS_PER_QUIZ,
        "answered": len(results),
        "completed": len(results) == QUESTIONS_PER_QUIZ,
        "scoreMessage": SCORE_MESSAGES[score],
    }
    if s["employee"] is None:  # public mode: a generic Christmas quote
        return {**out, "quote": random.choice(QUOTES)}
    emp = _employee(s["employee"])
    return {**out, "employee": {"id": emp["id"], "name": emp["name"]}, "quote": emp["personalizedMessage"]}
