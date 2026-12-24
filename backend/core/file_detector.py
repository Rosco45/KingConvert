"""Real file format detection using magic bytes, ZIP/XML structure, OLE2 streams, and Pillow."""
import io
import zipfile
from pathlib import Path
from typing import Optional

from PIL import Image

OLE2_MAGIC = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
PDF_MAGIC = b"%PDF-"
ZIP_MAGIC = b"PK\x03\x04"
ZIP_EMPTY_MAGIC = b"PK\x05\x06"


def _detect_zip_office_format(file_path: Path) -> Optional[str]:
    """Inspect ZIP archive contents to distinguish DOCX, XLSX, PPTX, ODT, ODS, ODP."""
    try:
        with zipfile.ZipFile(file_path, "r") as zf:
            names = set(zf.namelist())
            # OpenDocument formats store a mimetype file
            if "mimetype" in names:
                try:
                    mime = zf.read("mimetype").decode("utf-8", errors="ignore").strip()
                    if "opendocument.text" in mime:
                        return "odt"
                    if "opendocument.spreadsheet" in mime:
                        return "ods"
                    if "opendocument.presentation" in mime:
                        return "odp"
                except Exception:
                    pass

            # Office Open XML formats
            if any(n.startswith("word/") for n in names) or "word/document.xml" in names:
                return "docx"
            if any(n.startswith("xl/") for n in names) or "xl/workbook.xml" in names:
                return "xlsx"
            if any(n.startswith("ppt/") for n in names) or "ppt/presentation.xml" in names:
                return "pptx"
    except zipfile.BadZipFile:
        return None
    return None


def _detect_ole2_format(file_path: Path, claimed_ext: str) -> Optional[str]:
    """Identify legacy OLE2 binary Office formats (.doc, .xls, .ppt) by stream markers."""
    try:
        with open(file_path, "rb") as f:
            # Read up to 2 MB to find UTF-16LE directory stream names
            data = f.read(2 * 1024 * 1024)
    except OSError:
        return None

    if b"W\x00o\x00r\x00d\x00D\x00o\x00c\x00u\x00m\x00e\x00n\x00t" in data:
        return "doc"
    if (
        b"W\x00o\x00r\x00k\x00b\x00o\x00o\x00k" in data
        or b"B\x00o\x00o\x00k" in data
    ):
        return "xls"
    if (
        b"P\x00o\x00w\x00e\x00r\x00P\x00o\x00i\x00n\x00t" in data
        or b"C\x00u\x00r\x00r\x00e\x00n\x00t\x00 \x00U\x00s\x00e\x00r" in data
    ):
        return "ppt"

    if claimed_ext in ("doc", "xls", "ppt"):
        return claimed_ext
    return None


def _detect_image_format(file_path: Path) -> Optional[str]:
    """Detect image format using Pillow without trusting the extension."""
    try:
        with Image.open(file_path) as img:
            fmt = (img.format or "").upper()
            if fmt == "JPEG":
                return "jpg"
            if fmt == "PNG":
                return "png"
            if fmt == "WEBP":
                return "webp"
            if fmt == "TIFF":
                return "tiff"
    except Exception:
        return None
    return None


def detect_real_format(file_path: Path, claimed_filename: Optional[str] = None) -> str:
    """
    Detect the real format of a file using its binary signature and internal structure.
    Returns lowercase format key (e.g., 'pdf', 'docx', 'xlsx', 'png', 'unknown').
    """
    if not file_path.exists() or not file_path.is_file():
        return "unknown"

    size = file_path.stat().st_size
    if size == 0:
        return "empty"

    claimed_ext = ""
    if claimed_filename and "." in claimed_filename:
        claimed_ext = claimed_filename.rsplit(".", 1)[-1].lower()
    elif "." in file_path.name:
        claimed_ext = file_path.suffix.lstrip(".").lower()

    try:
        with open(file_path, "rb") as f:
            header = f.read(4096)
    except OSError:
        return "unknown"

    # 1. PDF
    if header.lstrip().startswith(PDF_MAGIC) or PDF_MAGIC in header[:1024]:
        return "pdf"

    # 2. ZIP-based (DOCX, XLSX, PPTX, ODT, ODS, ODP)
    if header.startswith(ZIP_MAGIC) or header.startswith(ZIP_EMPTY_MAGIC):
        zip_fmt = _detect_zip_office_format(file_path)
        if zip_fmt:
            return zip_fmt
        return "zip"

    # 3. Legacy OLE2 Office (DOC, XLS, PPT)
    if header.startswith(OLE2_MAGIC):
        ole_fmt = _detect_ole2_format(file_path, claimed_ext)
        if ole_fmt:
            return ole_fmt
        return "ole2"

    # 4. RTF
    if header.lstrip().startswith(b"{\\rtf"):
        return "rtf"

    # 5. Images (JPG, PNG, WEBP, TIFF)
    img_fmt = _detect_image_format(file_path)
    if img_fmt:
        return img_fmt

    # 6. Text / HTML / CSV
    try:
        sample = header.decode("utf-8")
    except UnicodeDecodeError:
        try:
            sample = header.decode("latin-1")
        except UnicodeDecodeError:
            return "unknown"

    # Check if mostly printable text (exclude binary control chars)
    non_printable = sum(1 for ch in sample if ord(ch) < 32 and ch not in "\r\n\t\f")
    if len(sample) > 0 and (non_printable / len(sample)) < 0.05:
        lower = sample.lstrip().lower()
        if lower.startswith("<!doctype html") or lower.startswith("<html"):
            return "html"
        if claimed_ext == "csv":
            return "csv"
        return "txt"

    return "unknown"
