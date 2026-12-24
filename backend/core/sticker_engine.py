"""WhatsApp sticker conversion engine (static & animated WebP 512x512)."""
import json
import shutil
import subprocess
from pathlib import Path
from typing import Dict, Optional, Tuple

from PIL import Image, ImageOps

STICKER_SIZE = 512
MAX_STATIC_BYTES = 100 * 1024   # 100 Ko WhatsApp limit
MAX_ANIMATED_BYTES = 500 * 1024  # 500 Ko WhatsApp limit
MAX_ANIMATED_SECONDS = 10.0


def find_ffmpeg() -> Optional[str]:
    """Return path to ffmpeg executable if installed."""
    return shutil.which("ffmpeg")


def find_ffprobe() -> Optional[str]:
    """Return path to ffprobe executable if installed."""
    return shutil.which("ffprobe")


def get_ffmpeg_version() -> Optional[str]:
    """Return installed FFmpeg version string."""
    exe = find_ffmpeg()
    if not exe:
        return None
    try:
        res = subprocess.run([exe, "-version"], capture_output=True, text=True, timeout=10, check=False)
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.splitlines()[0].strip()
    except Exception:
        pass
    return None


def probe_video_info(file_path: Path) -> Dict:
    """Inspect video/GIF stream via ffprobe."""
    ffprobe = find_ffprobe()
    if not ffprobe:
        raise RuntimeError("ffprobe est introuvable sur le système.")

    cmd = [
        ffprobe,
        "-v", "error",
        "-select_streams", "v:0",
        "-show_entries", "stream=width,height,codec_name,duration",
        "-show_entries", "format=duration",
        "-of", "json",
        str(file_path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=15, check=False)
    if res.returncode != 0:
        raise ValueError("Fichier vidéo invalide ou illisible.")
    data = json.loads(res.stdout or "{}")
    streams = data.get("streams", [])
    if not streams:
        raise ValueError("Aucun flux vidéo détecté dans le fichier.")
    stream = streams[0]
    dur_raw = stream.get("duration") or data.get("format", {}).get("duration") or 0
    return {
        "width": int(stream.get("width", 0)),
        "height": int(stream.get("height", 0)),
        "codec": stream.get("codec_name", ""),
        "duration": float(dur_raw) if dur_raw else 0.0,
    }


def _fit_rgba_512(img: Image.Image, fit_mode: str) -> Image.Image:
    """Resize/crop an image to exact 512x512 RGBA for WhatsApp sticker."""
    img = ImageOps.exif_transpose(img).convert("RGBA")
    if fit_mode == "cover":
        return ImageOps.fit(img, (STICKER_SIZE, STICKER_SIZE), method=Image.Resampling.LANCZOS)

    # Default: 'contain' centered on transparent 512x512 canvas
    copy = img.copy()
    copy.thumbnail((STICKER_SIZE, STICKER_SIZE), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (STICKER_SIZE, STICKER_SIZE), (0, 0, 0, 0))
    x = (STICKER_SIZE - copy.width) // 2
    y = (STICKER_SIZE - copy.height) // 2
    canvas.paste(copy, (x, y), copy)
    return canvas


def create_static_sticker(
    input_path: Path,
    output_path: Path,
    fit_mode: str = "contain",
) -> Tuple[Path, Dict]:
    """
    Convert a static image (PNG, JPG, WEBP, TIFF, GIF frame) to a 512x512 WebP <= 100 KB.
    """
    with Image.open(input_path) as img:
        sticker_img = _fit_rgba_512(img, fit_mode)

    # Iteratively tune WebP quality so output fits <= 100 KB
    for quality in (92, 82, 72, 60, 48, 35, 22, 12):
        sticker_img.save(
            str(output_path),
            format="WEBP",
            quality=quality,
            method=6,
            lossless=False,
        )
        size = output_path.stat().st_size
        if size <= MAX_STATIC_BYTES:
            return output_path, {
                "animated": False,
                "width": STICKER_SIZE,
                "height": STICKER_SIZE,
                "quality": quality,
                "within_whatsapp_limit": True,
                "limit_bytes": MAX_STATIC_BYTES,
            }

    return output_path, {
        "animated": False,
        "width": STICKER_SIZE,
        "height": STICKER_SIZE,
        "quality": 12,
        "within_whatsapp_limit": output_path.stat().st_size <= MAX_STATIC_BYTES,
        "limit_bytes": MAX_STATIC_BYTES,
    }


def create_animated_sticker(
    input_path: Path,
    output_path: Path,
    fit_mode: str = "contain",
    start_sec: float = 0.0,
    duration_sec: float = 6.0,
) -> Tuple[Path, Dict]:
    """
    Convert a video (MP4, WEBM, MOV, AVI, MKV) or animated GIF into a 512x512 animated WebP <= 500 KB.
    """
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        raise RuntimeError("FFmpeg est requis pour créer des stickers animés.")

    start_sec = max(0.0, start_sec)
    duration_sec = max(0.5, min(MAX_ANIMATED_SECONDS, duration_sec))

    if fit_mode == "cover":
        scale_filter = (
            f"scale={STICKER_SIZE}:{STICKER_SIZE}:force_original_aspect_ratio=increase,"
            f"crop={STICKER_SIZE}:{STICKER_SIZE},format=rgba"
        )
    else:
        scale_filter = (
            f"scale={STICKER_SIZE}:{STICKER_SIZE}:force_original_aspect_ratio=decrease,"
            f"pad={STICKER_SIZE}:{STICKER_SIZE}:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=rgba"
        )

    # Try progressively lighter fps/quality presets until output <= 500 KB
    presets = [
        (15, 75),
        (12, 60),
        (10, 45),
        (8, 32),
        (6, 20),
    ]

    last_err = ""
    for fps, quality in presets:
        vf = f"fps={fps},{scale_filter}"
        cmd = [
            ffmpeg,
            "-y",
            "-ss", f"{start_sec:.2f}",
            "-t", f"{duration_sec:.2f}",
            "-i", str(input_path),
            "-vf", vf,
            "-vcodec", "libwebp",
            "-lossless", "0",
            "-compression_level", "6",
            "-q:v", str(quality),
            "-loop", "0",
            "-an",
            "-vsync", "0",
            str(output_path),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=60, check=False)
        if proc.returncode != 0 or not output_path.exists():
            last_err = (proc.stderr or "").strip()
            continue

        size = output_path.stat().st_size
        if size <= MAX_ANIMATED_BYTES:
            return output_path, {
                "animated": True,
                "width": STICKER_SIZE,
                "height": STICKER_SIZE,
                "fps": fps,
                "quality": quality,
                "duration_sec": duration_sec,
                "within_whatsapp_limit": True,
                "limit_bytes": MAX_ANIMATED_BYTES,
            }

    if output_path.exists() and output_path.stat().st_size > 0:
        return output_path, {
            "animated": True,
            "width": STICKER_SIZE,
            "height": STICKER_SIZE,
            "fps": 6,
            "quality": 20,
            "duration_sec": duration_sec,
            "within_whatsapp_limit": output_path.stat().st_size <= MAX_ANIMATED_BYTES,
            "limit_bytes": MAX_ANIMATED_BYTES,
        }

    raise RuntimeError(f"Échec de la génération du sticker animé : {last_err}")
