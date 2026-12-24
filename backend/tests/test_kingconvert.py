"""Comprehensive automated tests for KingConvert conversion engines, PDF tools, security, and API."""
import io
import time
import zipfile
from pathlib import Path

import docx
import fitz
import openpyxl
from openpyxl.chart import BarChart, Reference
from openpyxl.styles import Font, PatternFill
from PIL import Image
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE
from pptx.util import Inches
import pytest
from fastapi.testclient import TestClient

from backend.core.converter import run_conversion_pipeline
from backend.core.file_detector import detect_real_format
from backend.database.db import init_db
from backend.main import app
from backend.utils.security import sanitize_filename


@pytest.fixture(scope="module")
def client():
    init_db()
    with TestClient(app) as c:
        yield c


def _make_png_bytes(color=(30, 80, 200), size=(200, 150)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="PNG")
    return buf.getvalue()


def _create_complex_docx(path: Path) -> None:
    d = docx.Document()
    section = d.sections[0]
    section.header.paragraphs[0].text = "KingConvert En-tête Test"
    section.footer.paragraphs[0].text = "KingConvert Pied de page"

    d.add_heading("Document Word Complet", level=1)
    d.add_paragraph("Paragraphe avec texte accentué : é à ç ù ô €.")

    table = d.add_table(rows=2, cols=2)
    table.cell(0, 0).text = "Colonne A"
    table.cell(0, 1).text = "Colonne B"
    table.cell(1, 0).text = "Valeur 1"
    table.cell(1, 1).text = "Valeur 2"

    d.add_picture(io.BytesIO(_make_png_bytes()), width=Inches(1.5))
    d.add_page_break()
    d.add_paragraph("Deuxième page du document Word.")
    d.save(str(path))


def _create_complex_xlsx(path: Path) -> None:
    wb = openpyxl.Workbook()
    ws1 = wb.active
    ws1.title = "Données"
    ws1.append(["Produit", "Quantité", "Prix", "Total"])
    ws1.append(["Stylo", 10, 2.5, "=B2*C2"])
    ws1.append(["Cahier", 5, 4.0, "=B3*C3"])
    ws1.merge_cells("A5:D5")
    ws1["A5"] = "Cellule fusionnée"
    ws1["A1"].font = Font(bold=True, color="FFFFFF")
    ws1["A1"].fill = PatternFill("solid", fgColor="1B45F5")

    chart = BarChart()
    data = Reference(ws1, min_col=2, min_row=1, max_row=3)
    chart.add_data(data, titles_from_data=True)
    ws1.add_chart(chart, "F2")

    ws2 = wb.create_sheet("Résumé")
    ws2["A1"] = "Deuxième feuille"
    wb.save(str(path))


def _create_complex_pptx(path: Path) -> None:
    prs = Presentation()
    s1 = prs.slides.add_slide(prs.slide_layouts[0])
    s1.shapes.title.text = "Présentation KingConvert"
    s1.placeholders[1].text = "Sous-titre de test"

    s2 = prs.slides.add_slide(prs.slide_layouts[5])
    s2.shapes.title.text = "Diapositive avec image et forme"
    s2.shapes.add_picture(io.BytesIO(_make_png_bytes((200, 60, 40))), Inches(1), Inches(2), width=Inches(2))
    s2.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(4), Inches(2), Inches(2), Inches(1.5))
    prs.save(str(path))


def _create_pdf(path: Path, pages: int = 3, with_image: bool = True, password: str = "") -> None:
    doc = fitz.open()
    for i in range(1, pages + 1):
        page = doc.new_page(width=595, height=842)
        page.insert_text((72, 100), f"KingConvert Page {i} sur {pages}", fontsize=18)
        if with_image and i == 1:
            page.insert_image(fitz.Rect(72, 140, 272, 290), stream=_make_png_bytes())
    if password:
        doc.save(
            str(path),
            encryption=fitz.PDF_ENCRYPT_AES_256,
            owner_pw=password,
            user_pw=password,
        )
    else:
        doc.save(str(path))
    doc.close()


