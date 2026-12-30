import json

from backend.parser import (
    extract_health_series,
    filter_events,
    format_timestamp,
    parse_jsonl,
)


def test_parse_jsonl_skips_blank_and_invalid_lines():
    content = (
        '{"severity":"info","occurred_at_ms":1000}\n'
        '\n'
        'not valid json\n'
        '{"severity":"error","occurred_at_ms":2000}\n'
    )

    result = parse_jsonl(content)

    assert result["summary"]["total_events"] == 2
    assert result["summary"]["skipped_lines"] == 2
    assert result["summary"]["severity_counts"] == {
        "info": 1,
        "warn": 0,
        "error": 1,
        "fatal": 0,
    }


def test_summary_counts_severities_and_calculates_duration():
    content = "\n".join(
        [
            json.dumps({"severity": "info", "occurred_at_ms": 1000}),
            json.dumps({"severity": "warn", "occurred_at_ms": 4000}),
            json.dumps({"severity": "fatal", "occurred_at_ms": 6000}),
        ]
    )

    summary = parse_jsonl(content)["summary"]

    assert summary["severity_counts"]["info"] == 1
    assert summary["severity_counts"]["warn"] == 1
    assert summary["severity_counts"]["fatal"] == 1
    assert summary["duration_seconds"] == 5


def test_timestamp_includes_utc_and_eat():
    timestamp = format_timestamp(0)

    assert timestamp["utc"] == "1970-01-01T00:00:00.000Z"
    assert timestamp["eat"] == "1970-01-01T03:00:00.000+03:00"


def test_filter_matches_severity_and_case_insensitive_search():
    events = [
        {
            "severity": "warn",
            "message": "Frame submitted late",
            "event": "frame_late",
            "fields": {"late_slots": 2},
            "session_id": "session-a",
        },
        {
            "severity": "info",
            "message": "Session started",
            "event": "session_started",
            "fields": {},
            "session_id": "session-a",
        },
    ]

    matches = filter_events(
        events,
        severity="WARN",
        search="LATE",
    )

    assert len(matches) == 1
    assert matches[0]["event"] == "frame_late"


def test_health_series_handles_missing_optional_metrics():
    events = [
        {
            "occurred_at_ms": 1000,
            "fields": {
                "encoder_submit": {
                    "submitted_fps": 59.5,
                    "slow_calls": 2,
                },
                "session_bytes": 2048,
            },
        },
        {
            "occurred_at_ms": 2000,
            "fields": {},
        },
    ]

    series = extract_health_series(events)

    assert len(series) == 1
    assert series[0]["submitted_fps"] == 59.5
    assert series[0]["slow_calls"] == 2
    assert series[0]["session_bytes"] == 2048
    assert series[0]["target_fps"] is None
    assert series[0]["late_slots"] is None