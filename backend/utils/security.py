"""Security helpers: path validation, filename sanitization, and isolated temp storage."""
import os
import re
import shutil
import time
import unicodedata
import uuid
from pathlib import Path
from typing import Dict, Optional, Tuple

from backend.config import OUTPUT_DIR, TEMP_DIR

# In-memory registry mapping file_id -> Path (all verified inside OUTPUT_DIR or TEMP_DIR)
_FILE_REGISTRY: Dict[str, Path] = {}

SAFE_FILENAME_RE = re.compile(r"[^\w\-. ]+", re.UNICODE)


def sanitize_filename(filename: str, max_length: int = 180) -> str:
    """Sanitize a user-provided filename to prevent path traversal and shell issues."""
    if not filename:
        return f"document_{uuid.uuid4().hex[:8]}"

    # Strip any directory components
    base = os.path.basename(filename.replace("\\", "/"))
    base = base.replace("\x00", "").strip()
    if not base or base in (".", ".."):
        return f"document_{uuid.uuid4().hex[:8]}"

    stem, ext = os.path.splitext(base)
    # Normalize unicode cleanly while keeping readable accents or converting unsafe chars
    stem = unicodedata.normalize("NFKC", stem)
    stem = SAFE_FILENAME_RE.sub("_", stem).strip(" ._")
    ext = re.sub(r"[^a-zA-Z0-9.]", "", ext.lower())

    if not stem:
        stem = f"document_{uuid.uuid4().hex[:8]}"
    if len(stem) > max_length:
        stem = stem[:max_length]

    return f"{stem}{ext}"


def safe_resolve_within(base_dir: Path, target_path: Path) -> Path:
    """Ensure target_path resolves strictly inside base_dir."""
    resolved_base = base_dir.resolve()
    resolved_target = target_path.resolve()
    if resolved_base != resolved_target and resolved_base not in resolved_target.parents:
        raise ValueError("Accès au chemin refusé : tentative de sortie du répertoire autorisé.")
    return resolved_target


def create_isolated_temp_dir(prefix: str = "job_") -> Path:
    """Create a unique isolated temporary directory inside TEMP_DIR."""
    TEMP_DIR.mkdir(parents=True, exist_ok=True)
    folder = TEMP_DIR / f"{prefix}{uuid.uuid4().hex}"
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def register_output_file(file_path: Path) -> str:
    """Register an output file and return a safe opaque file_id."""
    resolved = file_path.resolve()
    # Allow files inside OUTPUT_DIR or TEMP_DIR (e.g. preview images)
    in_output = OUTPUT_DIR.resolve() in resolved.parents
    in_temp = TEMP_DIR.resolve() in resolved.parents
    if not (in_output or in_temp):
        raise ValueError("Chemin de fichier non autorisé pour l'enregistrement.")
    file_id = uuid.uuid4().hex
    _FILE_REGISTRY[file_id] = resolved
    return file_id


def get_registered_file(file_id: str) -> Optional[Path]:
    """Retrieve a registered file path if it exists and is still valid."""
    if not re.fullmatch(r"[a-f0-9]{32}", file_id):
        return None
    path = _FILE_REGISTRY.get(file_id)
    if path and path.exists() and path.is_file():
        return path
    return None


def get_dir_stats(directory: Path) -> Tuple[int, int]:
    """Return (total_bytes, file_count) for a directory recursively."""
    if not directory.exists():
        return 0, 0
    total_bytes = 0
    count = 0
    for root, _, files in os.walk(directory):
        for f in files:
            fp = Path(root) / f
            try:
                total_bytes += fp.stat().st_size
                count += 1
            except OSError:
                pass
    return total_bytes, count


def cleanup_old_temp_files(retention_hours: int = 24) -> int:
    """Remove temporary subdirectories/files older than retention_hours."""
    if not TEMP_DIR.exists():
        return 0
    cutoff = time.time() - (retention_hours * 3600)
    removed = 0
    for item in TEMP_DIR.iterdir():
        try:
            if item.stat().st_mtime < cutoff:
                if item.is_dir():
                    shutil.rmtree(item, ignore_errors=True)
                else:
                    item.unlink(missing_ok=True)
                removed += 1
        except OSError:
            pass
    return removed


async def save_upload_safely(upload, dest_path: Path, max_bytes: int) -> int:
    """Stream an UploadFile to dest_path while enforcing max_bytes limit."""
    total = 0
    chunk_size = 1024 * 1024  # 1 MB
    with open(dest_path, "wb") as out:
        while True:
            chunk = await upload.read(chunk_size)
            if not chunk:
                break
            total += len(chunk)
            if total > max_bytes:
                out.close()
                dest_path.unlink(missing_ok=True)
                raise ValueError(
                    f"Le fichier dépasse la taille maximale autorisée ({max_bytes // (1024 * 1024)} Mo)."
                )
            out.write(chunk)
    return total



def cleanup_all_temp_files() -> int:
    """Remove all files and folders in TEMP_DIR."""
    if not TEMP_DIR.exists():
        return 0
    removed = 0
    for item in TEMP_DIR.iterdir():
        try:
            if item.is_dir():
                shutil.rmtree(item, ignore_errors=True)
            else:
                item.unlink(missing_ok=True)
            removed += 1
        except OSError:
            pass
    return removed


async def save_upload_safely(upload, dest_path: Path, max_bytes: int) -> int:
    """Stream an UploadFile to dest_path while enforcing max_bytes limit."""
    total = 0
    chunk_size = 1024 * 1024  # 1 MB
    with open(dest_path, "wb") as out:
        while True:
            chunk = await upload.read(chunk_size)
            if not chunk:
                break
            total += len(chunk)
            if total > max_bytes:
                out.close()
                dest_path.unlink(missing_ok=True)
                raise ValueError(
                    f"Le fichier dépasse la taille maximale autorisée ({max_bytes // (1024 * 1024)} Mo)."
                )
            out.write(chunk)
    return total

