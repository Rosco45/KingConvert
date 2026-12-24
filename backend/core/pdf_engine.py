"""PDF conversion and manipulation engine using PyMuPDF, python-docx, and Ghostscript."""
import io
import shutil
import subprocess
import zipfile
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import docx
from docx.shared import Inches, Pt
import fitz  # PyMuPDF

from backend.config import GHOSTSCRIPT_TIMEOUT_SECONDS


def find_ghostscript() -> Optional[str]:
    """Return path to Ghostscript executable if installed."""
    return shutil.which("gs") or shutil.which("gswin64c")


def get_ghostscript_version() -> Optional[str]:
    """Return Ghostscript version string if installed."""
    exe = find_ghostscript()
    if not exe:
        return None
    try:
        res = subprocess.run([exe, "--version"], capture_output=True, text=True, timeout=10, check=False)
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        pass
    return None


def parse_page_selection(selection: str, total_pages: int) -> List[int]:
    """
    Parse a 1-based page selection string like '1-3, 5, 7-9' into sorted/ordered 1-based page numbers.
    """
    if not selection or not selection.strip():
        return list(range(1, total_pages + 1))

    result: List[int] = []
    for part in selection.split(","):
        part = part.strip()
        if not part:
            continue
        if "-" in part:
            bounds = part.split("-", 1)
            start = int(bounds[0].strip())
            end = int(bounds[1].strip())
            if start < 1 or end > total_pages or start > end:
                raise ValueError(f"Plage de pages invalide : '{part}' (total : {total_pages}).")
            result.extend(range(start, end + 1))
        else:
            p = int(part)
            if p < 1 or p > total_pages:
                raise ValueError(f"Numéro de page invalide : {p} (total : {total_pages}).")
            result.append(p)
    if not result:
        raise ValueError("Aucune page valide sélectionnée.")
    return result


def convert_pdf_to_images(
    input_path: Path,
    work_dir: Path,
    stem: str,
    fmt: str = "png",
    dpi: int = 150,
) -> Tuple[Path, bool]:
    """
    Render each PDF page to PNG or JPG.
    Returns (output_path, is_zip_bundle).
    """
    norm_fmt = "jpg" if fmt.lower() in ("jpg", "jpeg") else "png"
    zoom = dpi / 72.0
    mat = fitz.Matrix(zoom, zoom)

    image_paths: List[Path] = []
    with fitz.open(input_path) as doc:
        for idx, page in enumerate(doc, start=1):
            pix = page.get_pixmap(matrix=mat, alpha=False)
            out_img = work_dir / f"{stem}_page_{idx:03d}.{norm_fmt}"
            if norm_fmt == "jpg":
                pix.save(str(out_img), jpg_quality=90)
            else:
                pix.save(str(out_img))
            image_paths.append(out_img)

    if len(image_paths) == 1:
        return image_paths[0], False

    zip_path = work_dir / f"{stem}_{norm_fmt}_pages.zip"
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for img_p in image_paths:
            zf.write(img_p, arcname=img_p.name)
    return zip_path, True


def convert_pdf_to_txt(input_path: Path, output_path: Path) -> Path:
    """Extract text from all pages of a PDF into a UTF-8 TXT file."""
    chunks: List[str] = []
    with fitz.open(input_path) as doc:
        for idx, page in enumerate(doc, start=1):
            text = page.get_text("text").strip()
            chunks.append(f"--- Page {idx} ---\n{text}" if doc.page_count > 1 else text)
    output_path.write_text("\n\n".join(chunks), encoding="utf-8")
    return output_path


