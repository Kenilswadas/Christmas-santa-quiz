import base64
import hashlib
import hmac
import json
import os
import random
import secrets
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
QUESTIONS_PER_QUIZ = int(os.environ.get("QUESTION_COUNT", "15"))  # per game, unless an employee overrides it
LEVELS = ("easy", "medium", "hard")

SCORE_MESSAGES = {
    5: "Brilliant! You made Santa's workshop proud!",
    4: "Wonderful work! Santa's elves are cheering for you!",
    3: "Great effort! You're learning and growing with every question!",
    2: "Nice work! Every question brings new skills your way!",
    1: "A great start! Every expert began with a single step!",
    0: "Every great developer starts somewhere. Keep exploring and learning!",
}

# Stateless sessions: the quiz state travels with the browser as an HMAC-signed token,
# so any server instance (Vercel/serverless included) can continue a quiz. Nothing is stored.
SESSION_TTL = 2 * 60 * 60
SECRET = (os.environ.get("QUIZ_SECRET") or "santa-dev-secret-change-me").encode()


def _sign(data: dict) -> str:
    body = base64.urlsafe_b64encode(json.dumps(data, separators=(",", ":")).encode()).decode().rstrip("=")
    return body + "." + hmac.new(SECRET, body.encode(), hashlib.sha256).hexdigest()


def _get_session(token: str) -> dict:
    try:
        body, sig = token.rsplit(".", 1)
        if not hmac.compare_digest(sig, hmac.new(SECRET, body.encode(), hashlib.sha256).hexdigest()):
            raise ValueError
        s = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
    except Exception:
        raise HTTPException(404, "Quiz session not found or expired")
    if time.time() - s["created"] > SESSION_TTL:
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


def _pick(pool: list[str], count: int) -> list[str]:
    """Pick `count` questions, spread evenly over the levels, ordered easy -> medium -> hard."""
    by_level = {lv: [i for i in pool if BANK[i].get("level", "medium") == lv] for lv in LEVELS}
    for ids in by_level.values():
        random.shuffle(ids)
    picked = []
    for n, lv in enumerate(LEVELS):  # an even share per level (the remainder goes to the earlier levels)
        share = count // len(LEVELS) + (n < count % len(LEVELS))
        picked += by_level[lv][:share]
    leftovers = [i for lv in LEVELS for i in by_level[lv] if i not in picked]
    random.shuffle(leftovers)
    picked += leftovers[: count - len(picked)]  # a level ran short: top up from the others
    return sorted(picked, key=lambda i: LEVELS.index(BANK[i].get("level", "medium")))


@app.get("/api/py/bank")
def bank():
    # For the progress report: only ids and levels, never text or answers
    return {"total": len(BANK), "questions": [{"id": i, "level": q.get("level", "medium")} for i, q in BANK.items()]}


@app.get("/api/py/questions")
def questions(employee: Optional[str] = None, exclude: str = ""):
    # Both modes. Company mode also ties the session to an employee (who may have their own count).
    count = QUESTIONS_PER_QUIZ
    if employee is not None:
        count = int(_employee(employee).get("questionCount", QUESTIONS_PER_QUIZ))
    count = min(count, len(BANK))
    # No repeats: skip every question this device has already seen (sent by the browser);
    # only when too few unseen ones are left does a fresh round over the whole bank begin
    seen = set(exclude.split(","))
    pool = [i for i in BANK if i not in seen]
    if len(pool) < count:
        pool = list(BANK)
    ids = _pick(pool, count)
    return {
        "session": _sign({"employee": employee, "ids": ids, "results": {}, "created": time.time(), "nonce": secrets.token_hex(4)}),
        "total": count,
        "questions": [{"id": i, "q": BANK[i]["q"], "code": BANK[i].get("code"), "options": BANK[i]["options"],
                       "level": BANK[i].get("level", "medium")} for i in ids],
    }


class Answer(BaseModel):
    session: str
    id: str
    choice: str


@app.post("/api/py/answer")
def answer(a: Answer):
    s = _get_session(a.session)
    if a.id not in s["ids"]:
        raise HTTPException(400, "Question is not part of this session")
    # The first answer recorded in the token is final
    if a.id not in s["results"]:
        s["results"][a.id] = BANK[a.id]["answer"] == a.choice
    correct = s["results"][a.id]
    q = BANK[a.id]
    # The correct answer is revealed only once this question has been answered.
    # The updated token (now including this answer) replaces the old one in the browser.
    return {"correct": correct, "answer": q["answer"], "explanation": q["explanation"], "session": _sign(s)}


class Submission(BaseModel):
    session: str
    employee: Optional[str] = None


@app.post("/api/py/submit")
def submit(data: Submission):
    s = _get_session(data.session)
    if data.employee != s["employee"]:
        raise HTTPException(400, "Session belongs to someone else")
    results = s["results"]
    score = sum(results.values())
    total = len(s["ids"])
    out = {
        "score": score,
        "total": total,
        "answered": len(results),
        "completed": len(results) == total,
        "scoreMessage": SCORE_MESSAGES[round(score * 5 / total)],  # messages are written for a 0-5 scale
    }
    if s["employee"] is None:  # public mode: a generic Christmas quote
        return {**out, "quote": random.choice(QUOTES)}
    emp = _employee(s["employee"])
    return {**out, "employee": {"id": emp["id"], "name": emp["name"]}, "quote": emp["personalizedMessage"]}
