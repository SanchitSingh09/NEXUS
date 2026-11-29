"""Server-side image validation, EXIF stripping, quality diagnostics, and gentle preprocessing."""

from __future__ import annotations

import io
from dataclasses import dataclass, field
from typing import Any

from PIL import Image, ImageEnhance, ImageFilter, ImageOps, ImageStat, UnidentifiedImageError

MAX_IMAGE_PIXELS = 24_000_000
MAX_IMAGE_EDGE = 6000
TARGET_MAX_EDGE = 2048
MIN_USABLE_EDGE = 200


@dataclass
class PreprocessedImage:
    clean_bytes: bytes
    mime_type: str
    width: int
    height: int
    original_width: int
    original_height: int
    quality_issues: list[str] = field(default_factory=list)
    quality_warnings: list[str] = field(default_factory=list)


class ImageValidationError(ValueError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def preprocess_handwritten_image(raw_bytes: bytes, *, rotation_deg: int = 0) -> PreprocessedImage:
    """
    Validate, strip EXIF/GPS metadata, detect readability issues, and gently enhance
    handwritten photographs without destroying thin strokes or punctuation.
    """
    if not raw_bytes:
        raise ImageValidationError("EMPTY_IMAGE", "Uploaded image is empty.")

    Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS
    try:
        with Image.open(io.BytesIO(raw_bytes)) as probe:
            probe.verify()
        img = Image.open(io.BytesIO(raw_bytes))
        img.load()
    except Image.DecompressionBombError as exc:
        raise ImageValidationError("IMAGE_TOO_LARGE", "Image pixel count exceeds safe processing limits.") from exc
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise ImageValidationError("CORRUPTED_IMAGE", "Image file is corrupted or cannot be decoded.") from exc

    # Normalize orientation from EXIF before stripping all metadata
    img = ImageOps.exif_transpose(img)
    if rotation_deg in (90, 180, 270):
        img = img.rotate(-rotation_deg, expand=True)

    orig_w, orig_h = img.size
    if orig_w < 64 or orig_h < 64:
        raise ImageValidationError("IMAGE_TOO_SMALL", "Image dimensions are too small to contain legible handwriting.")
    if orig_w > MAX_IMAGE_EDGE or orig_h > MAX_IMAGE_EDGE:
        raise ImageValidationError("IMAGE_DIMENSIONS_EXCEEDED", f"Image dimensions exceed {MAX_IMAGE_EDGE}px limit.")

    # Convert to clean RGB (strips EXIF, GPS, ICC device identifiers)
    if img.mode != "RGB":
        img = img.convert("RGB")

    # Quality diagnostics on grayscale copy
    gray = img.convert("L")
    stat = ImageStat.Stat(gray)
    mean_brightness = float(stat.mean[0])
    stddev_contrast = float(stat.stddev[0])
    edge_stat = ImageStat.Stat(gray.filter(ImageFilter.FIND_EDGES))
    edge_stddev = float(edge_stat.stddev[0])

    quality_issues: list[str] = []
    quality_warnings: list[str] = []

    if min(orig_w, orig_h) < 400:
        quality_issues.append("low_resolution")
        quality_warnings.append("Image resolution is low; small handwriting may be difficult to read.")
    if mean_brightness < 45:
        quality_issues.append("poor_illumination")
        quality_warnings.append("Image appears dark; brighter lighting improves transcription accuracy.")
    elif mean_brightness > 238:
        quality_issues.append("severe_glare")
        quality_warnings.append("Image may have excessive glare or overexposure.")
    if stddev_contrast < 22:
        quality_issues.append("low_contrast")
        quality_warnings.append("Low contrast between ink and paper detected.")
    if edge_stddev < 12:
        quality_issues.append("blurry")
        quality_warnings.append("The handwriting in this image may be blurry or out of focus.")

    # Gentle resize for Gemini inline payload efficiency while preserving legibility
    if max(orig_w, orig_h) > TARGET_MAX_EDGE:
        img.thumbnail((TARGET_MAX_EDGE, TARGET_MAX_EDGE), Image.Resampling.LANCZOS)

    # Apply gentle contrast/brightness enhancement only when needed; never aggressive thresholding
    if "low_contrast" in quality_issues or "poor_illumination" in quality_issues:
        img = ImageOps.autocontrast(img, cutoff=0.5)
        img = ImageEnhance.Contrast(img).enhance(1.15)

    out_buf = io.BytesIO()
    img.save(out_buf, format="JPEG", quality=90, optimize=True)
    final_w, final_h = img.size

    return PreprocessedImage(
        clean_bytes=out_buf.getvalue(),
        mime_type="image/jpeg",
        width=final_w,
        height=final_h,
        original_width=orig_w,
        original_height=orig_h,
        quality_issues=quality_issues,
        quality_warnings=quality_warnings,
    )
