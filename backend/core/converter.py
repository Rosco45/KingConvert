"""5-step Reliability Pipeline orchestrating document conversions."""
import shutil
import time
import uuid
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

from backend.config import CONVERSION_MATRIX, CONVERSION_WARNINGS, OUTPUT_DIR
from backend.core.image_engine import convert_image_to_pdf
from backend.core.office_engine import (
    convert_docx_to_txt,
    convert_with_libreoffice,
    convert_xlsx_to_csv,
)
from backend.core.pdf_engine import (
    convert_pdf_to_docx,
    convert_pdf_to_images,
    convert_pdf_to_txt,
)
from backend.core.validator import (
    perform_render_check,
    validate_input_file,
    validate_output_file,
)
from backend.database.db import add_history_entry, get_settings
from backend.models.schemas import RenderCheckReport, ValidationDetail
from backend.utils.security import (
    create_isolated_temp_dir,
    register_output_file,
    sanitize_filename,
)


class ConversionResult:
    """Internal result object returned by the conversion pipeline."""

    def __init__(self) -> None:
        self.success: bool = False
        self.source_format: str = "unknown"
        self.target_format: str = ""
        self.original_size: int = 0
        self.output_size: Optional[int] = None
        self.output_path: Optional[Path] = None
        self.output_filename: Optional[str] = None
        self.file_id: Optional[str] = None
        self.duration_ms: int = 0
        self.warnings: List[str] = []
        self.validation_checks: List[ValidationDetail] = []
        self.render_check: Optional[RenderCheckReport] = None
        self.error: Optional[str] = None


