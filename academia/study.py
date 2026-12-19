"""Local calendar days and wall-clock intervals shared by timer, mentor and dashboard."""

import time
from datetime import date, datetime, timedelta
from threading import Lock

from flask import Blueprint, abort, request

from .models import PAPERS, Plan, Session, db, fields
from .validation import body, choice, number, string

study = Blueprint("study", __name__)
timer_lock = Lock()


def today():
    return date.today().isoformat()


def day_key(value):
    try:
        return date.fromisoformat(value).isoformat()
    except (ValueError, TypeError):
        abort(400, "Choose a date.")


def generate(day, info):
    available = info["available"]
    sleep = info["sleep"]
    holiday = info["dayType"] == "Holiday"
    if not available or sleep < 4 or info["energy"] == "Exhausted":
        return [], "Rest and recover. No time is carried over."
    if sleep < 6 or info["energy"] == "Low" or (not holiday and info["load"] == "Heavy"):
        minutes, mode = min(20, available), "Light revision"
    elif holiday:
        minutes, mode = min(180, available), "Learn and practise"
    else:
        cap = 60 if info["shift"] == "Night" or info["hours"] >= 10 else 100
        minutes, mode = min(cap, available), "Learn and practise"

    # Rotate ties by date, favouring papers with less logged time in the last week.
    start = date.fromisoformat(day) - timedelta(days=7)
    totals = study_totals(start, date.fromisoformat(day), time.time())
    order = list(PAPERS)
    offset = start.toordinal() % 4
    order = sorted(order[offset:] + order[:offset], key=totals.get)
    blocks = [minutes] if minutes < 60 else [(minutes + 1) // 2, minutes // 2]
    tasks = [
        {"subject": order[i], "minutes": m, "task": mode + " • " + PAPERS[order[i]], "done": False}
        for i, m in enumerate(blocks)
    ]
    if mode == "Light revision":
        reason = "Keep it light today. Review familiar material and stop if tired."
    elif holiday:
        reason = "Holiday plan. Split longer blocks with short breaks."
    elif info["shift"] == "Night":
        reason = "After sleeping, study before your shift. Keep the post-shift window free."
    else:
        reason = "Use your most alert window outside work. Take breaks between blocks."
    return tasks, reason


def plan_data(day):
    plan = db.session.get(Plan, day)
    return fields(plan, "day inputs tasks reason") if plan else None


@study.route("/api/plan", methods=["GET", "POST"])
def planner():
    if request.method == "GET":
        return {"plan": plan_data(day_key(request.args.get("day", today())))}
    data = body()
    day = day_key(data.get("day"))
    info = {
        "available": number(data.get("available"), 0, 1440),
        "hours": number(data.get("hours"), 0, 24),
        "shift": choice(data.get("shift"), ["Day", "Evening", "Night", "Rotating"]),
        "sleep": number(data.get("sleep"), 0, 24),
        "energy": choice(data.get("energy"), ["Exhausted", "Low", "Normal", "High"]),
        "load": choice(data.get("load"), ["Light", "Normal", "Heavy"]),
        "dayType": choice(data.get("dayType"), ["Working day", "Holiday"]),
    }
    if data.get("generate") is True:
        tasks, reason = generate(day, info)
    else:
        raw = data.get("tasks")
        if not isinstance(raw, list) or len(raw) > 2 or any(type(t) != dict for t in raw):
            abort(400, "Choose up to two study blocks.")
        tasks = [
            {
                "subject": choice(t.get("subject"), PAPERS),
                "minutes": number(t.get("minutes"), 1, 1440),
                "task": string(t.get("task"), 200, True),
                "done": t.get("done") is True,
            }
            for t in raw
        ]
        if sum(t["minutes"] for t in tasks) > info["available"]:
            abort(400, "Increase available time or shorten your blocks.")
        reason = "Your custom plan." if tasks else "Rest day. No catch-up required."
        prev = plan_data(day)
        if (
            prev
            and info == prev["inputs"]
            and [dict(t, done=False) for t in tasks] == [dict(t, done=False) for t in prev["tasks"]]
        ):
            reason = prev["reason"]
    db.session.merge(Plan(day=day, inputs=info, tasks=tasks, reason=reason))
    db.session.commit()
    return {"plan": plan_data(day)}


def elapsed(s, now):
    saved = sum(b - a for a, b in s.intervals)
    active = max(0, now - s.running_since) if s.running_since is not None else 0
    return min(s.minutes * 60, saved + active)


def settle(s, now):
    if s.running_since is not None:
        remaining = s.minutes * 60 - elapsed(s, s.running_since)
        end = min(now, s.running_since + remaining)
        s.intervals = [*s.intervals, [s.running_since, max(s.running_since, end)]]
        s.running_since = None
        if elapsed(s, now) >= s.minutes * 60 - 0.001:
            s.ended = end
            s.completed = True


def study_totals(start_day, stop_day, now):
    start, stop = [
        datetime.combine(d, datetime.min.time()).timestamp() for d in (start_day, stop_day)
    ]
    totals = dict.fromkeys(PAPERS, 0)
    for s in Session.query.filter(
        Session.started < stop, db.or_(Session.ended >= start, Session.ended.is_(None))
    ):
        intervals = s.intervals
        if s.running_since is not None:
            remaining = s.minutes * 60 - elapsed(s, s.running_since)
            intervals = intervals + [[s.running_since, min(now, s.running_since + remaining)]]
        totals[s.subject] += sum(max(0, min(b, stop) - max(a, start)) for a, b in intervals)
    return totals


def session_data(s, now):
    return dict(
        **fields(s, "id subject minutes started ended"),
        running=s.running_since is not None,
        seconds=elapsed(s, now),
    )


def timer_state(action=None, data=None):
    with timer_lock:
        now = time.time()
        s = Session.query.filter_by(ended=None).one_or_none()
        if s and elapsed(s, now) >= s.minutes * 60:
            settle(s, now)
            db.session.commit()
            s = None
        if action == "start":
            if s:
                abort(409, "A session is already active.")
            s = Session(
                subject=choice(data.get("subject"), PAPERS),
                minutes=number(data.get("minutes"), 1, 240),
                started=now,
                running_since=now,
                intervals=[],
            )
            db.session.add(s)
        elif action:
            if not s or data.get("id") != s.id:
                abort(409, "Session has changed. Refresh to see the latest state.")
            if action == "resume" and s.running_since is None:
                s.running_since = now
            elif action == "pause" and s.running_since is not None:
                settle(s, now)
            elif action == "end":
                settle(s, now)
                s.ended = s.ended or now
                s = None
            else:
                abort(409, "Invalid timer action.")
        db.session.commit()
        return session_data(s, now) if s else None


@study.route("/api/timer", methods=["POST", "GET"])
def timer():
    if request.method == "GET":
        return {"timer": timer_state()}
    data = body()
    action = choice(data.get("action"), ["start", "pause", "resume", "end"])
    return {"timer": timer_state(action, data)}


def snapshot():
    current = timer_state()
    day = date.today()
    tomorrow = day + timedelta(days=1)
    now = time.time()
    totals = study_totals(day, tomorrow, now)
    plan = plan_data(day.isoformat())
    target = sum(t["minutes"] for t in plan["tasks"]) if plan else 0
    return {
        "timer": current,
        "day": day.isoformat(),
        "plan": plan,
        "target": target,
        "subjects": totals,
        "seconds": sum(totals.values()),
        "completed": Session.query.filter(
            Session.completed.is_(True),
            Session.ended >= datetime.combine(day, datetime.min.time()).timestamp(),
        ).count(),
    }


@study.get("/api/sessions")
def history():
    return {
        "sessions": [
            session_data(s, time.time())
            for s in Session.query.filter(Session.ended.isnot(None)).order_by(Session.id.desc())
        ]
    }
