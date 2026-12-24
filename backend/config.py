"""Central configuration for KingConvert."""
from pathlib import Path
from typing import Dict, List

BASE_DIR = Path(__file__).resolve().parent.parent
STORAGE_DIR = BASE_DIR / "storage"
TEMP_DIR = STORAGE_DIR / "temporary"
OUTPUT_DIR = STORAGE_DIR / "output"
DB_PATH = STORAGE_DIR / "kingconvert.db"
FRONTEND_DIST_DIR = BASE_DIR / "frontend" / "dist"

# Ensure storage directories exist
TEMP_DIR.mkdir(parents=True, exist_ok=True)
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

APP_NAME = "KingConvert"
APP_VERSION = "1.0.0"
APP_SLOGAN = "Tous vos documents. Un seul convertisseur."

# Default operational limits (can be overridden via Settings in SQLite)
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8000
DEFAULT_MAX_FILE_SIZE_MB = 100
DEFAULT_MAX_CONCURRENT_JOBS = 3
DEFAULT_TEMP_RETENTION_HOURS = 24
LIBREOFFICE_TIMEOUT_SECONDS = 120
GHOSTSCRIPT_TIMEOUT_SECONDS = 120

# Strict conversion matrix: only conversions with real implemented engines are listed.
CONVERSION_MATRIX: Dict[str, List[str]] = {
    # Word / Text documents
    "docx": ["pdf", "txt", "html", "odt"],
    "doc": ["pdf"],
    "odt": ["pdf", "docx"],
    "rtf": ["pdf"],
    # Excel / Spreadsheets
    "xlsx": ["pdf", "csv", "ods"],
    "xls": ["pdf"],
    "ods": ["pdf", "xlsx"],
    # PowerPoint / Presentations
    "pptx": ["pdf", "odp"],
    "ppt": ["pdf"],
    "odp": ["pdf"],
    # PDF
    "pdf": ["png", "jpg", "txt", "docx"],
    # Images
    "jpg": ["pdf"],
    "jpeg": ["pdf"],
    "png": ["pdf"],
    "webp": ["pdf"],
    "tiff": ["pdf"],
    "tif": ["pdf"],
}

FORMAT_CATEGORIES: Dict[str, str] = {
    "docx": "Word",
    "doc": "Word",
    "odt": "Word",
    "rtf": "Word",
    "txt": "Texte",
    "html": "Web",
    "xlsx": "Excel",
    "xls": "Excel",
    "ods": "Excel",
    "csv": "Données",
    "pptx": "PowerPoint",
    "ppt": "PowerPoint",
    "odp": "PowerPoint",
    "pdf": "PDF",
    "jpg": "Image",
    "jpeg": "Image",
    "png": "Image",
    "webp": "Image",
    "tiff": "Image",
    "tif": "Image",
}

FORMAT_LABELS: Dict[str, str] = {
    "docx": "Word (.docx)",
    "doc": "Word 97-2003 (.doc)",
    "odt": "OpenDocument Texte (.odt)",
    "rtf": "Rich Text Format (.rtf)",
    "txt": "Texte brut (.txt)",
    "html": "Page Web (.html)",
    "xlsx": "Excel (.xlsx)",
    "xls": "Excel 97-2003 (.xls)",
    "ods": "OpenDocument Tableur (.ods)",
    "csv": "CSV (.csv)",
    "pptx": "PowerPoint (.pptx)",
    "ppt": "PowerPoint 97-2003 (.ppt)",
    "odp": "OpenDocument Présentation (.odp)",
    "pdf": "Document PDF (.pdf)",
    "jpg": "Image JPEG (.jpg)",
    "jpeg": "Image JPEG (.jpeg)",
    "png": "Image PNG (.png)",
    "webp": "Image WebP (.webp)",
    "tiff": "Image TIFF (.tiff)",
    "tif": "Image TIFF (.tif)",
}

# Warnings shown before/after conversion when fidelity cannot be 100% guaranteed
CONVERSION_WARNINGS: Dict[tuple, str] = {
    ("pdf", "docx"): (
        "La conversion PDF vers DOCX reconstruit le texte et la structure. "
        "Les mises en page complexes, colonnes multiples ou polices spécifiques peuvent subir des variations."
    ),
    ("pdf", "txt"): (
        "L'extraction vers TXT ne conserve que le texte brut : les images, tableaux et styles sont ignorés."
    ),
    ("docx", "txt"): (
        "La conversion vers TXT supprime toute mise en forme, les images, en-têtes et tableaux."
    ),
    ("docx", "html"): (
        "Certaines mises en page complexes (marges, sauts de page) peuvent différer dans un navigateur web."
    ),
    ("xlsx", "csv"): (
        "Le format CSV ne conserve ni les formules, ni la mise en forme, ni les graphiques, et n'exporte que la première feuille (ou les feuilles sélectionnées)."
    ),
    ("xlsx", "pdf"): (
        "Les macros et formules dynamiques sont figées en valeurs statiques dans le PDF. Les tableaux très larges peuvent être découpés sur plusieurs pages."
    ),
    ("xls", "pdf"): (
        "Les macros et formules dynamiques sont figées en valeurs statiques dans le PDF."
    ),
    ("ods", "pdf"): (
        "Les formules sont figées en valeurs statiques dans le PDF."
    ),
    ("pptx", "pdf"): (
        "Les animations, transitions et vidéos intégrées ne sont pas conservées dans le format PDF statique."
    ),
    ("ppt", "pdf"): (
        "Les animations, transitions et vidéos intégrées ne sont pas conservées dans le format PDF statique."
    ),
    ("odp", "pdf"): (
        "Les animations et transitions ne sont pas conservées dans le format PDF statique."
    ),
    ("odt", "docx"): (
        "Des ajustements mineurs d'espacement ou de polices peuvent apparaître entre OpenDocument et Microsoft Word."
    ),
    ("docx", "odt"): (
        "Des ajustements mineurs d'espacement ou de polices peuvent apparaître entre Microsoft Word et OpenDocument."
    ),
}
