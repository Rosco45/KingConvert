"""Office document conversion engine using LibreOffice Headless, python-docx, and openpyxl."""
import csv
import shutil
import subprocess
from pathlib import Path
from typing import Optional

import docx
import openpyxl

from backend.config import LIBREOFFICE_TIMEOUT_SECONDS


def find_libreoffice() -> Optional[str]:
    """Return path to soffice/libreoffice executable if installed."""
    return shutil.which("soffice") or shutil.which("libreoffice")


def get_libreoffice_version() -> Optional[str]:
    """Return installed LibreOffice version string."""
    exe = find_libreoffice()
    if not exe:
        return None
    try:
        res = subprocess.run(
            [exe, "--version"],
            capture_output=True,
            text=True,
            timeout=15,
            check=False,
        )
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        pass
    return None


def convert_with_libreoffice(
    input_path: Path,
    output_dir: Path,
    target_format: str,
    work_dir: Path,
) -> Path:
    """
    Convert an office document using LibreOffice Headless in an isolated user profile.
    """
    exe = find_libreoffice()
    if not exe:
        raise RuntimeError(
            "LibreOffice n'est pas installé ou introuvable dans le PATH système."
        )

    profile_dir = work_dir / "lo_profile"
    profile_dir.mkdir(parents=True, exist_ok=True)
    user_install_uri = profile_dir.resolve().as_uri()

    cmd = [
        exe,
        "--headless",
        "--norestore",
        "--nolockcheck",
        f"-env:UserInstallation={user_install_uri}",
        "--convert-to",
        target_format,
        "--outdir",
        str(output_dir.resolve()),
        str(input_path.resolve()),
    ]

    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=LIBREOFFICE_TIMEOUT_SECONDS,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError(
            f"La conversion LibreOffice a dépassé le délai maximal ({LIBREOFFICE_TIMEOUT_SECONDS}s)."
        ) from exc

    expected_out = output_dir / f"{input_path.stem}.{target_format}"
    if proc.returncode != 0 or not expected_out.exists():
        err_msg = (proc.stderr or proc.stdout or "").strip()
        raise RuntimeError(
            f"Échec de la conversion LibreOffice (code {proc.returncode}). {err_msg}"
        )

    return expected_out


def convert_docx_to_txt(input_path: Path, output_path: Path) -> Path:
    """Extract readable plain text from a DOCX file including paragraphs and tables."""
    doc = docx.Document(str(input_path))
    lines = []
    for para in doc.paragraphs:
        lines.append(para.text)
    for table in doc.tables:
        for row in table.rows:
            cells = [cell.text.strip().replace("\n", " ") for cell in row.cells]
            lines.append(" | ".join(cells))
    output_path.write_text("\n".join(lines), encoding="utf-8")
    return output_path


def convert_xlsx_to_csv(
    input_path: Path,
    output_path: Path,
    delimiter: str = ",",
) -> Path:
    """Convert the active/first sheet of an XLSX workbook to UTF-8 CSV."""
    wb = openpyxl.load_workbook(str(input_path), data_only=True, read_only=True)
    try:
        sheet = wb.active
        with open(output_path, "w", encoding="utf-8", newline="") as f:
            writer = csv.writer(f, delimiter=delimiter)
            for row in sheet.iter_rows(values_only=True):
                writer.writerow(["" if v is None else v for v in row])
    finally:
        wb.close()
    return output_path