# --- 1. WORD CONVERSIONS ---
def test_word_conversions(tmp_path: Path):
    docx_path = tmp_path / "rapport_complet.docx"
    _create_complex_docx(docx_path)

    # DOCX -> PDF
    res_pdf = run_conversion_pipeline(docx_path, "rapport_complet.docx", "pdf")
    assert res_pdf.success, res_pdf.error
    assert res_pdf.output_path and res_pdf.output_path.exists()
    assert res_pdf.render_check and res_pdf.render_check.output_pages >= 2

    # DOCX -> TXT
    res_txt = run_conversion_pipeline(docx_path, "rapport_complet.docx", "txt")
    assert res_txt.success, res_txt.error
    assert "Colonne A" in res_txt.output_path.read_text(encoding="utf-8")

    # DOCX -> HTML
    res_html = run_conversion_pipeline(docx_path, "rapport_complet.docx", "html")
    assert res_html.success, res_html.error

    # DOCX -> ODT -> DOCX
    res_odt = run_conversion_pipeline(docx_path, "rapport_complet.docx", "odt")
    assert res_odt.success, res_odt.error
    res_back = run_conversion_pipeline(res_odt.output_path, "rapport.odt", "docx")
    assert res_back.success, res_back.error

    # RTF -> PDF
    rtf_path = tmp_path / "note.rtf"
    rtf_path.write_text(r"{\rtf1\ansi Bonjour {\b KingConvert} !}", encoding="utf-8")
    res_rtf = run_conversion_pipeline(rtf_path, "note.rtf", "pdf")
    assert res_rtf.success, res_rtf.error


# --- 2. EXCEL CONVERSIONS ---
def test_excel_conversions(tmp_path: Path):
    xlsx_path = tmp_path / "budget_2026.xlsx"
    _create_complex_xlsx(xlsx_path)

    # XLSX -> PDF
    res_pdf = run_conversion_pipeline(xlsx_path, "budget_2026.xlsx", "pdf")
    assert res_pdf.success, res_pdf.error

    # XLSX -> CSV
    res_csv = run_conversion_pipeline(xlsx_path, "budget_2026.xlsx", "csv")
    assert res_csv.success, res_csv.error
    assert "Stylo" in res_csv.output_path.read_text(encoding="utf-8")

    # XLSX -> ODS -> XLSX
    res_ods = run_conversion_pipeline(xlsx_path, "budget_2026.xlsx", "ods")
    assert res_ods.success, res_ods.error
    res_back = run_conversion_pipeline(res_ods.output_path, "budget.ods", "xlsx")
    assert res_back.success, res_back.error


# --- 3. POWERPOINT CONVERSIONS ---
def test_powerpoint_conversions(tmp_path: Path):
    pptx_path = tmp_path / "slides.pptx"
    _create_complex_pptx(pptx_path)

    # PPTX -> PDF
    res_pdf = run_conversion_pipeline(pptx_path, "slides.pptx", "pdf")
    assert res_pdf.success, res_pdf.error
    assert res_pdf.render_check and res_pdf.render_check.output_pages == 2

    # PPTX -> ODP -> PDF
    res_odp = run_conversion_pipeline(pptx_path, "slides.pptx", "odp")
    assert res_odp.success, res_odp.error
    res_odp_pdf = run_conversion_pipeline(res_odp.output_path, "slides.odp", "pdf")
    assert res_odp_pdf.success, res_odp_pdf.error


# --- 4. PDF CONVERSIONS ---
def test_pdf_conversions(tmp_path: Path):
    pdf_path = tmp_path / "multi.pdf"
    _create_pdf(pdf_path, pages=2, with_image=True)

    # PDF -> PNG (multi-page -> ZIP)
    res_png = run_conversion_pipeline(pdf_path, "multi.pdf", "png", {"dpi": 100})
    assert res_png.success, res_png.error
    assert res_png.output_path.suffix == ".zip"

    # PDF -> JPG (single page -> JPG)
    single_pdf = tmp_path / "single.pdf"
    _create_pdf(single_pdf, pages=1, with_image=False)
    res_jpg = run_conversion_pipeline(single_pdf, "single.pdf", "jpg")
    assert res_jpg.success, res_jpg.error
    assert res_jpg.output_path.suffix == ".jpg"

    # PDF -> TXT
    res_txt = run_conversion_pipeline(pdf_path, "multi.pdf", "txt")
    assert res_txt.success, res_txt.error
    assert "KingConvert Page 1" in res_txt.output_path.read_text(encoding="utf-8")

    # PDF -> DOCX
    res_docx = run_conversion_pipeline(pdf_path, "multi.pdf", "docx")
    assert res_docx.success, res_docx.error
    assert len(res_docx.warnings) > 0


# --- 5. IMAGE TO PDF CONVERSIONS ---
@pytest.mark.parametrize("fmt,ext", [("JPEG", "jpg"), ("PNG", "png"), ("WEBP", "webp"), ("TIFF", "tiff")])
def test_image_to_pdf(tmp_path: Path, fmt: str, ext: str):
    img_path = tmp_path / f"photo.{ext}"
    Image.new("RGB", (300, 200), (20, 120, 220)).save(img_path, format=fmt)
    res = run_conversion_pipeline(img_path, f"photo.{ext}", "pdf", {"page_size": "a4"})
    assert res.success, res.error
    assert detect_real_format(res.output_path) == "pdf"