def convert_pdf_to_docx(input_path: Path, output_path: Path) -> Path:
    """
    Reconstruct a DOCX document from PDF text blocks and embedded images.
    Note: Complex multi-column layouts may vary.
    """
    word_doc = docx.Document()
    with fitz.open(input_path) as pdf:
        for page_idx, page in enumerate(pdf):
            if page_idx > 0:
                word_doc.add_page_break()

            page_dict = page.get_text("dict")
            blocks = page_dict.get("blocks", [])
            for block in blocks:
                b_type = block.get("type", 0)
                if b_type == 0:  # text block
                    for line in block.get("lines", []):
                        spans = line.get("spans", [])
                        if not spans:
                            continue
                        para = word_doc.add_paragraph()
                        para.paragraph_format.space_after = Pt(2)
                        for span in spans:
                            txt = span.get("text", "")
                            if not txt:
                                continue
                            run = para.add_run(txt)
                            size = span.get("size", 11)
                            run.font.size = Pt(max(7, min(36, round(size, 1))))
                            flags = span.get("flags", 0)
                            if flags & 16:  # bold
                                run.bold = True
                            if flags & 2:  # italic
                                run.italic = True
                elif b_type == 1:  # image block
                    img_bytes = block.get("image")
                    if img_bytes:
                        try:
                            stream = io.BytesIO(img_bytes)
                            word_doc.add_picture(stream, width=Inches(4.5))
                        except Exception:
                            pass

    word_doc.save(str(output_path))
    return output_path


def inspect_pdf(file_path: Path) -> Dict:
    """Return metadata and page dimensions for a PDF file."""
    with fitz.open(file_path) as doc:
        if doc.is_encrypted or doc.needs_pass:
            raise ValueError("Ce PDF est protégé par mot de passe.")
        pages = []
        for idx, page in enumerate(doc, start=1):
            r = page.rect
            pages.append(
                {
                    "page_number": idx,
                    "width_pt": round(r.width, 1),
                    "height_pt": round(r.height, 1),
                    "rotation": page.rotation,
                }
            )
        return {
            "page_count": doc.page_count,
            "is_encrypted": doc.is_encrypted,
            "pages": pages,
        }


def render_page_thumbnail(file_path: Path, page_num: int, output_path: Path, width_px: int = 240) -> Path:
    """Render a lightweight PNG thumbnail for a single 1-based PDF page."""
    with fitz.open(file_path) as doc:
        if page_num < 1 or page_num > doc.page_count:
            raise ValueError(f"Page {page_num} hors limites (1-{doc.page_count}).")
        page = doc[page_num - 1]
        zoom = width_px / max(1.0, page.rect.width)
        pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
        pix.save(str(output_path))
    return output_path


def merge_pdfs(items: List[Tuple[Path, Optional[List[int]]]], output_path: Path) -> Path:
    """Merge multiple PDFs, optionally selecting specific 1-based pages for each."""
    out_doc = fitz.open()
    try:
        for pdf_path, pages in items:
            with fitz.open(pdf_path) as src:
                if src.is_encrypted or src.needs_pass:
                    raise ValueError(f"Le fichier {pdf_path.name} est protégé par mot de passe.")
                if pages:
                    for p in pages:
                        if 1 <= p <= src.page_count:
                            out_doc.insert_pdf(src, from_page=p - 1, to_page=p - 1)
                else:
                    out_doc.insert_pdf(src)
        if out_doc.page_count == 0:
            raise ValueError("Aucune page à fusionner.")
        out_doc.save(str(output_path), garbage=3, deflate=True)
    finally:
        out_doc.close()
    return output_path


