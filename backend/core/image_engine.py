"""Image-to-PDF conversion engine using Pillow."""
from pathlib import Path
from typing import List

from PIL import Image, ImageOps


def _to_rgb(img: Image.Image) -> Image.Image:
    """Convert any Pillow image mode (RGBA, P, LA, CMYK, L) cleanly to RGB."""
    img = ImageOps.exif_transpose(img)
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        rgba = img.convert("RGBA")
        bg = Image.new("RGB", rgba.size, (255, 255, 255))
        bg.paste(rgba, mask=rgba.split()[3])
        return bg
    if img.mode != "RGB":
        return img.convert("RGB")
    return img


def convert_image_to_pdf(
    input_path: Path,
    output_path: Path,
    page_size: str = "auto",
) -> Path:
    """
    Convert JPG, PNG, WEBP, or TIFF (including multi-frame TIFF) to PDF.
    page_size: 'auto' keeps native image proportions; 'a4' fits centered on A4 (300 DPI).
    """
    frames: List[Image.Image] = []
    with Image.open(input_path) as img:
        n_frames = getattr(img, "n_frames", 1)
        for i in range(n_frames):
            img.seek(i)
            rgb = _to_rgb(img.copy())
            if page_size == "a4":
                # A4 at 150 DPI: 1240 x 1754 px
                a4_w, a4_h = 1240, 1754
                margin = 60
                rgb.thumbnail((a4_w - 2 * margin, a4_h - 2 * margin), Image.Resampling.LANCZOS)
                canvas = Image.new("RGB", (a4_w, a4_h), (255, 255, 255))
                x = (a4_w - rgb.width) // 2
                y = (a4_h - rgb.height) // 2
                canvas.paste(rgb, (x, y))
                frames.append(canvas)
            else:
                frames.append(rgb)

    if not frames:
        raise RuntimeError("Aucune image valide trouvée dans le fichier source.")

    first, rest = frames[0], frames[1:]
    first.save(
        str(output_path),
        "PDF",
        resolution=150.0,
        save_all=True,
        append_images=rest,
    )
    return output_path
