"""PDF manipulation and inspection API endpoints."""
import json
import shutil
import time
import uuid
from pathlib import Path
from typing import List, Optional, Tuple

import fitz
from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse

from backend.config import OUTPUT_DIR, TEMP_DIR
from backend.core.pdf_engine import (
    add_page_numbers,
    add_watermark,
    compress_pdf,
    convert_pdf_to_images,
    convert_pdf_to_txt,
    delete_pages,
    extract_pages,
    inspect_pdf,
    merge_pdfs,
    parse_page_selection,
    render_page_thumbnail,
    reorder_pages,
    rotate_pages,
    split_pdf,
)
from backend.core.validator import validate_input_file, validate_output_file
from backend.database.db import add_history_entry, get_settings
from backend.models.schemas import PDFInspectResponse
from backend.utils.security import (
    create_isolated_temp_dir,
    get_registered_file,
    register_output_file,
    sanitize_filename,
    save_upload_safely,
)

router = APIRouter(prefix="/api/pdf", tags=["PDF Tools"])


async def _save_and_validate_pdf(upload: UploadFile, dest_dir: Path) -> Tuple[Path, str, int, int]:
    """Save an uploaded PDF into dest_dir and validate it strictly."""
    settings = get_settings()
    max_mb = int(settings.get("max_file_size_mb", 100))
    orig_name = upload.filename or "document.pdf"
    safe_name = sanitize_filename(orig_name)
    temp_path = dest_dir / f"{uuid.uuid4().hex[:8]}_{safe_name}"

    try:
        size = await save_upload_safely(upload, temp_path, max_mb * 1024 * 1024)
    except ValueError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc

    is_valid, fmt, msg, page_count = validate_input_file(
        temp_path, orig_name, max_file_size_mb=max_mb, require_conversion_support=False
    )
    if not is_valid or fmt != "pdf":
        temp_path.unlink(missing_ok=True)
        detail = msg if not is_valid else f"Le fichier {orig_name} n'est pas un PDF valide (détecté : {fmt.upper()})."
        raise HTTPException(status_code=400, detail=detail)

    return temp_path, orig_name, size, page_count or 0


def _finalize_pdf_tool_output(
    raw_output: Path,
    orig_name: str,
    tool_name: str,
    orig_size: int,
    expected_fmt: str,
    start_time: float,
    is_zip: bool = False,
):
    """Validate output, move to OUTPUT_DIR, record history, and return response dict."""
    ok, checks, out_pages = validate_output_file(raw_output, expected_fmt, is_zip_bundle=is_zip)
    duration_ms = int((time.perf_counter() - start_time) * 1000)
    if not ok:
        err = "; ".join(c.message for c in checks if not c.passed)
        add_history_entry(orig_name, "pdf", tool_name, orig_size, None, "failed", duration_ms, err)
        raise HTTPException(status_code=500, detail=f"Échec validation : {err}")

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    final_name = f"{raw_output.stem}_{uuid.uuid4().hex[:6]}{raw_output.suffix}"
    final_path = OUTPUT_DIR / final_name
    shutil.move(str(raw_output), str(final_path))
    out_size = final_path.stat().st_size
    file_id = register_output_file(final_path)

    add_history_entry(orig_name, "pdf", tool_name, orig_size, out_size, "completed", duration_ms)
    return {
        "file_id": file_id,
        "filename": final_name,
        "size_bytes": out_size,
        "original_size": orig_size,
        "page_count": out_pages,
        "duration_ms": duration_ms,
        "download_url": f"/api/download/{file_id}",
    }


@router.post("/inspect", response_model=PDFInspectResponse)
async def inspect_pdf_endpoint(file: UploadFile = File(...)):
    """Upload a PDF temporarily for visual page inspection & thumbnail rendering."""
    TEMP_DIR.mkdir(parents=True, exist_ok=True)
    inspect_dir = TEMP_DIR / "inspect"
    inspect_dir.mkdir(parents=True, exist_ok=True)

    pdf_path, orig_name, size, _ = await _save_and_validate_pdf(file, inspect_dir)
    info = inspect_pdf(pdf_path)
    file_id = register_output_file(pdf_path)
    return PDFInspectResponse(
        file_id=file_id,
        filename=orig_name,
        size_bytes=size,
        page_count=info["page_count"],
        is_encrypted=info["is_encrypted"],
        pages=info["pages"],
    )


@router.get("/thumbnail/{file_id}/{page_num}")
def get_pdf_thumbnail(file_id: str, page_num: int):
    """Render and return a PNG thumbnail for a specific 1-based page of an inspected PDF."""
    pdf_path = get_registered_file(file_id)
    if not pdf_path:
        raise HTTPException(status_code=404, detail="PDF inspecté introuvable.")

    thumb_dir = TEMP_DIR / "thumbs"
    thumb_dir.mkdir(parents=True, exist_ok=True)
    thumb_path = thumb_dir / f"{file_id}_p{page_num}.png"
    if not thumb_path.exists():
        try:
            render_page_thumbnail(pdf_path, page_num, thumb_path, width_px=220)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    return FileResponse(str(thumb_path), media_type="image/png")