def split_pdf(
    input_path: Path,
    output_dir: Path,
    stem: str,
    mode: str = "single",
    ranges: Optional[str] = None,
    every_n: int = 1,
) -> Tuple[Path, bool]:
    """
    Split a PDF by 'single' (1 page per PDF), 'every_n', or 'ranges' (e.g. '1-3,4-6').
    Returns (output_path, is_zip).
    """
    created: List[Path] = []
    with fitz.open(input_path) as src:
        total = src.page_count
        if mode == "single":
            for i in range(total):
                out_p = output_dir / f"{stem}_page_{i + 1:03d}.pdf"
                sub = fitz.open()
                sub.insert_pdf(src, from_page=i, to_page=i)
                sub.save(str(out_p), garbage=3, deflate=True)
                sub.close()
                created.append(out_p)
        elif mode == "every_n":
            step = max(1, every_n)
            part = 1
            for start in range(0, total, step):
                end = min(total - 1, start + step - 1)
                out_p = output_dir / f"{stem}_part_{part:03d}.pdf"
                sub = fitz.open()
                sub.insert_pdf(src, from_page=start, to_page=end)
                sub.save(str(out_p), garbage=3, deflate=True)
                sub.close()
                created.append(out_p)
                part += 1
        elif mode == "ranges":
            if not ranges or not ranges.strip():
                raise ValueError("Veuillez spécifier au moins une plage de pages (ex: 1-3, 4-6).")
            for idx, part_str in enumerate(ranges.split(","), start=1):
                pages = parse_page_selection(part_str.strip(), total)
                out_p = output_dir / f"{stem}_extrait_{idx:02d}.pdf"
                sub = fitz.open()
                for p in pages:
                    sub.insert_pdf(src, from_page=p - 1, to_page=p - 1)
                sub.save(str(out_p), garbage=3, deflate=True)
                sub.close()
                created.append(out_p)
        else:
            raise ValueError(f"Mode de division inconnu : {mode}")

    if len(created) == 1:
        return created[0], False

    zip_path = output_dir / f"{stem}_split.zip"
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for p in created:
            zf.write(p, arcname=p.name)
    return zip_path, True


def extract_pages(input_path: Path, pages_str: str, output_path: Path) -> Path:
    """Extract specific 1-based pages into a new PDF."""
    with fitz.open(input_path) as src:
        pages = parse_page_selection(pages_str, src.page_count)
        out = fitz.open()
        for p in pages:
            out.insert_pdf(src, from_page=p - 1, to_page=p - 1)
        out.save(str(output_path), garbage=3, deflate=True)
        out.close()
    return output_path


def delete_pages(input_path: Path, pages_str: str, output_path: Path) -> Path:
    """Delete specific 1-based pages and save the remaining pages."""
    with fitz.open(input_path) as src:
        to_delete = set(parse_page_selection(pages_str, src.page_count))
        keep = [p for p in range(1, src.page_count + 1) if p not in to_delete]
        if not keep:
            raise ValueError("Impossible de supprimer toutes les pages du document.")
        out = fitz.open()
        for p in keep:
            out.insert_pdf(src, from_page=p - 1, to_page=p - 1)
        out.save(str(output_path), garbage=3, deflate=True)
        out.close()
    return output_path


def reorder_pages(input_path: Path, order: List[int], output_path: Path) -> Path:
    """Reorder PDF pages according to a list of 1-based page numbers."""
    with fitz.open(input_path) as src:
        if not order:
            raise ValueError("L'ordre des pages ne peut pas être vide.")
        for p in order:
            if p < 1 or p > src.page_count:
                raise ValueError(f"Page {p} invalide (total : {src.page_count}).")
        out = fitz.open()
        for p in order:
            out.insert_pdf(src, from_page=p - 1, to_page=p - 1)
        out.save(str(output_path), garbage=3, deflate=True)
        out.close()
    return output_path


def rotate_pages(
    input_path: Path,
    angle: int,
    pages_str: Optional[str],
    output_path: Path,
) -> Path:
    """Rotate selected pages (or all pages) by 90, 180, or 270 degrees."""
    if angle not in (90, 180, 270, -90):
        raise ValueError("L'angle de rotation doit être 90, 180 ou 270 degrés.")
    with fitz.open(input_path) as doc:
        target_pages = (
            set(parse_page_selection(pages_str, doc.page_count))
            if pages_str and pages_str.strip()
            else set(range(1, doc.page_count + 1))
        )
        for p in target_pages:
            page = doc[p - 1]
            page.set_rotation((page.rotation + angle) % 360)
        doc.save(str(output_path), garbage=3, deflate=True)
    return output_path


