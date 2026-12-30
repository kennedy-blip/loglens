# LogLens

LogLens is a local-first dashboard for uploading, filtering, and inspecting JSONL diagnostic logs. Log files are processed by the local FastAPI server and are not sent to an external service.

## Requirements

- Python 3.10 or newer
- Windows PowerShell, macOS Terminal, or Linux shell

## Setup on Windows

From the project directory:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r backend\requirements.txt
```

If PowerShell prevents environment activation, run this in the current terminal and try activation again:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\.venv\Scripts\Activate.ps1
```

## Run

From the project directory, with the virtual environment active:

```powershell
python -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

Open <http://127.0.0.1:8000/> in your browser. The interactive API reference is at <http://127.0.0.1:8000/docs>.

Stop the server with `Ctrl+C`.

## Use the dashboard

- Select a `.jsonl` file or drag it into the upload area.
- Click **Load sample log** to try the included synthetic sample.
- Search events, filter by severity or session, and expand a row to inspect its fields.
- Use the export buttons to download the currently filtered events as CSV or JSON.

## Run tests

With the virtual environment active:

```powershell
python -m pytest -q
```

## API reference

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/upload` | Parse an uploaded `.jsonl` file and return summary statistics. |
| `GET` | `/api/sample` | Return the bundled synthetic sample log. |
| `GET` | `/api/events` | Return events; supports `severity`, `search`, `session_id`, `event`, `limit`, and `offset`. |
| `GET` | `/api/health-series` | Return health metrics; supports `severity`, `search`, and `session_id`. |
| `GET` | `/api/export` | Download filtered events; supports `format=csv` or `format=json` and the event filters. |

The server listens on `127.0.0.1` when started using the command above.

## Screenshot

Add a dashboard screenshot here when available.