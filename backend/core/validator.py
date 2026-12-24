"""Rigorous input, output, and render validation pipeline for KingConvert."""
import zipfile
from pathlib import Path
from typing import List, Optional, Tuple

import docx
import fitz  # PyMuPDF
import openpyxl
from PIL import Image
from pptx import Presentation

from backend.config import CONVERSION_MATRIX
from backend.core.file_detector import detect_real_format
from backend.models.schemas import RenderCheckReport, ValidationDetail
from backend.utils.security import register_output_file


def validate_input_file(
    file_path: Path,
    claimed_filename: str,
    max_file_size_mb: int = 100,
    require_conversion_support: bool = True,
) -> Tuple[bool, str, str, Optional[int]]:
    """
    Validate an uploaded file (Step 1).
    Returns: (is_valid, detected_format, message, page_count)
    """
    if not file_path.exists() or not file_path.is_file():
        return False, "unknown", "Le fichier est introuvable sur le disque.", None

    size = file_path.stat().st_size
    if size == 0:
        return False, "empty", "Le fichier est vide (0 octet).", None

    max_bytes = max_file_size_mb * 1024 * 1024
    if size > max_bytes:
        return (
            False,
            "oversize",
            f"Le fichier dépasse la taille maximale autorisée ({max_file_size_mb} Mo).",
            None,
        )

    real_fmt = detect_real_format(file_path, claimed_filename)
    if real_fmt in ("unknown", "empty"):
        return (
            False,
            real_fmt,
            "Format de fichier inconnu ou corrompu. Impossible d'identifier la signature binaire.",
            None,
        )

    if require_conversion_support and real_fmt not in CONVERSION_MATRIX:
        return (
            False,
            real_fmt,
            f"Le format détecté ({real_fmt.upper()}) n'est pas pris en charge pour la conversion.",
            None,
        )

    # Engine-level integrity check
    page_count: Optional[int] = None
    try:
        if real_fmt == "pdf":
            with fitz.open(file_path) as doc:
                if doc.is_encrypted or doc.needs_pass:
                    return (
                        False,
                        real_fmt,
                        "Ce document PDF est protégé par mot de passe et ne peut pas être traité automatiquement.",
                        None,
                    )
                page_count = doc.page_count
                if page_count <= 0:
                    return False, real_fmt, "Le document PDF ne contient aucune page.", None
                # Force parse first page to catch truncated/corrupt PDFs
                _ = doc[0].get_text("text")

        elif real_fmt == "docx":
            d = docx.Document(str(file_path))
            _ = len(d.paragraphs)

        elif real_fmt == "xlsx":
            wb = openpyxl.load_workbook(str(file_path), read_only=True, data_only=True)
            page_count = len(wb.sheetnames)
            wb.close()

        elif real_fmt == "pptx":
            prs = Presentation(str(file_path))
            page_count = len(prs.slides)

        elif real_fmt in ("odt", "ods", "odp"):
            with zipfile.ZipFile(file_path, "r") as zf:
                bad = zf.testzip()
                if bad is not None:
                    return (
                        False,
                        real_fmt,
                        f"Archive OpenDocument corrompue (entrée invalide : {bad}).",
                        None,
                    )

        elif real_fmt in ("jpg", "jpeg", "png", "webp", "tiff", "tif"):
            with Image.open(file_path) as img:
                img.verify()
            with Image.open(file_path) as img:
                page_count = getattr(img, "n_frames", 1)

        elif real_fmt == "rtf":
            content = file_path.read_bytes()
            if b"{\\rtf" not in content[:64]:
                return False, real_fmt, "En-tête RTF invalide.", None

    except Exception as exc:
        return (
            False,
            real_fmt,
            f"Le fichier semble corrompu ou illisible ({type(exc).__name__}).",
            None,
        )

    return True, real_fmt, "Fichier valide et intègre.", page_count


