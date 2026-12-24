"""WhatsApp sticker creation API endpoint."""
import shutil
import time
import uuid
from pathlib import Path

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from PIL import Image

from backend.config import OUTPUT_DIR
from backend.core.sticker_engine import (
    create_animated_sticker,
    create_static_sticker,
    probe_video_info,
)
from backend.database.db import add_history_entry, get_settings
from backend.utils.security import (
    create_isolated_temp_dir,
    register_output_file,
    sanitize_filename,
    save_upload_safely,
)

router = APIRouter(prefix="/api/sticker", tags=["WhatsApp Sticker"])


@router.post("/create")
async def create_whatsapp_sticker(
    file: UploadFile = File(...),
    fit_mode: str = Form(default="contain"),  # contain | cover
    start_sec: float = Form(default=0.0),
    duration_sec: float = Form(default=6.0),
):
    """Convert an image, GIF, or video into a 512x512 WebP WhatsApp sticker."""
    if fit_mode not in ("contain", "cover"):
        fit_mode = "contain"

    settings = get_settings()
    max_mb = int(settings.get("max_file_size_mb", 100))
    orig_name = file.filename or "media"
    safe_name = sanitize_filename(orig_name)
    stem = Path(safe_name).stem

    start_time = time.perf_counter()
    work_dir = create_isolated_temp_dir("sticker_")
    input_path = work_dir / safe_name

    try:
        try:
            orig_size = await save_upload_safely(file, input_path, max_mb * 1024 * 1024)
        except ValueError as exc:
            raise HTTPException(status_code=413, detail=str(exc)) from exc

        if orig_size == 0:
            raise HTTPException(status_code=400, detail="Le fichier est vide (0 octet).")

        # Detect whether input is static image, animated image (GIF/WebP), or video
        is_image = False
        is_animated = False
        source_fmt = Path(safe_name).suffix.lstrip(".").lower() or "media"

        try:
            with Image.open(input_path) as img:
                img.verify()
            with Image.open(input_path) as img:
                is_image = True
                source_fmt = (img.format or source_fmt).lower()
                n_frames = getattr(img, "n_frames", 1)
                is_animated = n_frames > 1
        except Exception:
            is_image = False

        raw_out = work_dir / f"{stem}_sticker.webp"

        if is_image and not is_animated:
            _, meta = create_static_sticker(input_path, raw_out, fit_mode=fit_mode)
        else:
            if not is_image:
                # Validate as video via ffprobe
                try:
                    info = probe_video_info(input_path)
                    if info["width"] <= 0 or info["height"] <= 0:
                        raise ValueError("Dimensions vidéo invalides.")
                except ValueError as exc:
                    raise HTTPException(status_code=400, detail=str(exc)) from exc
            _, meta = create_animated_sticker(
                input_path,
                raw_out,
                fit_mode=fit_mode,
                start_sec=start_sec,
                duration_sec=duration_sec,
            )

        if not raw_out.exists() or raw_out.stat().st_size == 0:
            raise RuntimeError("Le sticker WebP généré est vide ou absent.")

        # Verify output is a valid 512x512 WebP
        with Image.open(raw_out) as check_img:
            if check_img.format != "WEBP" or check_img.size != (512, 512):
                raise RuntimeError("Le fichier généré ne respecte pas le format WebP 512x512.")

        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        final_name = f"{stem}_sticker_{uuid.uuid4().hex[:6]}.webp"
        final_path = OUTPUT_DIR / final_name
        shutil.move(str(raw_out), str(final_path))
        out_size = final_path.stat().st_size
        file_id = register_output_file(final_path)

        duration_ms = int((time.perf_counter() - start_time) * 1000)
        add_history_entry(
            orig_name,
            source_fmt,
            "sticker_webp",
            orig_size,
            out_size,
            "completed",
            duration_ms,
        )

        return {
            "file_id": file_id,
            "filename": final_name,
            "size_bytes": out_size,
            "original_size": orig_size,
            "duration_ms": duration_ms,
            "download_url": f"/api/download/{file_id}",
            "preview_url": f"/api/preview/{file_id}",
            **meta,
        }

    except HTTPException:
        raise
    except Exception as exc:
        duration_ms = int((time.perf_counter() - start_time) * 1000)
        add_history_entry(
            orig_name,
            "media",
            "sticker_webp",
            input_path.stat().st_size if input_path.exists() else 0,
            None,
            "failed",
            duration_ms,
            str(exc),
        )
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)
