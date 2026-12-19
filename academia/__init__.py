import os
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, abort, render_template, request
from werkzeug.exceptions import HTTPException

from . import library, ollama
from .arithmetic import arithmetic
from .coaching import coaching, conversations
from .models import PAPERS, TUTORS, Student, db, profile
from .study import snapshot, study
from .validation import body, choice, number, string


def create_app(config=None, instance_path=None):
    load_dotenv(Path(__file__).resolve().parent.parent / ".env")
    app = Flask(__name__, instance_path=instance_path)
    app.config.update(
        SQLALCHEMY_DATABASE_URI="sqlite:///academia.sqlite3",
        SQLALCHEMY_ENGINE_OPTIONS={"connect_args": {"timeout": 45}},
        TRUSTED_HOSTS=["localhost", "127.0.0.1", "[::1]"],
        MAX_CONTENT_LENGTH=128 * 1024 * 1024,
        OLLAMA_URL=os.getenv("OLLAMA_URL", "http://localhost:11434"),
    )
    app.config.update(config or {})
    db.init_app(app)
    with app.app_context():
        library.folder().mkdir(parents=True, exist_ok=True)
        db.create_all()
        library.init_index()
        if db.session.get(Student, 1) is None:
            db.session.add(
                Student(
                    id=1,
                    data={
                        "name": "Scholar",
                        "exam": "June 2027",
                        "subjects": PAPERS,
                        "language": "Simple English",
                        "preferences": "One concept at a time, with practice questions.",
                        "schedule": "Full-time, rotational and night shifts",
                        "available": 60,
                        "progress": "",
                        "notes": "",
                        "model": os.getenv("OLLAMA_MODEL", ""),
                        "context": 4096,
                        "length": 512,
                    },
                )
            )
            db.session.commit()

    app.register_blueprint(study)
    app.register_blueprint(arithmetic)
    app.register_blueprint(library.library)
    app.register_blueprint(coaching)

    @app.before_request
    def protect():
        if request.method not in ("GET", "HEAD", "OPTIONS") and (
            request.headers.get("X-Academia") != "local"
            or request.headers.get("Origin", request.host_url.rstrip("/"))
            != request.host_url.rstrip("/")
        ):
            abort(403, "Use the local application to make changes.")

    @app.after_request
    def headers(response):
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
            "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
        )
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        if request.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.errorhandler(HTTPException)
    def error(exc):
        return {
            "error": "Upload limit is 128 MB." if exc.code == 413 else exc.description
        }, exc.code

    @app.get("/")
    def home():
        return render_template("index.html")

    @app.get("/api/state")
    def state():
        return dict(
            **snapshot(),
            profile=profile(),
            tutors=TUTORS,
            chats=conversations(),
            documents=library.documents(),
        )

    @app.get("/api/ollama")
    def status():
        return ollama.installed()

    @app.post("/api/profile")
    def update():
        data = body()
        changes = {}
        for key, limit in {
            "name": 40,
            "exam": 40,
            "schedule": 300,
            "preferences": 500,
            "notes": 2000,
            "progress": 1000,
            "model": 180,
        }.items():
            if key in data:
                changes[key] = string(data[key], limit, key in ("exam", "name"))
        if "language" in data:
            changes["language"] = choice(data["language"], ["Simple English", "Tamil", "Tanglish"])
        for key, low, high in [
            ("context", 2048, 8192),
            ("length", 64, 2048),
            ("available", 0, 1440),
        ]:
            if key in data:
                changes[key] = number(data[key], low, high)
        row = db.session.get(Student, 1)
        updated = {**row.data, **changes}
        if updated["length"] > updated["context"] // 3:
            abort(400, "Use a response length up to one third of the context.")
        if (
            updated["model"]
            and updated["model"] != row.data["model"]
            and updated["model"] not in ollama.installed()["models"]
        ):
            abort(400, "Select a model installed locally in Ollama.")
        row.data = updated
        db.session.commit()
        return {"profile": updated}

    return app