def validate_output_file(
    output_path: Path,
    expected_format: str,
    is_zip_bundle: bool = False,
) -> Tuple[bool, List[ValidationDetail], Optional[int]]:
    """
    Validate conversion output (Step 4).
    Returns: (all_passed, details, output_page_count)
    """
    checks: List[ValidationDetail] = []
    output_pages: Optional[int] = None

    # Check 1: existence
    if not output_path.exists() or not output_path.is_file():
        checks.append(ValidationDetail(step="Existence", passed=False, message="Fichier de sortie absent."))
        return False, checks, None
    checks.append(ValidationDetail(step="Existence", passed=True, message="Fichier généré sur disque."))

    # Check 2: size > 0
    size = output_path.stat().st_size
    if size <= 0:
        checks.append(ValidationDetail(step="Taille", passed=False, message="Le fichier généré est vide (0 octet)."))
        return False, checks, None
    checks.append(ValidationDetail(step="Taille", passed=True, message=f"Taille valide ({size} octets)."))

    # Check 3 & 4: format & openability
    if is_zip_bundle:
        try:
            with zipfile.ZipFile(output_path, "r") as zf:
                bad = zf.testzip()
                names = zf.namelist()
                if bad is not None or len(names) == 0:
                    checks.append(ValidationDetail(step="Intégrité ZIP", passed=False, message="Archive ZIP vide ou corrompue."))
                    return False, checks, None
                output_pages = len(names)
                checks.append(ValidationDetail(step="Intégrité ZIP", passed=True, message=f"Archive valide ({len(names)} fichier(s))."))
            return True, checks, output_pages
        except Exception as exc:
            checks.append(ValidationDetail(step="Intégrité ZIP", passed=False, message=f"Erreur ZIP : {exc}"))
            return False, checks, None

    detected = detect_real_format(output_path, output_path.name)
    norm_expected = "jpg" if expected_format == "jpeg" else expected_format
    norm_detected = "jpg" if detected == "jpeg" else detected

    # txt/csv/html can sometimes look alike in plain text detection
    text_compatible = norm_expected in ("txt", "csv", "html") and norm_detected in ("txt", "csv", "html")
    if norm_detected != norm_expected and not text_compatible:
        checks.append(
            ValidationDetail(
                step="Format",
                passed=False,
                message=f"Format attendu {norm_expected.upper()}, format détecté {norm_detected.upper()}.",
            )
        )
        return False, checks, None
    checks.append(ValidationDetail(step="Format", passed=True, message=f"Format confirmé : {norm_expected.upper()}."))

    # Engine openability check
    try:
        if norm_expected == "pdf":
            with fitz.open(output_path) as doc:
                output_pages = doc.page_count
                if output_pages <= 0:
                    checks.append(ValidationDetail(step="Ouverture PDF", passed=False, message="PDF généré sans aucune page."))
                    return False, checks, None
                _ = doc[0].get_text("text")
            checks.append(ValidationDetail(step="Ouverture PDF", passed=True, message=f"PDF lisible ({output_pages} page(s))."))

        elif norm_expected == "docx":
            d = docx.Document(str(output_path))
            _ = len(d.paragraphs)
            checks.append(ValidationDetail(step="Ouverture DOCX", passed=True, message="Document Word lisible."))

        elif norm_expected == "xlsx":
            wb = openpyxl.load_workbook(str(output_path), read_only=True)
            output_pages = len(wb.sheetnames)
            wb.close()
            checks.append(ValidationDetail(step="Ouverture XLSX", passed=True, message=f"Classeur Excel lisible ({output_pages} feuille(s))."))

        elif norm_expected in ("odt", "ods", "odp"):
            with zipfile.ZipFile(output_path, "r") as zf:
                if zf.testzip() is not None:
                    checks.append(ValidationDetail(step="Intégrité ODF", passed=False, message="Archive OpenDocument corrompue."))
                    return False, checks, None
            checks.append(ValidationDetail(step="Intégrité ODF", passed=True, message="Archive OpenDocument valide."))

        elif norm_expected in ("png", "jpg"):
            with Image.open(output_path) as img:
                img.verify()
            output_pages = 1
            checks.append(ValidationDetail(step="Ouverture Image", passed=True, message="Image lisible et valide."))

        else:
            # txt, csv, html
            _ = output_path.read_text(encoding="utf-8", errors="replace")
            checks.append(ValidationDetail(step="Lecture texte", passed=True, message="Contenu textuel lisible."))

    except Exception as exc:
        checks.append(ValidationDetail(step="Ouverture moteur", passed=False, message=f"Impossible d'ouvrir le résultat : {exc}"))
        return False, checks, None

    return True, checks, output_pages


def perform_render_check(
    output_path: Path,
    target_format: str,
    preview_dir: Path,
    source_pages: Optional[int],
    output_pages: Optional[int],
) -> RenderCheckReport:
    """
    Step 5: Generate preview when possible, check page dimensions, and compare page counts.
    """
    report = RenderCheckReport(
        checked=True,
        source_pages=source_pages,
        output_pages=output_pages,
    )

    try:
        if target_format == "pdf" and output_path.exists():
            with fitz.open(output_path) as doc:
                if doc.page_count > 0:
                    page = doc[0]
                    rect = page.rect
                    width_mm = round(rect.width * 25.4 / 72, 1)
                    height_mm = round(rect.height * 25.4 / 72, 1)
                    report.page_dimensions = f"{width_mm} × {height_mm} mm"

                    # Render preview thumbnail of page 1
                    pix = page.get_pixmap(matrix=fitz.Matrix(1.2, 1.2), alpha=False)
                    preview_path = preview_dir / f"{output_path.stem}_preview.png"
                    pix.save(str(preview_path))
                    if preview_path.exists() and preview_path.stat().st_size > 0:
                        preview_id = register_output_file(preview_path)
                        report.preview_available = True
                        report.preview_url = f"/api/preview/{preview_id}"

        elif target_format in ("png", "jpg") and output_path.suffix.lower() in (".png", ".jpg", ".jpeg"):
            with Image.open(output_path) as img:
                w, h = img.size
                report.page_dimensions = f"{w} × {h} px"
                preview_id = register_output_file(output_path)
                report.preview_available = True
                report.preview_url = f"/api/preview/{preview_id}"

    except Exception as exc:
        report.notes.append(f"Aperçu non généré : {exc}")

    if source_pages is not None and output_pages is not None:
        if source_pages != output_pages:
            report.notes.append(
                f"Différence du nombre de pages/feuilles détectée : {source_pages} avant → {output_pages} après."
            )
        else:
            report.notes.append(f"Nombre de pages conservé ({output_pages}).")

    return report
