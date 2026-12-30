import csv
import io
import json
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from .parser import extract_health_series, filter_events, parse_jsonl


BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"

app = FastAPI(
    title="LogLens",
    description="Local-first JSONL log analyzer",
)

EVENT_STORE = {
    "events": [],
    "summary": {
        "total_events": 0,
        "skipped_lines": 0,
        "severity_counts": {
            "info": 0,
            "warn": 0,
            "error": 0,
            "fatal": 0,
        },
        "time_range": {
            "earliest_ms": None,
            "latest_ms": None,
            "earliest": {"utc": None, "eat": None},
            "latest": {"utc": None, "eat": None},
        },
        "duration_seconds": 0.0,
        "session_ids": [],
    },
}


@app.post("/api/upload")
async def upload_log(file: UploadFile = File(...)):
    if not file.filename.lower().endswith(".jsonl"):
        raise HTTPException(
            status_code=400,
            detail="Please upload a .jsonl file.",
        )

    content = await file.read()

    if not content:
        raise HTTPException(
            status_code=400,
            detail="The uploaded file is empty.",
        )

    parsed = parse_jsonl(content)
    EVENT_STORE["events"] = parsed["events"]
    EVENT_STORE["summary"] = parsed["summary"]

    return {
        "filename": file.filename,
        "summary": EVENT_STORE["summary"],
    }


@app.get("/api/events")
def get_events(
    severity: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    session_id: Optional[str] = Query(default=None),
    event: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=5000),
    offset: int = Query(default=0, ge=0),
):
    matches = filter_events(
        EVENT_STORE["events"],
        severity=severity,
        search=search,
        session_id=session_id,
        event_name=event,
    )

    return {
        "events": matches[offset:offset + limit],
        "total": len(matches),
        "limit": limit,
        "offset": offset,
    }


@app.get("/api/health-series")
def get_health_series(
    severity: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    session_id: Optional[str] = Query(default=None),
):
    matches = filter_events(
        EVENT_STORE["events"],
        severity=severity,
        search=search,
        session_id=session_id,
    )

    return {
        "series": extract_health_series(matches),
    }


@app.get("/api/sample")
def get_sample_log():
    sample_path = BASE_DIR / "sample_data" / "sample_log.jsonl"
    return FileResponse(
        path=sample_path,
        media_type="application/x-ndjson",
    )


@app.get("/api/export")
def export_events(
    format: str = Query(default="csv", alias="format"),
    severity: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    session_id: Optional[str] = Query(default=None),
    event: Optional[str] = Query(default=None),
):
    matches = filter_events(
        EVENT_STORE["events"],
        severity=severity,
        search=search,
        session_id=session_id,
        event_name=event,
    )

    output_format = format.lower()

    if output_format == "json":
        return JSONResponse(
            content=matches,
            headers={
                "Content-Disposition": 'attachment; filename="loglens-events.json"',
            },
        )

    if output_format != "csv":
        raise HTTPException(
            status_code=400,
            detail="Unsupported export format. Use csv or json.",
        )

    fieldnames = [
        "seq",
        "occurred_at_ms",
        "utc",
        "eat",
        "monotonic_ms",
        "severity",
        "source",
        "event",
        "message",
        "session_id",
        "outcome",
        "fields",
    ]

    stream = io.StringIO()
    writer = csv.DictWriter(stream, fieldnames=fieldnames)
    writer.writeheader()

    for event_row in matches:
        timestamp = event_row.get("timestamp") or {}
        row = {
            "seq": event_row.get("seq"),
            "occurred_at_ms": event_row.get("occurred_at_ms"),
            "utc": timestamp.get("utc"),
            "eat": timestamp.get("eat"),
            "monotonic_ms": event_row.get("monotonic_ms"),
            "severity": event_row.get("severity"),
            "source": event_row.get("source"),
            "event": event_row.get("event"),
            "message": event_row.get("message"),
            "session_id": event_row.get("session_id"),
            "outcome": event_row.get("outcome"),
            "fields": json.dumps(
                event_row.get("fields", {}),
                ensure_ascii=False,
                sort_keys=True,
            ),
        }
        writer.writerow(row)

    return Response(
        content=stream.getvalue(),
        media_type="text/csv",
        headers={
            "Content-Disposition": 'attachment; filename="loglens-events.csv"',
        },
    )


if FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")