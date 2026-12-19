"""Decimal study aid. A small arithmetic grammar, with no expression evaluation engine."""

import re
from decimal import Decimal, DecimalException, localcontext

from flask import Blueprint, abort

from .validation import body, string

arithmetic = Blueprint("arithmetic", __name__)


def calculate(text):
    if not text or len(text) > 160 or re.search(r"[^0-9 .()+*/-]", text):
        raise ValueError()
    tokens = iter(re.findall(r"[0-9.]+|[()+*/-]", text))
    token = next(tokens, None)

    def take():
        nonlocal token
        value = token
        token = next(tokens, None)
        return value

    def factor():
        item = take()
        if item == "(":
            value = expression()
            if take() != ")":
                raise ValueError()
            return value
        if item in ("-", "+"):
            return factor() * (-1 if item == "-" else 1)
        if not item or len(item) > 28:
            raise ValueError()
        return Decimal(item)

    def term():
        value = factor()
        while token in ("*", "/"):
            op = take()
            number = factor()
            value = value * number if op == "*" else value / number
        return value

    def expression():
        value = term()
        while token in ("+", "-"):
            op = take()
            number = term()
            value = value + number if op == "+" else value - number
        return value

    with localcontext() as ctx:
        ctx.prec = 28
        try:
            result = expression()
        except DecimalException as exc:
            raise ValueError() from exc
        if token is not None:
            raise ValueError()
        return format(result.normalize(), "f")


@arithmetic.post("/api/calculate")
def calculator():
    try:
        return {"result": calculate(string(body().get("expression"), 160, True))}
    except ValueError:
        abort(400, "Use decimal numbers, parentheses and + - * / only. Avoid division by zero.")
