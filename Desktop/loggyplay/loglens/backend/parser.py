import json
from datetime import datetime, timedelta, timezone
from typing import Iterable, Optional


UTC = timezone.utc
EAT = timezone(timedelta(hours=3))
VALID_SEVERITIES = ("info", "warn", "error", "fatal")


def format_timestamp(occurred_at_ms):
    if occurred_at_ms is None:
        return {"utc": None, "eat": None}

    try:
        timestamp = datetime.fromtimestamp(
            float(occurred_at_ms) / 1000,
            tz=UTC,
        )
    except (TypeError, ValueError, OverflowError):
        return {"utc": None, "eat": None}

    return {
        "utc": timestamp.strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z",
        "eat": timestamp.astimezone(EAT).strftime(
            "%Y-%m-%dT%H:%M:%S.%f"
        )[:-3] + "+03:00",
    }


def nested_value(data: dict, *paths):
    for path in paths:
        value = data
        found = True

        for key in path.split("."):
            if not isinstance(value, dict) or key not in value:
                found = False
                break
            value = value[key]

        if found:
            return value

    return None


def numeric_value(data: dict, *paths):
    value = nested_value(data, *paths)

    if isinstance(value, bool):
        return None

    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def parse_jsonl(content):
    if isinstance(content, bytes):
        content = content.decode("utf-8", errors="replace")

    events = []
    skipped_lines = 0
    severity_counts = {severity: 0 for severity in VALID_SEVERITIES}
    timestamps = []
    session_ids = set()

    for raw_line in content.splitlines():
        line = raw_line.strip()

        if not line:
            skipped_lines += 1
            continue

        try:
            event = json.loads(line)
        except json.JSONDecodeError:
            skipped_lines += 1
            continue

        if not isinstance(event, dict):
            skipped_lines += 1
            continue

        severity = str(event.get("severity", "info")).lower()
        if severity not in severity_counts:
            severity = "info"

        severity_counts[severity] += 1

        occurred_at_ms = event.get("occurred_at_ms")
        try:
            occurred_at_ms = float(occurred_at_ms)
        except (TypeError, ValueError):
            occurred_at_ms = None

        if occurred_at_ms is not None:
            timestamps.append(occurred_at_ms)

        session_id = event.get("session_id")
        if session_id not in (None, ""):
            session_ids.add(str(session_id))

        fields = event.get("fields")
        if not isinstance(fields, dict):
            fields = {}

        normalized = dict(event)
        normalized["severity"] = severity
        normalized["occurred_at_ms"] = occurred_at_ms
        normalized["fields"] = fields
        normalized["timestamp"] = format_timestamp(occurred_at_ms)
        events.append(normalized)

    earliest_ms = min(timestamps) if timestamps else None
    latest_ms = max(timestamps) if timestamps else None
    duration_seconds = (
        max(0.0, (latest_ms - earliest_ms) / 1000)
        if earliest_ms is not None and latest_ms is not None
        else 0.0
    )

    summary = {
        "total_events": len(events),
        "skipped_lines": skipped_lines,
        "severity_counts": severity_counts,
        "time_range": {
            "earliest_ms": earliest_ms,
            "latest_ms": latest_ms,
            "earliest": format_timestamp(earliest_ms),
            "latest": format_timestamp(latest_ms),
        },
        "duration_seconds": duration_seconds,
        "session_ids": sorted(session_ids),
    }

    return {
        "events": events,
        "summary": summary,
    }


def filter_events(
    events,
    severity: Optional[str] = None,
    search: Optional[str] = None,
    session_id: Optional[str] = None,
    event_name: Optional[str] = None,
):
    severity = severity.lower() if severity else None
    search = search.strip().lower() if search else None
    session_id = str(session_id) if session_id else None
    event_name = event_name.strip().lower() if event_name else None
    matches = []

    for event in events:
        if severity and str(event.get("severity", "")).lower() != severity:
            continue

        if session_id and str(event.get("session_id", "")) != session_id:
            continue

        if event_name:
            candidate = str(event.get("event", "")).lower()
            if event_name not in candidate:
                continue

        if search:
            searchable = {
                "message": event.get("message", ""),
                "event": event.get("event", ""),
                "fields": event.get("fields", {}),
            }
            searchable_text = json.dumps(
                searchable,
                ensure_ascii=False,
                default=str,
            ).lower()

            if search not in searchable_text:
                continue

        matches.append(event)

    return matches


def extract_health_series(events: Iterable[dict]):
    series = []

    for event in events:
        fields = event.get("fields")
        if not isinstance(fields, dict):
            fields = {}

        occurred_at_ms = event.get("occurred_at_ms")

        point = {
            "timestamp_ms": occurred_at_ms,
            "timestamp": format_timestamp(occurred_at_ms),
            "submitted_fps": numeric_value(
                fields,
                "submitted_fps",
                "encoder_submit.submitted_fps",
            ),
            "target_fps": numeric_value(
                fields,
                "target_fps",
                "encoder_submit.target_fps",
            ),
            "late_slots": numeric_value(
                fields,
                "late_slots",
                "encoder_submit.late_slots",
            ),
            "session_bytes": numeric_value(
                fields,
                "session_bytes",
                "encoder_submit.session_bytes",
            ),
            "ran_secs": numeric_value(
                fields,
                "ran_secs",
                "encoder_submit.ran_secs",
            ),
            "slow_calls": numeric_value(
                fields,
                "encoder_submit.slow_calls",
                "slow_calls",
            ),
        }

        if any(
            point[key] is not None
            for key in (
                "submitted_fps",
                "target_fps",
                "late_slots",
                "session_bytes",
                "ran_secs",
                "slow_calls",
            )
        ):
            series.append(point)

    series.sort(
        key=lambda point: (
            point["timestamp_ms"]
            if point["timestamp_ms"] is not None
            else float("inf")
        )
    )
    return series