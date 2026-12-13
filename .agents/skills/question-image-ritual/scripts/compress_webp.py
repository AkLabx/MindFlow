#!/usr/bin/env python3
"""
Compress an input image to a strict 1:1 square WebP targeting <= 50 KB
without visible editorial quality loss, using Pillow (PIL).
"""
import argparse
import io
import json
import os
from PIL import Image, ImageOps


def center_crop_square(img: Image.Image) -> Image.Image:
    w, h = img.size
    if w == h:
        return img
    side = min(w, h)
    left = (w - side) // 2
    top = (h - side) // 2
    return img.crop((left, top, left + side, top + side))


def encode_webp_bytes(img: Image.Image, quality: int) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format="WEBP", quality=quality, method=6)
    return buf.getvalue()


def compress_to_target(
    input_path: str,
    output_path: str,
    target_min_kb: int = 25,
    target_max_kb: int = 50,
    preferred_size: int = 640,
) -> dict:
    with Image.open(input_path) as raw:
        img = ImageOps.exif_transpose(raw)
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGB")
        elif img.mode == "RGBA":
            bg = Image.new("RGB", img.size, (255, 255, 255))
            bg.paste(img, mask=img.split()[3])
            img = bg

        square = center_crop_square(img)
        max_bytes = target_max_kb * 1024

        best_bytes = None
        best_dim = preferred_size
        best_q = 80

        size_steps = [s for s in (preferred_size, 576, 512, 448) if s <= preferred_size]
        if not size_steps:
            size_steps = [preferred_size]

        for dim in size_steps:
            resized = square.resize((dim, dim), Image.Resampling.LANCZOS)
            lo, hi = 42, 86
            chosen_bytes = None
            chosen_q = lo

            while lo <= hi:
                mid = (lo + hi) // 2
                candidate = encode_webp_bytes(resized, mid)
                if len(candidate) <= max_bytes:
                    chosen_bytes = candidate
                    chosen_q = mid
                    lo = mid + 1
                else:
                    hi = mid - 1

            if chosen_bytes is not None:
                best_bytes = chosen_bytes
                best_dim = dim
                best_q = chosen_q
                break

        if best_bytes is None:
            fallback_dim = min(448, preferred_size)
            resized = square.resize((fallback_dim, fallback_dim), Image.Resampling.LANCZOS)
            best_bytes = encode_webp_bytes(resized, 38)
            best_dim = fallback_dim
            best_q = 38

        os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
        with open(output_path, "wb") as f:
            f.write(best_bytes)

        return {
            "output": output_path,
            "size_bytes": len(best_bytes),
            "size_kb": round(len(best_bytes) / 1024, 2),
            "dimensions": f"{best_dim}x{best_dim}",
            "quality": best_q,
            "within_max_kb": len(best_bytes) <= max_bytes,
            "below_min_note": len(best_bytes) < target_min_kb * 1024,
        }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Crop 1:1 and compress an image to <= target KB WebP."
    )
    parser.add_argument("input", help="Path to source PNG/JPG/WebP")
    parser.add_argument("output", help="Path to output .webp")
    parser.add_argument("--max-kb", type=int, default=50)
    parser.add_argument("--size", type=int, default=640)
    args = parser.parse_args()

    result = compress_to_target(
        args.input,
        args.output,
        target_max_kb=args.max_kb,
        preferred_size=args.size,
    )
    print(json.dumps(result))
