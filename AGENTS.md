# CMA ACADEMIA

- Keep Phase A single-user, loopback-only and offline after setup. Use one selected local Ollama model. Never auto-pull a model or send student data off-device.
- Use the Flask factory in `academia/__init__.py`. Keep SQLAlchemy records in `models.py`, retrieval in `library.py`, tutor prompts in `coaching.py`, HTTP inference in `ollama.py` and planning/time logic in `study.py`.
- Protect original filenames as metadata only. Treat PDF text, user text and model output as untrusted. Keep chat citations tied to FTS results and PDF page numbers. Preserve tax uncertainty warnings.
- Keep keys, .env, PDFs, logs and instance data out of Git. Never insert sample student activity in the app.
- Install requirements in a virtual environment and run `python -m unittest discover -s tests -v`. Use only synthetic PDFs and mocked model calls in tests. See README for the optional headless check.
- Keep browser assets and their license files local. The UI needs no Node build. Check desktop and mobile flows after UI edits.
