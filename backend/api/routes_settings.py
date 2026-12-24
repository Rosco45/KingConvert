"""Settings, engine verification, and storage management endpoints."""
import sys
import fitz
import PIL
from fastapi import APIRouter

from backend.config import (
    APP_NAME,
    APP_VERSION,
    DEFAULT_HOST,
    DEFAULT_PORT,
    OUTPUT_DIR,
    TEMP_DIR,
)
from backend.core.office_engine import find_libreoffice, get_libreoffice_version
from backend.core.pdf_engine import find_ghostscript, get_ghostscript_version
from backend.core.sticker_engine import find_ffmpeg, get_ffmpeg_version
from backend.database.db import get_settings, update_settings
from backend.models.schemas import EngineVersionInfo, SettingsModel, SystemInfoResponse
from backend.services.job_manager import job_manager
from backend.utils.security import cleanup_all_temp_files, get_dir_stats

router = APIRouter(prefix="/api", tags=["Settings & System"])


@router.get("/settings", response_model=SettingsModel)
def read_settings():
    """Get current persisted settings."""
    return get_settings()


@router.put("/settings", response_model=SettingsModel)
def save_settings(payload: SettingsModel):
    """Update persisted settings and apply runtime concurrency changes."""
    updated = update_settings(payload.model_dump())
    job_manager.refresh_concurrency()
    return updated


@router.post("/system/cleanup-temp")
def cleanup_temp_storage():
    """Manually clean all temporary files."""
    removed = cleanup_all_temp_files()
    return {"removed_items": removed, "message": f"{removed} élément(s) temporaire(s) supprimé(s)."}


@router.get("/system/info", response_model=SystemInfoResponse)
def get_system_info():
    """Return engine availability, versions, and local storage usage."""
    lo_path = find_libreoffice()
    lo_ver = get_libreoffice_version()
    gs_path = find_ghostscript()
    gs_ver = get_ghostscript_version()
    ff_path = find_ffmpeg()
    ff_ver = get_ffmpeg_version()

    engines = [
        EngineVersionInfo(
            name="Python",
            installed=True,
            version=sys.version.split()[0],
            path=sys.executable,
            status="Opérationnel",
        ),
        EngineVersionInfo(
            name="LibreOffice Headless",
            installed=bool(lo_path),
            version=lo_ver,
            path=lo_path,
            status="Opérationnel" if lo_path else "Non détecté",
        ),
        EngineVersionInfo(
            name="PyMuPDF (fitz)",
            installed=True,
            version=getattr(fitz, "__doc__", "").splitlines()[0] if hasattr(fitz, "version") else getattr(fitz, "VersionBind", "Installé"),
            path=fitz.__file__,
            status="Opérationnel",
        ),
        EngineVersionInfo(
            name="Pillow (Images)",
            installed=True,
            version=PIL.__version__,
            path=PIL.__file__,
            status="Opérationnel",
        ),
        EngineVersionInfo(
            name="Ghostscript",
            installed=bool(gs_path),
            version=gs_ver,
            path=gs_path,
            status="Opérationnel" if gs_path else "Optionnel (non détecté)",
        ),
        EngineVersionInfo(
            name="FFmpeg (Stickers animés)",
            installed=bool(ff_path),
            version=ff_ver,
            path=ff_path,
            status="Opérationnel" if ff_path else "Optionnel (non détecté)",
        ),
    ]

    temp_bytes, temp_count = get_dir_stats(TEMP_DIR)
    out_bytes, out_count = get_dir_stats(OUTPUT_DIR)

    return SystemInfoResponse(
        app_name=APP_NAME,
        app_version=APP_VERSION,
        host=DEFAULT_HOST,
        port=DEFAULT_PORT,
        temp_size_bytes=temp_bytes,
        output_size_bytes=out_bytes,
        temp_files_count=temp_count,
        output_files_count=out_count,
        engines=engines,
    )
