from flask import abort, request


def body():
    obj = request.get_json()
    if not isinstance(obj, dict):
        abort(400, "Expected a JSON object.")
    return obj


def choice(value, allowed):
    if not isinstance(value, str) or value not in allowed:
        abort(400, "Choose a valid option.")
    return value


def number(value, low, high):
    if type(value) is not int or not low <= value <= high:
        abort(400, f"Enter a whole number between {low} and {high}.")
    return value


def string(value, limit=1000, required=False):
    if (
        not isinstance(value, str)
        or len(value) > limit
        or (required and not value.strip())
        or "\x00" in value
    ):
        abort(400, f"Check the text field (maximum {limit} characters).")
    return value.strip()
