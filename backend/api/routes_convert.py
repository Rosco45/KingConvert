"""Conversion, detection, batch, download, and preview endpoints."""
import json
import os
import shutil
import subprocess
import uuid
from pathlib import Path
from typing import Dict, List, Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse

from backend.config import (
    CONVERSION_MATRIX,
    CONVERSION_WARNINGS,
    FORMAT_CATEGORIES,
    FORMAT_LABELS,
    TEMP_DIR,
)
from backend.core.validator import validate_input_file
from backend.database.db import get_settings
from backend.models.schemas import (
    BatchStatusResponse,
    FileDetectionResponse,
    JobStatusResponse,
)
from backend.services.job_manager import job_manager
from backend.utils.security import (
    get_registered_file,
    sanitize_filename,
    save_upload_safely,
)

router = APIRouter(prefix="/api", tags=["Conversion"])


@router.get("/formats")
def get_supported_formats():
    """Return all supported conversions, labels, and categories."""
    return {
        "matrix": CONVERSION_MATRIX,
        "labels": FORMAT_LABELS,
        "categories": FORMAT_CATEGORIES,
    }


@router.post("/detect", response_model=FileDetectionResponse)
async def detect_file(file: UploadFile = File(...)):
    """Detect real file format, verify integrity, and return compatible target formats."""
    settings = get_settings()
    max_mb = int(settings.get("max_file_size_mb", 100))
    original_name = file.filename or "document"
    safe_name = sanitize_filename(original_name)
    claimed_ext = Path(safe_name).suffix.lstrip(".").lower()

    TEMP_DIR.mkdir(parents=True, exist_ok=True)
    temp_path = TEMP_DIR / f"detect_{uuid.uuid4().hex}_{safe_name}"

    try:
        try:
            size = await save_upload_safely(file, temp_path, max_mb * 1024 * 1024)
        except ValueError as exc:
            raise HTTPException(status_code=413, detail=str(exc)) from exc

        is_valid, detected_fmt, msg, page_count = validate_input_file(
            temp_path, original_name, max_file_size_mb=max_mb
        )

        compatible = CONVERSION_MATRIX.get(detected_fmt, []) if is_valid else []
        warnings: Dict[str, str] = {}
        for tgt in compatible:
            if (detected_fmt, tgt) in CONVERSION_WARNINGS:
                warnings[tgt] = CONVERSION_WARNINGS[(detected_fmt, tgt)]

        norm_claimed = "jpg" if claimed_ext == "jpeg" else ("tiff" if claimed_ext == "tif" else claimed_ext)
        norm_detected = "jpg" if detected_fmt == "jpeg" else ("tiff" if detected_fmt == "tif" else detected_fmt)
        mismatch = bool(norm_claimed and norm_detected not in ("unknown", "empty", "oversize") and norm_claimed != norm_detected)

        return FileDetectionResponse(
            original_name=original_name,
            sanitized_name=safe_name,
            extension=claimed_ext,
            detected_format=detected_fmt,
            format_label=FORMAT_LABELS.get(detected_fmt, detected_fmt.upper()),
            category=FORMAT_CATEGORIES.get(detected_fmt, "Inconnu"),
            size_bytes=size,
            is_valid=is_valid,
            integrity_message=msg,
            page_count=page_count,
            compatible_targets=compatible,
            warnings=warnings,
            extension_mismatch=mismatch,
        )
    finally:
        temp_path.unlink(missing_ok=True)


@router.post("/convert")
async def start_conversion(
    file: UploadFile = File(...),
    target_format: str = Form(...),
    options: Optional[str] = Form(default=None),
):
    """Upload a file and launch an asynchronous conversion job."""
    settings = get_settings()
    max_mb = int(settings.get("max_file_size_mb", 100))
    original_name = file.filename or "document"
    safe_name = sanitize_filename(original_name)

    TEMP_DIR.mkdir(parents=True, exist_ok=True)
    temp_path = TEMP_DIR / f"upload_{uuid.uuid4().hex}_{safe_name}"

    try:
        await save_upload_safely(file, temp_path, max_mb * 1024 * 1024)
    except ValueError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc

    parsed_options = {}
    if options:
        try:
            parsed_options = json.loads(options)
        except json.JSONDecodeError:
            parsed_options = {}

    job_id = job_manager.submit_job(
        uploaded_path=temp_path,
        original_name=original_name,
        target_format=target_format,
        options=parsed_options,
    )
    return {"job_id": job_id}


@router.get("/jobs/{job_id}", response_model=JobStatusResponse)
def get_job_status(job_id: str):
    """Retrieve current status and progress of a conversion job."""
    job = job_manager.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Tâche de conversion introuvable.")
    return job


