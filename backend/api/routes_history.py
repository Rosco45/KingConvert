"""History and statistics endpoints."""
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Query

from backend.database.db import (
    clear_history,
    delete_history_entry,
    get_history_stats,
    list_history,
)
from backend.models.schemas import HistoryEntry, HistoryStats

router = APIRouter(prefix="/api/history", tags=["History"])


@router.get("", response_model=List[HistoryEntry])
def get_history(
    search: Optional[str] = Query(default=None),
    source_format: Optional[str] = Query(default=None),
    target_format: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
):
    """List local conversion history with optional filters."""
    return list_history(
        search=search,
        source_format=source_format,
        target_format=target_format,
        status=status,
        limit=limit,
        offset=offset,
    )


@router.get("/stats", response_model=HistoryStats)
def get_stats():
    """Return local conversion statistics and recent entries."""
    return get_history_stats()


@router.delete("/{entry_id}")
def remove_history_entry(entry_id: int):
    """Delete a single entry from conversion history."""
    deleted = delete_history_entry(entry_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Entrée introuvable dans l'historique.")
    return {"deleted": True, "id": entry_id}


@router.delete("")
def clear_all_history():
    """Clear all history entries."""
    count = clear_history()
    return {"deleted_count": count}