@router.post("/merge")
async def merge_pdfs_endpoint(
    files: List[UploadFile] = File(...),
    page_selections: Optional[str] = Form(default=None),  # JSON list of strings e.g. ["1-3", "all"]
):
    """Merge multiple PDFs with optional per-file page range selection."""
    if len(files) < 2:
        raise HTTPException(status_code=400, detail="Veuillez fournir au moins 2 fichiers PDF à fusionner.")

    start = time.perf_counter()
    work_dir = create_isolated_temp_dir("pdf_merge_")
    try:
        selections: List[Optional[str]] = []
        if page_selections:
            try:
                selections = json.loads(page_selections)
            except json.JSONDecodeError:
                selections = []

        items: List[Tuple[Path, Optional[List[int]]]] = []
        total_orig_size = 0
        for idx, upload in enumerate(files):
            pdf_path, _, size, page_count = await _save_and_validate_pdf(upload, work_dir)
            total_orig_size += size
            sel_str = selections[idx] if idx < len(selections) else None
            pages = None
            if sel_str and sel_str.strip() and sel_str.strip().lower() != "all":
                pages = parse_page_selection(sel_str, page_count)
            items.append((pdf_path, pages))

        out_path = work_dir / "KingConvert_fusionne.pdf"
        merge_pdfs(items, out_path)
        return _finalize_pdf_tool_output(
            out_path, f"Fusion ({len(files)} PDF)", "merge", total_orig_size, "pdf", start
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


@router.post("/split")
async def split_pdf_endpoint(
    file: UploadFile = File(...),
    mode: str = Form(default="single"),  # single | every_n | ranges
    ranges: Optional[str] = Form(default=None),
    every_n: int = Form(default=1),
):
    """Split a PDF by single pages, every N pages, or custom page ranges."""
    start = time.perf_counter()
    work_dir = create_isolated_temp_dir("pdf_split_")
    try:
        pdf_path, orig_name, size, _ = await _save_and_validate_pdf(file, work_dir)
        stem = Path(sanitize_filename(orig_name)).stem
        out_path, is_zip = split_pdf(pdf_path, work_dir, stem, mode=mode, ranges=ranges, every_n=every_n)
        return _finalize_pdf_tool_output(
            out_path, orig_name, "split", size, "zip" if is_zip else "pdf", start, is_zip=is_zip
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


@router.post("/extract")
async def extract_pages_endpoint(
    file: UploadFile = File(...),
    pages: str = Form(...),
):
    """Extract specific pages from a PDF into a new PDF."""
    start = time.perf_counter()
    work_dir = create_isolated_temp_dir("pdf_extract_")
    try:
        pdf_path, orig_name, size, _ = await _save_and_validate_pdf(file, work_dir)
        stem = Path(sanitize_filename(orig_name)).stem
        out_path = work_dir / f"{stem}_extrait.pdf"
        extract_pages(pdf_path, pages, out_path)
        return _finalize_pdf_tool_output(out_path, orig_name, "extract", size, "pdf", start)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


@router.post("/delete")
async def delete_pages_endpoint(
    file: UploadFile = File(...),
    pages: str = Form(...),
):
    """Delete specific pages from a PDF."""
    start = time.perf_counter()
    work_dir = create_isolated_temp_dir("pdf_delete_")
    try:
        pdf_path, orig_name, size, _ = await _save_and_validate_pdf(file, work_dir)
        stem = Path(sanitize_filename(orig_name)).stem
        out_path = work_dir / f"{stem}_modifie.pdf"
        delete_pages(pdf_path, pages, out_path)
        return _finalize_pdf_tool_output(out_path, orig_name, "delete_pages", size, "pdf", start)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


@router.post("/reorder")
async def reorder_pages_endpoint(
    file: UploadFile = File(...),
    order: str = Form(...),  # JSON list of 1-based page numbers e.g. [3, 1, 2]
):
    """Reorder pages of a PDF."""
    start = time.perf_counter()
    work_dir = create_isolated_temp_dir("pdf_reorder_")
    try:
        parsed_order = json.loads(order)
        if not isinstance(parsed_order, list) or not all(isinstance(x, int) for x in parsed_order):
            raise ValueError("L'ordre doit être une liste d'entiers.")
        pdf_path, orig_name, size, _ = await _save_and_validate_pdf(file, work_dir)
        stem = Path(sanitize_filename(orig_name)).stem
        out_path = work_dir / f"{stem}_reorganise.pdf"
        reorder_pages(pdf_path, parsed_order, out_path)
        return _finalize_pdf_tool_output(out_path, orig_name, "reorder", size, "pdf", start)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


@router.post("/rotate")
async def rotate_pages_endpoint(
    file: UploadFile = File(...),
    angle: int = Form(default=90),
    pages: Optional[str] = Form(default=None),
):
    """Rotate selected pages (or all pages) by 90, 180, or 270 degrees."""
    start = time.perf_counter()
    work_dir = create_isolated_temp_dir("pdf_rotate_")
    try:
        pdf_path, orig_name, size, _ = await _save_and_validate_pdf(file, work_dir)
        stem = Path(sanitize_filename(orig_name)).stem
        out_path = work_dir / f"{stem}_pivote.pdf"
        rotate_pages(pdf_path, angle, pages, out_path)
        return _finalize_pdf_tool_output(out_path, orig_name, "rotate", size, "pdf", start)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


@router.post("/pagenumbers")
async def add_page_numbers_endpoint(
    file: UploadFile = File(...),
    position: str = Form(default="bottom-center"),
    format_str: str = Form(default="Page {n} / {total}"),
    font_size: int = Form(default=10),
):
    """Add page numbering to all pages of a PDF."""
    start = time.perf_counter()
    work_dir = create_isolated_temp_dir("pdf_num_")
    try:
        pdf_path, orig_name, size, _ = await _save_and_validate_pdf(file, work_dir)
        stem = Path(sanitize_filename(orig_name)).stem
        out_path = work_dir / f"{stem}_numerote.pdf"
        add_page_numbers(pdf_path, out_path, position=position, format_str=format_str, font_size=font_size)
        return _finalize_pdf_tool_output(out_path, orig_name, "page_numbers", size, "pdf", start)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


@router.post("/watermark")
async def add_watermark_endpoint(
    file: UploadFile = File(...),
    text: str = Form(...),
    opacity: float = Form(default=0.22),
    font_size: int = Form(default=44),
):
    """Add a diagonal text watermark to every page of a PDF."""
    start = time.perf_counter()
    work_dir = create_isolated_temp_dir("pdf_wm_")
    try:
        pdf_path, orig_name, size, _ = await _save_and_validate_pdf(file, work_dir)
        stem = Path(sanitize_filename(orig_name)).stem
        out_path = work_dir / f"{stem}_filigrane.pdf"
        add_watermark(pdf_path, out_path, text=text, opacity=opacity, font_size=font_size)
        return _finalize_pdf_tool_output(out_path, orig_name, "watermark", size, "pdf", start)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


@router.post("/compress")
async def compress_pdf_endpoint(
    file: UploadFile = File(...),
    level: str = Form(default="ebook"),  # screen | ebook | printer
):
    """Compress a PDF using Ghostscript and PyMuPDF."""
    start = time.perf_counter()
    work_dir = create_isolated_temp_dir("pdf_comp_")
    try:
        pdf_path, orig_name, size, _ = await _save_and_validate_pdf(file, work_dir)
        stem = Path(sanitize_filename(orig_name)).stem
        out_path = work_dir / f"{stem}_compresse.pdf"
        compress_pdf(pdf_path, out_path, level=level)
        return _finalize_pdf_tool_output(out_path, orig_name, "compress", size, "pdf", start)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


@router.post("/extract-text")
async def extract_text_endpoint(file: UploadFile = File(...)):
    """Extract all text from a PDF into a UTF-8 TXT file."""
    start = time.perf_counter()
    work_dir = create_isolated_temp_dir("pdf_txt_")
    try:
        pdf_path, orig_name, size, _ = await _save_and_validate_pdf(file, work_dir)
        stem = Path(sanitize_filename(orig_name)).stem
        out_path = work_dir / f"{stem}_texte.txt"
        convert_pdf_to_txt(pdf_path, out_path)
        return _finalize_pdf_tool_output(out_path, orig_name, "extract_text", size, "txt", start)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


@router.post("/to-images")
async def pdf_to_images_endpoint(
    file: UploadFile = File(...),
    fmt: str = Form(default="png"),
    dpi: int = Form(default=150),
):
    """Convert all pages of a PDF into PNG or JPG images."""
    start = time.perf_counter()
    work_dir = create_isolated_temp_dir("pdf_img_")
    try:
        pdf_path, orig_name, size, _ = await _save_and_validate_pdf(file, work_dir)
        stem = Path(sanitize_filename(orig_name)).stem
        norm_fmt = "jpg" if fmt.lower() in ("jpg", "jpeg") else "png"
        out_path, is_zip = convert_pdf_to_images(pdf_path, work_dir, stem, fmt=norm_fmt, dpi=dpi)
        return _finalize_pdf_tool_output(
            out_path, orig_name, f"pdf_to_{norm_fmt}", size, norm_fmt, start, is_zip=is_zip
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)
