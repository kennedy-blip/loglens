# Project Prompt: LogLens — Local-First JSONL Log Analyzer & Health Dashboard

Build a lightweight, offline-first web application called **LogLens** that parses, filters, and visualizes structured `.jsonl` (JSON Lines) diagnostic log files—specifically tailored for analyzing application and encoder health logs (such as `kernel-log.jsonl` and `app-log.jsonl`).

## 1. Tech Stack & Constraints
- **Backend:** Python 3.10+ with **FastAPI** and **Uvicorn** (keep dependencies minimal: `fastapi`, `uvicorn`, `python-multipart`, `pytest`).
- **Frontend:** Pure **HTML5, CSS3, and Vanilla JavaScript** (no React/Node build step, no external CDNs required so it works fully offline).
- **UI Style:** Clean dark-mode dashboard with subtle Glassmorphism cards, high-contrast status badges (`INFO`, `WARN`, `ERROR`, `FATAL`), and responsive layout.
- **Privacy:** Everything runs locally (`127.0.0.1`). Uploaded logs are parsed in memory and never sent to any external server.

## 2. Folder Structure
Create the following project layout:
```text
loglens/
├── backend/
│   ├── main.py          # FastAPI app, API routes, and static file serving
│   ├── parser.py        # Streaming JSONL parser, filtering, and metrics extraction
│   └── requirements.txt # Python dependencies
├── frontend/
│   ├── index.html       # Dashboard layout, drag-and-drop zone, filter bar, table
│   ├── styles.css       # Dark-mode theme, badges, responsive grid, expandable rows
│   └── app.js           # Upload handler, API calls, table rendering, Canvas charts
├── tests/
│   └── test_parser.py   # pytest unit tests using synthetic log entries
├── sample_data/
│   └── sample_log.jsonl # Safe, anonymized fake log entries for testing
├── .gitignore           # Ignore real *.jsonl, logs/, .venv/, __pycache__/
└── README.md            # Setup, usage, API reference, and screenshot placeholder

3. Core Features & Data Schema
Support standard structured JSONL events with fields such as:

seq, occurred_at_ms, monotonic_ms, severity (info, warn, error, fatal), source, event, message, session_id, outcome, and fields (nested JSON object).

Gracefully handle malformed or empty lines without crashing (track skipped_lines).

Backend (backend/parser.py & backend/main.py)
Streaming Parser (parser.py):

Read .jsonl content line by line, skipping blank or invalid JSON lines.

Return summary statistics:

total_events, skipped_lines

severity_counts (info, warn, error, fatal)

time_range (earliest and latest occurred_at_ms formatted in both UTC and local time / Africa/Nairobi UTC+3)

duration_seconds

session_ids (unique sessions found)

Extract time-series health metrics from nested fields when present (e.g., submitted_fps, target_fps, late_slots, session_bytes, ran_secs, encoder_submit.slow_calls).

Support filtering by severity, session_id, event, and case-insensitive substring search across message, event, and fields.

FastAPI Endpoints (main.py):

POST /api/upload — Accepts a .jsonl file upload, parses it into an in-memory store, and returns the summary stats.

GET /api/events — Accepts optional query parameters (severity, search, session_id, limit, offset) and returns matching log rows.

GET /api/health-series — Returns normalized time-series arrays for charting (timestamps, submitted_fps, session_bytes, late_slots).

GET /api/export — Downloads the currently filtered events as a clean .csv or .json file.

Mount frontend/ as static files at / so the entire app runs from a single command.

Frontend (frontend/)
Upload Zone: Drag-and-drop or file picker for .jsonl files, plus a "Load Sample Log" button.

Summary Cards: Display Total Events, Warnings/Errors, Session Duration (UTC + EAT range), and Average FPS (when encoder data exists).

Interactive Filter Bar: Search input, clickable severity toggle pills (INFO, WARN, ERROR, FATAL), session dropdown, and Export CSV button.

Canvas Charts: Pure HTML5 <canvas> line charts plotting submitted_fps vs target_fps and session_bytes growth over time (with hover tooltips).

Expandable Event Table: Paginated table showing timestamp (UTC & EAT), severity badge, source, event name, and message. Clicking any row expands a formatted, syntax-highlighted JSON view of fields.

4. Automated Tests (tests/test_parser.py)
Write pytest unit tests covering:

Parsing valid JSONL lines alongside corrupted/empty lines.

Accurate severity counting and duration calculation.

UTC to EAT (UTC+3) timestamp conversion.

Filtering by severity and keyword search.

Extracting nested health-series metrics cleanly when optional fields are missing.

5. Deliverables & Instructions
Output complete, runnable code for every file listed above—no placeholders or # TODO stubs.

Include exact terminal commands to create a virtual environment, install dependencies, run pytest, and launch the FastAPI server (uvicorn backend.main:app --reload).

Keep code modular, clearly commented, and easy to extend.


### Quick Tip for Using This in VS Code
Save the prompt inside a new `loglens` folder as `PROJECT_SPEC.md`, then work through it one file at a time (`parser.py` → `main.py` → `frontend/` → `test_parser.py`). Testing and committing each file individually from the VS Code terminal keeps your build clean and makes your GitHub history look like a real step-by-step engineering workflow.