# --- 6. SECURITY, CORRUPT & EDGE CASES ---
def test_edge_cases_and_security(tmp_path: Path, client: TestClient):
    # Empty file
    empty = tmp_path / "vide.pdf"
    empty.write_bytes(b"")
    res_empty = run_conversion_pipeline(empty, "vide.pdf", "png")
    assert not res_empty.success
    assert "vide" in (res_empty.error or "").lower()

    # Corrupt PDF
    corrupt = tmp_path / "corrompu.pdf"
    corrupt.write_bytes(b"%PDF-1.4\n%%corrupted-garbage-bytes")
    res_corrupt = run_conversion_pipeline(corrupt, "corrompu.pdf", "txt")
    assert not res_corrupt.success

    # Password-protected PDF
    locked = tmp_path / "protege.pdf"
    _create_pdf(locked, pages=1, password="secret")
    res_locked = run_conversion_pipeline(locked, "protege.pdf", "txt")
    assert not res_locked.success
    assert "mot de passe" in (res_locked.error or "").lower()

    # Wrong extension (PNG disguised as .pdf)
    fake_pdf = tmp_path / "faux.pdf"
    fake_pdf.write_bytes(_make_png_bytes())
    det = client.post("/api/detect", files={"file": ("faux.pdf", fake_pdf.read_bytes(), "application/pdf")})
    assert det.status_code == 200
    data = det.json()
    assert data["detected_format"] == "png"
    assert data["extension_mismatch"] is True

    # Special characters & path traversal sanitization
    sanitized = sanitize_filename("../../etc/passwd; rm -rf /éàç (test).docx")
    assert "/" not in sanitized
    assert ".." not in sanitized
    assert sanitized.endswith(".docx")

    res_special = run_conversion_pipeline(
        tmp_path / "special.png" if (tmp_path / "special.png").exists() else fake_pdf,
        "mon fichier éàç (2026) #1!.png",
        "pdf",
    )
    assert res_special.success, res_special.error


# --- 7. PDF TOOLS API ---
def test_pdf_tools_api(tmp_path: Path, client: TestClient):
    pdf1 = tmp_path / "p1.pdf"
    pdf2 = tmp_path / "p2.pdf"
    _create_pdf(pdf1, pages=3)
    _create_pdf(pdf2, pages=2)

    p1_bytes = pdf1.read_bytes()
    p2_bytes = pdf2.read_bytes()

    # Inspect & Thumbnail
    r_insp = client.post("/api/pdf/inspect", files={"file": ("p1.pdf", p1_bytes, "application/pdf")})
    assert r_insp.status_code == 200
    fid = r_insp.json()["file_id"]
    assert r_insp.json()["page_count"] == 3
    r_thumb = client.get(f"/api/pdf/thumbnail/{fid}/1")
    assert r_thumb.status_code == 200
    assert r_thumb.headers["content-type"] == "image/png"

    # Merge
    r_merge = client.post(
        "/api/pdf/merge",
        files=[
            ("files", ("p1.pdf", p1_bytes, "application/pdf")),
            ("files", ("p2.pdf", p2_bytes, "application/pdf")),
        ],
        data={"page_selections": '["1-2", "all"]'},
    )
    assert r_merge.status_code == 200
    assert r_merge.json()["page_count"] == 4

    # Split
    r_split = client.post(
        "/api/pdf/split",
        files={"file": ("p1.pdf", p1_bytes, "application/pdf")},
        data={"mode": "single"},
    )
    assert r_split.status_code == 200
    assert r_split.json()["filename"].endswith(".zip")

    # Extract
    r_ext = client.post(
        "/api/pdf/extract",
        files={"file": ("p1.pdf", p1_bytes, "application/pdf")},
        data={"pages": "1, 3"},
    )
    assert r_ext.status_code == 200
    assert r_ext.json()["page_count"] == 2

    # Delete
    r_del = client.post(
        "/api/pdf/delete",
        files={"file": ("p1.pdf", p1_bytes, "application/pdf")},
        data={"pages": "2"},
    )
    assert r_del.status_code == 200
    assert r_del.json()["page_count"] == 2

    # Reorder
    r_reord = client.post(
        "/api/pdf/reorder",
        files={"file": ("p1.pdf", p1_bytes, "application/pdf")},
        data={"order": "[3, 1, 2]"},
    )
    assert r_reord.status_code == 200
    assert r_reord.json()["page_count"] == 3

    # Rotate
    r_rot = client.post(
        "/api/pdf/rotate",
        files={"file": ("p1.pdf", p1_bytes, "application/pdf")},
        data={"angle": "90", "pages": "1"},
    )
    assert r_rot.status_code == 200

    # Page numbers
    r_num = client.post(
        "/api/pdf/pagenumbers",
        files={"file": ("p1.pdf", p1_bytes, "application/pdf")},
        data={"position": "bottom-center", "format_str": "Page {n}/{total}"},
    )
    assert r_num.status_code == 200

    # Watermark
    r_wm = client.post(
        "/api/pdf/watermark",
        files={"file": ("p1.pdf", p1_bytes, "application/pdf")},
        data={"text": "CONFIDENTIEL", "opacity": "0.25"},
    )
    assert r_wm.status_code == 200

    # Compress
    r_comp = client.post(
        "/api/pdf/compress",
        files={"file": ("p1.pdf", p1_bytes, "application/pdf")},
        data={"level": "ebook"},
    )
    assert r_comp.status_code == 200

    # Extract text
    r_txt = client.post(
        "/api/pdf/extract-text",
        files={"file": ("p1.pdf", p1_bytes, "application/pdf")},
    )
    assert r_txt.status_code == 200

    # To images
    r_img = client.post(
        "/api/pdf/to-images",
        files={"file": ("p1.pdf", p1_bytes, "application/pdf")},
        data={"fmt": "png", "dpi": "100"},
    )
    assert r_img.status_code == 200