def run_conversion_pipeline(
    uploaded_path: Path,
    original_name: str,
    target_format: str,
    options: Optional[Dict[str, Any]] = None,
    progress_cb: Optional[Callable[[str, int, str], None]] = None,
) -> ConversionResult:
    """
    Execute the full 5-step KingConvert reliability pipeline.
    Never modifies the original file and never reports success if validation fails.
    """
    start_time = time.perf_counter()
    result = ConversionResult()
    options = options or {}
    norm_target = target_format.lower().strip()
    if norm_target == "jpeg":
        norm_target = "jpg"
    result.target_format = norm_target

    settings = get_settings()
    max_size_mb = int(settings.get("max_file_size_mb", 100))

    def emit(status: str, pct: int, label: str) -> None:
        if progress_cb:
            progress_cb(status, pct, label)

    work_dir: Optional[Path] = None
    try:
        # STEP 1: VALIDATION
        emit("validating", 15, "Étape 1/5 : Validation du fichier source...")
        if uploaded_path.exists():
            result.original_size = uploaded_path.stat().st_size

        is_valid, detected_fmt, msg, source_pages = validate_input_file(
            uploaded_path, original_name, max_file_size_mb=max_size_mb
        )
        result.source_format = detected_fmt
        if not is_valid:
            raise ValueError(msg)

        allowed_targets = CONVERSION_MATRIX.get(detected_fmt, [])
        if norm_target not in allowed_targets:
            raise ValueError(
                f"La conversion {detected_fmt.upper()} vers {norm_target.upper()} n'est pas prise en charge."
            )

        warn_key = (detected_fmt, norm_target)
        if warn_key in CONVERSION_WARNINGS:
            result.warnings.append(CONVERSION_WARNINGS[warn_key])

        # STEP 2: PREPARATION
        emit("preparing", 35, "Étape 2/5 : Préparation de l'espace isolé...")
        work_dir = create_isolated_temp_dir(prefix="conv_")
        safe_name = sanitize_filename(original_name)
        stem = Path(safe_name).stem

        # Copy original into isolated work_dir with real extension so LibreOffice recognizes it
        isolated_input = work_dir / f"{stem}.{detected_fmt}"
        shutil.copy2(uploaded_path, isolated_input)

        # STEP 3: CONVERSION
        emit("converting", 60, f"Étape 3/5 : Conversion {detected_fmt.upper()} → {norm_target.upper()}...")
        is_zip_bundle = False
        raw_output: Path

        if detected_fmt in ("docx", "doc", "odt", "rtf", "xlsx", "xls", "ods", "pptx", "ppt", "odp"):
            if detected_fmt == "docx" and norm_target == "txt":
                raw_output = convert_docx_to_txt(isolated_input, work_dir / f"{stem}.txt")
            elif detected_fmt == "xlsx" and norm_target == "csv":
                delim = str(options.get("csv_delimiter", ","))
                if delim not in (",", ";", "\t"):
                    delim = ","
                raw_output = convert_xlsx_to_csv(isolated_input, work_dir / f"{stem}.csv", delimiter=delim)
            else:
                raw_output = convert_with_libreoffice(isolated_input, work_dir, norm_target, work_dir)

        elif detected_fmt == "pdf":
            if norm_target in ("png", "jpg"):
                dpi = int(options.get("dpi", 150))
                dpi = max(72, min(300, dpi))
                raw_output, is_zip_bundle = convert_pdf_to_images(
                    isolated_input, work_dir, stem, fmt=norm_target, dpi=dpi
                )
            elif norm_target == "txt":
                raw_output = convert_pdf_to_txt(isolated_input, work_dir / f"{stem}.txt")
            elif norm_target == "docx":
                raw_output = convert_pdf_to_docx(isolated_input, work_dir / f"{stem}.docx")
            else:
                raise ValueError(f"Cible PDF non supportée : {norm_target}")

        elif detected_fmt in ("jpg", "jpeg", "png", "webp", "tiff", "tif"):
            if norm_target == "pdf":
                page_size = str(options.get("page_size", "auto"))
                raw_output = convert_image_to_pdf(
                    isolated_input, work_dir / f"{stem}.pdf", page_size=page_size
                )
            else:
                raise ValueError(f"Cible image non supportée : {norm_target}")
        else:
            raise ValueError(f"Moteur introuvable pour {detected_fmt} → {norm_target}.")

        # STEP 4: OUTPUT VALIDATION
        emit("verifying", 82, "Étape 4/5 : Vérification technique du résultat...")
        ok, checks, output_pages = validate_output_file(
            raw_output, norm_target, is_zip_bundle=is_zip_bundle
        )
        result.validation_checks = checks
        if not ok:
            failed_msgs = "; ".join(c.message for c in checks if not c.passed)
            raise RuntimeError(f"Échec du contrôle qualité : {failed_msgs}")

        # Move validated output to OUTPUT_DIR with unique non-colliding filename
        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        unique_suffix = uuid.uuid4().hex[:6]
        final_ext = raw_output.suffix
        final_filename = f"{stem}_{unique_suffix}{final_ext}"
        final_path = OUTPUT_DIR / final_filename
        shutil.move(str(raw_output), str(final_path))

        # STEP 5: RENDER CHECK
        emit("verifying", 94, "Étape 5/5 : Contrôle du rendu et aperçu...")
        preview_dir = OUTPUT_DIR / "_previews"
        preview_dir.mkdir(parents=True, exist_ok=True)
        render_report = perform_render_check(
            final_path,
            norm_target if not is_zip_bundle else "zip",
            preview_dir,
            source_pages,
            output_pages,
        )
        result.render_check = render_report

        result.output_path = final_path
        result.output_filename = final_filename
        result.output_size = final_path.stat().st_size
        result.file_id = register_output_file(final_path)
        result.success = True
        result.duration_ms = int((time.perf_counter() - start_time) * 1000)

        add_history_entry(
            original_name=original_name,
            source_format=detected_fmt,
            target_format=norm_target,
            original_size=result.original_size,
            output_size=result.output_size,
            status="completed",
            duration_ms=result.duration_ms,
        )
        emit("completed", 100, "Conversion terminée et vérifiée.")
        return result

    except Exception as exc:
        result.success = False
        result.error = str(exc)
        result.duration_ms = int((time.perf_counter() - start_time) * 1000)
        add_history_entry(
            original_name=original_name,
            source_format=result.source_format,
            target_format=norm_target,
            original_size=result.original_size,
            output_size=None,
            status="failed",
            duration_ms=result.duration_ms,
            error_message=result.error,
        )
        emit("failed", 100, f"Échec : {result.error}")
        return result

    finally:
        # Clean up isolated working directory (the uploaded temp file is managed by caller)
        if work_dir and work_dir.exists():
            shutil.rmtree(work_dir, ignore_errors=True)
