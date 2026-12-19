# CMA ACADEMIA

Personal, local-first coaching for ICMAI CMA Intermediate, Syllabus 2022, Group I, June 2027. Phase A includes five AI tutors, an adaptive planner, a study timer, a searchable PDF library and a dashboard. Designed for a first attempt with postal coaching and variable shifts.

There is no subscription, API key, billing system or application message quota. Internet is required for the initial Python, dependency, Ollama and model downloads. Once installed, the app uses only local files, SQLite and loopback HTTP. Planning, timing, search, profile editing and reading existing chats work without Ollama.

## Windows 11 setup

1. Install **64-bit Python 3.12** from [python.org](https://www.python.org/downloads/windows/). Select **Add python.exe to PATH**. Keep the Python launcher enabled.
2. Extract the project ZIP into a writable local folder such as `C:\Users\yourname\CMA-Academia`. Avoid cloud-synced folders. Open the folder containing `app.py`.
3. Double-click **setup.bat** while online. It creates a virtual environment, installs dependencies, copies .env.example into .env if missing and initializes SQLite with FTS5. It is safe to rerun.
4. Double-click **start.bat**. Keep that terminal window open. If your browser does not open, visit [127.0.0.1:5050](http://127.0.0.1:5050). Press Ctrl+C in the terminal to stop the app.
5. In **Settings**, enter your name, target, study preferences, normal available minutes, language, work pattern, progress and any academic notes you approve for sharing across tutors. Save settings.

### Enable local tutoring

1. Install [Ollama for Windows](https://ollama.com/download/windows) and launch it. For local-only use, disable Ollama cloud features in its settings or set the Windows user environment variable `OLLAMA_NO_CLOUD=1` and fully restart Ollama.
2. Open Windows Terminal. Run `ollama list` to see local models. If you need a model, explicitly download **one**. For an 8 GB CPU laptop start with the small default quantized build of [Qwen2.5 1.5B](https://ollama.com/library/qwen2.5:1.5b) using `ollama pull qwen2.5:1.5b`. For less memory try `ollama pull qwen2.5:0.5b` instead. The smaller model has more limited reasoning. Check available disk space and model terms before downloading. The application never pulls models itself.
3. Run `ollama list` again. In **Settings → Local AI**, click **Refresh**, select your installed model and click **Save settings**. A green status dot with **Local AI ready** means discovery succeeded. In a new chat ask a short question to verify actual streaming inference. Disconnect from the internet and repeat to check offline use.
4. All five AI profiles use this one model. The server serializes inference and requests unload after each answer to conserve RAM. Reloading can slow the first tokens. No GPU is required. Other programs can still load models independently.

Optional .env values are `OLLAMA_URL` (default `http://localhost:11434`, local HTTP only), `PORT` (5050) and `OLLAMA_MODEL` (initial profile only). Restart after configuration changes. Settings persist in SQLite. No OpenAI setup is required.

## Import the nine official PDFs

Use **Document library**. Set the subject and type, choose the original PDF, then click **Import**. Repeat once per file. Import only trusted, unlocked, searchable PDFs, up to 128 MB including request overhead and 4,000 pages each.

| Paper | First file | Other files |
| --- | --- | --- |
| 5 · BLE | Syllabus | Study material |
| 6 · FA | Syllabus | Study material |
| 7 · DITX | Syllabus | Direct Taxation, then Indirect Taxation as separate imports |
| 8 · CA | Syllabus | Study material |

Confirm nine entries and check the indexed page counts. Search a distinctive phrase from each book. The search uses weighted keyword matching and English word stemming. Tables and formulas may extract imperfectly. Blank pages are skipped while PDF page positions are preserved. Scans require local OCR before upload. Use the circular arrow to rebuild an index or the trash button to remove the local copy and its index. Re-import to change a classification.

## Studying

- Select **New conversation** or a tutor card. The mentor can retrieve across papers. The other AI tutors search only their paper. Each chat stores its own messages. Only a bounded recent history and excerpts of saved profile data, today's plan and PDF text enter the model context. Ask for one concept, an example or a hint, then try the problem and submit your working. Enter sends and Shift+Enter adds a line.
- Expand **Reference excerpts** to compare the answer with the actual text supplied, filename and one-based **PDF page**. Printed page numbers may differ. Retrieval is not proof that every statement is supported. The app does not authenticate uploaded materials. Check facts and calculations independently. A small local model can hallucinate, miss context, misunderstand Tamil or follow misleading text. Verify June 2027 tax amendments and applicability with current ICMAI guidance. The calculator beside the message box performs decimal arithmetic locally.
- **Study planner** defaults to a working day. Choose a date, report office hours as a duration, shift, sleep, workload, energy, available minutes and holiday status. Generate to save a plan, or add/edit up to two blocks and save. Remove both and save for rest. Regeneration replaces that date's checks. Plans prioritize less-studied papers from the preceding seven days. Check off completed work in the planner and save, or check it directly on the dashboard.
- **Study timer** tracks running intervals, excludes pauses and caps time at the chosen duration. Pause when leaving or putting the laptop to sleep. An unpaused timer keeps counting across reloads or closure until its preset end. Early stops count toward time, full sessions toward completed sessions. Local midnight splits time across days. Time measures practice, not mastery.
- Keep the page open for break and daily target reminders. Browser notifications are opt-in. Windows Focus settings, background throttling or sleep may delay them. No closed-app reminders are provided.

## Troubleshooting and privacy

- **Ollama offline** — open Ollama, or run `ollama serve` if no instance is running. Check `http://localhost:11434/api/tags` in a browser and refresh Settings. Confirm a local model is installed. Cloud-labelled and remote model entries are excluded.
- **Slow or out of memory** — close other apps, run `ollama ps` to check for unrelated models, select a smaller quantized model and try 2,048 context and 256 response tokens. Use shorter questions. Output must fit within one third of the context. Interrupted replies are not saved as finished conversations.
- **Setup errors** — use a writable folder, check internet access, verify `py -3.12 --version` and rerun setup. For missing FTS5 use standard Windows Python from python.org. If port 5050 is occupied, change PORT in .env and restart.
- **Storage** — `instance/academia.sqlite3` holds the profile, chats, excerpt snapshots, plans, times and index. `instance/uploads/` holds renamed PDF copies. Deleting a document leaves earlier chat excerpts intact. Ollama manages its own model files. Theme and reminder preferences stay in browser storage.
- The app is for one trusted Windows user. It has no password or application-level encryption. Protect your Windows account and local files. Keep both services on loopback. Never expose them through a tunnel or public deployment. Avoid uploading untrusted files. Never commit .env, databases or PDFs.

## Development and checks

From the project root with the virtual environment active, run `python -m pip install -r requirements.txt`, then `python app.py`. Run `python -m unittest discover -s tests -v` for isolated database, synthetic PDF and mocked HTTP tests. For the optional browser workflow install Playwright in a development environment, run `python -m playwright install chromium` and then `python -m tests.browser_check`. It starts temporary loopback servers and uses synthetic data only. Real Windows setup, hardware performance, model quality and official PDF extraction need a local check.

Source lives in `academia/` with the Flask factory, SQLAlchemy models, coaching, arithmetic, Ollama client, study and library modules. The template and static assets need no build step. Dependency versions and licenses for bundled browser resources are in `academia/static/vendor/`. See AGENTS.md for maintenance guidance.
