"""Only generated paths touch the filesystem. Original names are citation metadata."""

import re
import uuid
from pathlib import Path
from threading import Lock

import pymupdf
from flask import Blueprint, abort, current_app, request
from sqlalchemy import text

from .models import PAPERS, Document, db, fields
from .validation import choice, string

library = Blueprint("library", __name__)
pdf_lock = Lock()  # PyMuPDF cannot safely process concurrent documents in threads.
KINDS = ["Syllabus", "Study material", "Direct Taxation", "Indirect Taxation"]
STOP = {
    "a",
    "an",
    "and",
    "are",
    "as",
    "at",
    "be",
    "by",
    "can",
    "could",
    "do",
    "does",
    "explain",
    "for",
    "from",
    "give",
    "help",
    "how",
    "i",
    "in",
    "is",
    "it",
    "me",
    "my",
    "of",
    "on",
    "or",
    "please",
    "show",
    "teach",
    "that",
    "the",
    "this",
    "to",
    "what",
    "when",
    "where",
    "which",
    "why",
    "with",
    "would",
    "you",
    "about",
    "example",
    "tell",
    "using",
    "solve",
    "understand",
}


def init_index():
    db.session.execute(
        text("""CREATE VIRTUAL TABLE IF NOT EXISTS pages USING fts5(
        content, doc UNINDEXED, page UNINDEXED, tokenize='porter unicode61')""")
    )
    db.session.commit()


def folder():
    return Path(current_app.instance_path) / "uploads"


def documents():
    return [
        fields(d, "id name subject kind pages indexed")
        for d in Document.query.order_by(Document.id.desc())
    ]


def search(query, subject=None, limit=20):
    words = list(
        dict.fromkeys(w for w in re.findall(r"\w+", query.lower()) if w not in STOP and len(w) > 1)
    )[:16]
    if not words:
        return []
    match = " OR ".join(f'"{w}"' for w in words)
    rows = db.session.execute(
        text("""
        SELECT d.name, d.subject, d.kind, pages.page,
               snippet(pages.pages, 0, '', '', ' … ', 58) AS excerpt
        FROM pages JOIN document d ON d.id=pages.doc
        WHERE pages.pages MATCH :q AND (:subject IS NULL OR d.subject=:subject)
        ORDER BY bm25(pages.pages) LIMIT :n"""),
        {"q": match, "subject": subject, "n": limit},
    )
    return [dict(r) for r in rows.mappings()]


def discard_index(doc):
    db.session.execute(text("DELETE FROM pages WHERE doc=:id"), {"id": doc.id})


def index(doc):
    path = folder() / doc.path
    with path.open("rb") as f:
        if not re.match(rb"%PDF-\d\.\d", f.read(8)):
            abort(400, "This file has no valid PDF header.")
        f.seek(max(0, path.stat().st_size - 2048))
        if not f.read().rstrip().endswith(b"%%EOF"):
            abort(400, "The PDF is incomplete or has trailing data.")
    try:
        with pymupdf.open(path) as pdf:
            if not pdf.is_pdf or pdf.needs_pass or not 1 <= len(pdf) <= 4000:
                abort(400, "Use an unlocked PDF of 1 to 4,000 pages.")
            if pdf.embfile_count() or pdf.pdf_catalog() < 1:
                abort(400, "PDF attachments are unsupported.")
            discard_index(doc)
            doc.pages, doc.indexed = len(pdf), 0
            for page in pdf:
                content = page.get_text("text", sort=True).replace("\x00", " ").strip()
                if not content:
                    continue
                db.session.execute(
                    text("INSERT INTO pages VALUES(:content,:id,:page)"),
                    {"content": content, "id": doc.id, "page": page.number + 1},
                )
                doc.indexed += 1
            if not doc.indexed:
                abort(400, "No searchable text. Use a text PDF or run OCR locally first.")
    except (RuntimeError, ValueError, pymupdf.FileDataError, IndexError):
        abort(400, "Could not read this PDF. Check for damage or encryption.")


@library.get("/api/search")
def find():
    subject = request.args.get("subject")
    return {
        "results": search(
            string(request.args.get("q"), 500, True), choice(subject, PAPERS) if subject else None
        )
    }


@library.post("/api/documents")
def upload():
    file = request.files.get("pdf")
    name = string(file.filename if file else "", 220, True)
    if (
        not name.lower().endswith(".pdf")
        or re.search(r'[\\/:*?"<>|\x00-\x1f\u202a-\u202e]', name)
        or name.startswith(".")
        or file.mimetype not in ("application/pdf", "application/octet-stream", "application/x-pdf")
    ):
        abort(400, "Choose a PDF with a plain filename and no path.")
    subject = choice(request.form.get("subject"), PAPERS)
    kind = choice(request.form.get("kind"), KINDS if subject == "DITX" else KINDS[:2])
    doc = Document(name=name, subject=subject, kind=kind, path=uuid.uuid4().hex + ".pdf")
    path = folder() / doc.path
    with pdf_lock:
        if Document.query.filter_by(name=name, subject=subject).first():
            abort(409, "Already imported for this paper. Re-index or delete it first.")
        try:
            file.save(path)
            db.session.add(doc)
            db.session.flush()
            index(doc)
            db.session.commit()
        except Exception:
            db.session.rollback()
            path.unlink(missing_ok=True)
            raise
    return {"documents": documents()}, 201


@library.route("/api/documents/<int:key>", methods=["POST", "DELETE"])
def change(key):
    with pdf_lock:
        doc = db.get_or_404(Document, key)
        path = folder() / doc.path
        if request.method == "DELETE":
            discard_index(doc)
            db.session.delete(doc)
            db.session.commit()
            path.unlink(missing_ok=True)
        else:
            if not path.is_file():
                abort(404, "PDF missing. Delete this record and import the file again.")
            index(doc)
            db.session.commit()
    return {"documents": documents()}
