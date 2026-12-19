"""Small loopback-only HTTP client. No proxy, redirects, pulls or cloud fallback."""

import http.client
import json
from urllib.parse import urlsplit

from flask import current_app


class LocalError(Exception):
    pass


def connection(timeout):
    url = urlsplit(current_app.config["OLLAMA_URL"])
    if (
        url.scheme != "http"
        or url.hostname not in ("localhost", "127.0.0.1", "::1")
        or url.path not in ("", "/")
        or url.username
        or url.query
        or url.fragment
    ):
        raise LocalError("Set OLLAMA_URL to http://localhost:11434 in .env and restart.")
    return http.client.HTTPConnection(url.hostname, url.port or 11434, timeout=timeout)


def installed():
    try:
        conn = connection(3)
        try:
            conn.request("GET", "/api/tags")
            response = conn.getresponse()
            if response.status != 200:
                raise LocalError("Ollama did not return its models. Check the local port.")
            models = json.load(response)["models"]
            names = [
                m["name"]
                for m in models
                if not (
                    m.get("remote_model") or m.get("remote_host") or "cloud" in m["name"].lower()
                )
            ]
            return {
                "online": True,
                "models": names,
                "error": ""
                if names
                else "No local model found. Run ollama pull qwen2.5:1.5b in Terminal, then refresh.",
            }
        finally:
            conn.close()
    except LocalError as exc:
        message = str(exc)
    except (OSError, http.client.HTTPException, ValueError, KeyError, TypeError, AttributeError):
        message = "Ollama is unavailable. Start the Ollama app or run ollama serve, then refresh."
    return {"online": False, "models": [], "error": message}


def stream(model, messages, context, length):
    payload = {
        "model": model,
        "messages": messages,
        "stream": True,
        "keep_alive": 0,
        "options": {"num_ctx": context, "num_predict": length, "temperature": 0.2},
    }
    conn = connection(240)
    try:
        conn.request(
            "POST", "/api/chat", json.dumps(payload).encode(), {"Content-Type": "application/json"}
        )
        response = conn.getresponse()
        if response.status != 200:
            raise LocalError("Ollama could not start this model. Check memory and model selection.")
        for line in response:
            if not line.strip():
                continue
            item = json.loads(line)
            if item.get("error"):
                raise LocalError("Ollama stopped. Try a smaller model or shorter context.")
            delta = item.get("message", {}).get("content", "")
            if not isinstance(delta, str):
                raise TypeError()
            if delta:
                yield delta
            if item.get("done") is True:
                if item.get("done_reason") == "length":
                    yield "\n\n*Response length reached. Ask to continue.*"
                return
        raise LocalError("Ollama disconnected before completing the reply. Please retry.")
    except (OSError, http.client.HTTPException, ValueError, TypeError, AttributeError) as exc:
        raise LocalError("Ollama stream interrupted. Check Ollama and try again.") from exc
    finally:
        conn.close()