@router.post("/batch")
async def start_batch_conversion(
    files: List[UploadFile] = File(...),
    targets: str = Form(...),  # JSON list of target formats matching files, or a single string
    options: Optional[str] = Form(default=None),
):
    """Upload multiple files and start a batch conversion."""
    if not files:
        raise HTTPException(status_code=400, detail="Aucun fichier fourni.")

    settings = get_settings()
    max_mb = int(settings.get("max_file_size_mb", 100))

    try:
        parsed_targets = json.loads(targets)
        if isinstance(parsed_targets, str):
            target_list = [parsed_targets] * len(files)
        elif isinstance(parsed_targets, list):
            target_list = parsed_targets
        else:
            raise ValueError("Format targets invalide.")
    except json.JSONDecodeError:
        target_list = [targets] * len(files)

    if len(target_list) != len(files):
        raise HTTPException(
            status_code=400,
            detail="Le nombre de formats cibles ne correspond pas au nombre de fichiers.",
        )

    parsed_options = {}
    if options:
        try:
            parsed_options = json.loads(options)
        except json.JSONDecodeError:
            parsed_options = {}

    TEMP_DIR.mkdir(parents=True, exist_ok=True)
    batch_items = []
    for upload, tgt in zip(files, target_list):
        original_name = upload.filename or "document"
        safe_name = sanitize_filename(original_name)
        temp_path = TEMP_DIR / f"batch_{uuid.uuid4().hex}_{safe_name}"
        try:
            await save_upload_safely(upload, temp_path, max_mb * 1024 * 1024)
        except ValueError as exc:
            # Clean up already-saved files in this request
            for item in batch_items:
                item["uploaded_path"].unlink(missing_ok=True)
            raise HTTPException(status_code=413, detail=f"{original_name} : {exc}") from exc

        batch_items.append(
            {
                "uploaded_path": temp_path,
                "original_name": original_name,
                "target_format": str(tgt),
                "options": parsed_options,
            }
        )

    batch_id = job_manager.submit_batch(batch_items)
    return {"batch_id": batch_id}


@router.get("/batch/{batch_id}", response_model=BatchStatusResponse)
def get_batch_status(batch_id: str):
    """Retrieve status of a batch conversion."""
    batch = job_manager.get_batch(batch_id)
    if not batch:
        raise HTTPException(status_code=404, detail="Lot de conversion introuvable.")
    return batch


@router.get("/batch/{batch_id}/zip")
def download_batch_zip(batch_id: str):
    """Generate and download a ZIP archive of all completed files in a batch."""
    zip_path = job_manager.create_batch_zip(batch_id)
    if not zip_path or not zip_path.exists():
        raise HTTPException(
            status_code=404,
            detail="Aucun fichier converti disponible pour créer l'archive ZIP.",
        )
    return FileResponse(
        path=str(zip_path),
        filename=zip_path.name,
        media_type="application/zip",
    )


@router.get("/download/{file_id}")
def download_output_file(file_id: str):
    """Download a converted or processed file by its opaque file_id."""
    path = get_registered_file(file_id)
    if not path:
        raise HTTPException(status_code=404, detail="Fichier introuvable ou expiré.")
    return FileResponse(
        path=str(path),
        filename=path.name,
        media_type="application/octet-stream",
    )


@router.get("/preview/{file_id}")
def preview_output_file(file_id: str):
    """Serve a preview image inline."""
    path = get_registered_file(file_id)
    if not path:
        raise HTTPException(status_code=404, detail="Aperçu introuvable.")
    ext = path.suffix.lower()
    if ext in (".jpg", ".jpeg"):
        media = "image/jpeg"
    elif ext == ".webp":
        media = "image/webp"
    else:
        media = "image/png"
    return FileResponse(path=str(path), media_type=media)


@router.post("/open-folder/{file_id}")
def open_containing_folder(file_id: str):
    """Attempt to open the local folder containing the file on desktop Linux."""
    path = get_registered_file(file_id)
    if not path:
        raise HTTPException(status_code=404, detail="Fichier introuvable.")

    folder = path.parent
    xdg = shutil.which("xdg-open")
    has_display = bool(os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY"))
    if xdg and has_display:
        try:
            subprocess.Popen([xdg, str(folder)])
            return {"opened": True, "path": str(folder), "message": "Dossier ouvert sur le bureau."}
        except Exception as exc:
            return {"opened": False, "path": str(folder), "message": f"Ouverture impossible : {exc}"}

    return {
        "opened": False,
        "path": str(folder),
        "message": f"Dossier local : {folder}",
    }