# --- 8. BATCH & ISOLATED FAILURE + HISTORY & SETTINGS API ---
def test_batch_with_failure_and_history(tmp_path: Path, client: TestClient):
    valid_png = _make_png_bytes()
    bad_pdf = b""

    r_batch = client.post(
        "/api/batch",
        files=[
            ("files", ("ok1.png", valid_png, "image/png")),
            ("files", ("vide.pdf", bad_pdf, "application/pdf")),
            ("files", ("ok2.png", valid_png, "image/png")),
        ],
        data={"targets": '["pdf", "txt", "pdf"]'},
    )
    assert r_batch.status_code == 200
    batch_id = r_batch.json()["batch_id"]

    # Poll until batch finishes
    status = None
    for _ in range(30):
        res = client.get(f"/api/batch/{batch_id}").json()
        if res["status"] != "running":
            status = res
            break
        time.sleep(0.2)

    assert status is not None
    assert status["status"] == "partial_failure"
    assert status["completed"] == 2
    assert status["failed"] == 1

    # Download batch ZIP
    r_zip = client.get(f"/api/batch/{batch_id}/zip")
    assert r_zip.status_code == 200
    with zipfile.ZipFile(io.BytesIO(r_zip.content), "r") as zf:
        assert len(zf.namelist()) == 2

    # History & System info
    assert client.get("/api/history").status_code == 200
    assert client.get("/api/history/stats").status_code == 200
    assert client.get("/api/system/info").status_code == 200
    assert client.get("/api/health").status_code == 200


# --- 9. WHATSAPP STICKERS (STATIC & ANIMATED) ---
def test_whatsapp_stickers(tmp_path: Path, client: TestClient):
    # 1. Static image (non-square 800x400) -> WebP 512x512 <= 100 KB
    png_bytes = _make_png_bytes(color=(25, 150, 90), size=(800, 400))
    r_static = client.post(
        "/api/sticker/create",
        files={"file": ("photo_large.png", png_bytes, "image/png")},
        data={"fit_mode": "contain"},
    )
    assert r_static.status_code == 200, r_static.text
    s_data = r_static.json()
    assert s_data["width"] == 512
    assert s_data["height"] == 512
    assert s_data["animated"] is False
    assert s_data["size_bytes"] <= 100 * 1024
    assert s_data["within_whatsapp_limit"] is True

    # Preview returns image/webp
    r_prev = client.get(s_data["preview_url"])
    assert r_prev.status_code == 200
    assert r_prev.headers["content-type"] == "image/webp"

    # 2. Animated video -> Animated WebP 512x512 <= 500 KB
    import subprocess

    mp4_path = tmp_path / "sample.mp4"
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            "testsrc=duration=2:size=320x240:rate=15",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            str(mp4_path),
        ],
        capture_output=True,
        check=True,
    )
    r_anim = client.post(
        "/api/sticker/create",
        files={"file": ("sample.mp4", mp4_path.read_bytes(), "video/mp4")},
        data={"fit_mode": "cover", "start_sec": "0", "duration_sec": "2"},
    )
    assert r_anim.status_code == 200, r_anim.text
    a_data = r_anim.json()
    assert a_data["width"] == 512
    assert a_data["height"] == 512
    assert a_data["animated"] is True
    assert a_data["size_bytes"] <= 500 * 1024
    assert a_data["within_whatsapp_limit"] is True

