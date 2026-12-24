"""SQLite database management for history and settings."""
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from backend.config import (
    DB_PATH,
    DEFAULT_MAX_CONCURRENT_JOBS,
    DEFAULT_MAX_FILE_SIZE_MB,
    DEFAULT_TEMP_RETENTION_HOURS,
    OUTPUT_DIR,
)


@contextmanager
def get_connection():
    """Yield a SQLite connection with row_factory set to sqlite3.Row."""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db() -> None:
    """Create tables if they do not exist and seed default settings."""
    with get_connection() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                original_name TEXT NOT NULL,
                source_format TEXT NOT NULL,
                target_format TEXT NOT NULL,
                created_at TEXT NOT NULL,
                original_size INTEGER NOT NULL,
                output_size INTEGER,
                status TEXT NOT NULL,
                duration_ms INTEGER,
                error_message TEXT
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            )
            """
        )
        defaults = {
            "theme": "light",
            "default_output_dir": str(OUTPUT_DIR),
            "max_file_size_mb": str(DEFAULT_MAX_FILE_SIZE_MB),
            "max_concurrent_jobs": str(DEFAULT_MAX_CONCURRENT_JOBS),
            "temp_retention_hours": str(DEFAULT_TEMP_RETENTION_HOURS),
        }
        for key, val in defaults.items():
            conn.execute(
                "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
                (key, val),
            )


def add_history_entry(
    original_name: str,
    source_format: str,
    target_format: str,
    original_size: int,
    output_size: Optional[int],
    status: str,
    duration_ms: Optional[int],
    error_message: Optional[str] = None,
) -> int:
    """Insert a conversion history record (without storing document content)."""
    now = datetime.now(timezone.utc).isoformat()
    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO history (
                original_name, source_format, target_format, created_at,
                original_size, output_size, status, duration_ms, error_message
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                original_name,
                source_format,
                target_format,
                now,
                original_size,
                output_size,
                status,
                duration_ms,
                error_message,
            ),
        )
        return int(cursor.lastrowid)


def list_history(
    search: Optional[str] = None,
    source_format: Optional[str] = None,
    target_format: Optional[str] = None,
    status: Optional[str] = None,
    limit: int = 100,
    offset: int = 0,
) -> List[Dict[str, Any]]:
    """Query history entries with optional search and format filters."""
    query = "SELECT * FROM history WHERE 1=1"
    params: List[Any] = []
    if search:
        query += " AND original_name LIKE ?"
        params.append(f"%{search}%")
    if source_format:
        query += " AND LOWER(source_format) = LOWER(?)"
        params.append(source_format)
    if target_format:
        query += " AND LOWER(target_format) = LOWER(?)"
        params.append(target_format)
    if status:
        query += " AND LOWER(status) = LOWER(?)"
        params.append(status)

    query += " ORDER BY id DESC LIMIT ? OFFSET ?"
    params.extend([limit, offset])

    with get_connection() as conn:
        rows = conn.execute(query, params).fetchall()
        return [dict(row) for row in rows]


def delete_history_entry(entry_id: int) -> bool:
    """Delete a single history entry by ID."""
    with get_connection() as conn:
        cursor = conn.execute("DELETE FROM history WHERE id = ?", (entry_id,))
        return cursor.rowcount > 0


def clear_history() -> int:
    """Delete all history entries."""
    with get_connection() as conn:
        cursor = conn.execute("DELETE FROM history")
        return cursor.rowcount


def get_history_stats() -> Dict[str, Any]:
    """Compute local conversion statistics and recent entries."""
    with get_connection() as conn:
        totals = conn.execute(
            """
            SELECT
                COUNT(*) as total,
                SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as success,
                SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed,
                COALESCE(SUM(original_size), 0) as total_bytes
            FROM history
            """
        ).fetchone()

        top_formats = conn.execute(
            """
            SELECT source_format, target_format, COUNT(*) as count
            FROM history
            WHERE status = 'completed'
            GROUP BY source_format, target_format
            ORDER BY count DESC
            LIMIT 6
            """
        ).fetchall()

        recent = conn.execute(
            "SELECT * FROM history ORDER BY id DESC LIMIT 8"
        ).fetchall()

        return {
            "total_conversions": totals["total"] or 0,
            "successful_conversions": totals["success"] or 0,
            "failed_conversions": totals["failed"] or 0,
            "total_bytes_processed": totals["total_bytes"] or 0,
            "most_used_formats": [dict(r) for r in top_formats],
            "recent_entries": [dict(r) for r in recent],
        }


def get_settings() -> Dict[str, Any]:
    """Load persisted application settings."""
    with get_connection() as conn:
        rows = conn.execute("SELECT key, value FROM settings").fetchall()
        raw = {row["key"]: row["value"] for row in rows}

    return {
        "theme": raw.get("theme", "light"),
        "default_output_dir": raw.get("default_output_dir", str(OUTPUT_DIR)),
        "max_file_size_mb": int(raw.get("max_file_size_mb", DEFAULT_MAX_FILE_SIZE_MB)),
        "max_concurrent_jobs": int(raw.get("max_concurrent_jobs", DEFAULT_MAX_CONCURRENT_JOBS)),
        "temp_retention_hours": int(raw.get("temp_retention_hours", DEFAULT_TEMP_RETENTION_HOURS)),
    }


def update_settings(new_settings: Dict[str, Any]) -> Dict[str, Any]:
    """Persist updated application settings."""
    with get_connection() as conn:
        for key, value in new_settings.items():
            conn.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
                (key, str(value)),
            )
    return get_settings()
