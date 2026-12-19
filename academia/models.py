from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()

PAPERS = {
    "BLE": "Business Laws and Ethics",
    "FA": "Financial Accounting",
    "DITX": "Direct and Indirect Taxation",
    "CA": "Cost Accounting",
}
TUTORS = {"mentor": "Chief Academic Mentor", **PAPERS}


class Student(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    data = db.Column(db.JSON, nullable=False)


class Conversation(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    tutor = db.Column(db.String, nullable=False)
    title = db.Column(db.String, default="New conversation")
    updated = db.Column(db.Float, nullable=False)


class Message(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    chat = db.Column(db.Integer, db.ForeignKey("conversation.id"), index=True)
    role = db.Column(db.String, nullable=False)
    content = db.Column(db.Text, nullable=False)
    sources = db.Column(db.JSON, default=list)
    warning = db.Column(db.Text, default="")


class Document(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String, nullable=False)
    subject = db.Column(db.String, nullable=False)
    kind = db.Column(db.String, nullable=False)
    path = db.Column(db.String, unique=True, nullable=False)
    pages = db.Column(db.Integer)
    indexed = db.Column(db.Integer)


class Plan(db.Model):
    day = db.Column(db.String, primary_key=True)
    inputs = db.Column(db.JSON, nullable=False)
    tasks = db.Column(db.JSON, nullable=False)
    reason = db.Column(db.Text)


class Session(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    subject = db.Column(db.String, nullable=False)
    minutes = db.Column(db.Integer, nullable=False)
    started = db.Column(db.Float, nullable=False)
    running_since = db.Column(db.Float)
    intervals = db.Column(db.JSON, default=list)
    ended = db.Column(db.Float, index=True)
    completed = db.Column(db.Boolean, default=False, nullable=False)


def fields(row, names):
    return {k: getattr(row, k) for k in names.split()}


def profile():
    return db.session.get(Student, 1).data