def add_page_numbers(
    input_path: Path,
    output_path: Path,
    position: str = "bottom-center",
    format_str: str = "Page {n} / {total}",
    font_size: int = 10,
) -> Path:
    """Overlay page numbers onto every page of a PDF."""
    with fitz.open(input_path) as doc:
        total = doc.page_count
        for idx, page in enumerate(doc, start=1):
            label = format_str.replace("{n}", str(idx)).replace("{total}", str(total))
            rect = page.rect
            margin = 24
            if "top" in position:
                y = margin + font_size
            else:
                y = rect.height - margin

            if "left" in position:
                box = fitz.Rect(margin, y - font_size - 4, rect.width - margin, y + 8)
                align = fitz.TEXT_ALIGN_LEFT
            elif "right" in position:
                box = fitz.Rect(margin, y - font_size - 4, rect.width - margin, y + 8)
                align = fitz.TEXT_ALIGN_RIGHT
            else:
                box = fitz.Rect(margin, y - font_size - 4, rect.width - margin, y + 8)
                align = fitz.TEXT_ALIGN_CENTER

            page.insert_textbox(
                box,
                label,
                fontsize=font_size,
                fontname="helv",
                color=(0.25, 0.25, 0.25),
                align=align,
            )
        doc.save(str(output_path), garbage=3, deflate=True)
    return output_path


def add_watermark(
    input_path: Path,
    output_path: Path,
    text: str,
    opacity: float = 0.22,
    font_size: int = 44,
) -> Path:
    """Add a centered diagonal text watermark to every page of a PDF."""
    if not text or not text.strip():
        raise ValueError("Le texte du filigrane ne peut pas être vide.")
    opacity = max(0.05, min(0.9, opacity))
    with fitz.open(input_path) as doc:
        for page in doc:
            rect = page.rect
            center = fitz.Point(rect.width / 2, rect.height / 2)
            # Use morph for diagonal 45-degree rotation around center
            morph = (center, fitz.Matrix(45))
            box = fitz.Rect(
                rect.width * 0.05,
                rect.height * 0.4,
                rect.width * 0.95,
                rect.height * 0.6,
            )
            page.insert_textbox(
                box,
                text.strip(),
                fontsize=font_size,
                fontname="helv",
                color=(0.45, 0.45, 0.5),
                align=fitz.TEXT_ALIGN_CENTER,
                fill_opacity=opacity,
                morph=morph,
            )
        doc.save(str(output_path), garbage=3, deflate=True)
    return output_path


def compress_pdf(
    input_path: Path,
    output_path: Path,
    level: str = "ebook",
) -> Path:
    """
    Compress a PDF using Ghostscript presets ('screen', 'ebook', 'printer')
    and/or PyMuPDF stream deflation, keeping the smallest valid output.
    """
    preset_map = {
        "high": "/screen",
        "screen": "/screen",
        "medium": "/ebook",
        "ebook": "/ebook",
        "low": "/printer",
        "printer": "/printer",
    }
    gs_setting = preset_map.get(level.lower(), "/ebook")
    gs_exe = find_ghostscript()

    mupdf_out = output_path.with_name(f"{output_path.stem}_mupdf.pdf")
    with fitz.open(input_path) as doc:
        doc.save(str(mupdf_out), garbage=4, deflate=True, clean=True)

    gs_out = output_path.with_name(f"{output_path.stem}_gs.pdf")
    gs_ok = False
    if gs_exe:
        cmd = [
            gs_exe,
            "-sDEVICE=pdfwrite",
            "-dCompatibilityLevel=1.4",
            f"-dPDFSETTINGS={gs_setting}",
            "-dNOPAUSE",
            "-dQUIET",
            "-dBATCH",
            f"-sOutputFile={gs_out}",
            str(input_path),
        ]
        try:
            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=GHOSTSCRIPT_TIMEOUT_SECONDS,
                check=False,
            )
            if proc.returncode == 0 and gs_out.exists() and gs_out.stat().st_size > 0:
                gs_ok = True
        except Exception:
            gs_ok = False

    candidates = [mupdf_out]
    if gs_ok:
        candidates.append(gs_out)

    # Pick smallest valid PDF
    best = min(candidates, key=lambda p: p.stat().st_size)
    shutil.move(str(best), str(output_path))
    for c in candidates:
        if c.exists() and c != output_path:
            c.unlink(missing_ok=True)
    return output_path
