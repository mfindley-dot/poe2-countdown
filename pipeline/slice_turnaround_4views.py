import argparse
from pathlib import Path
import numpy as np
from PIL import Image


def remove_chroma_green(rgba: np.ndarray) -> np.ndarray:
    """Removes solid chroma-key green (#00FF00) background cleanly with despill."""
    r = rgba[:, :, 0].astype(np.int16)
    g = rgba[:, :, 1].astype(np.int16)
    b = rgba[:, :, 2].astype(np.int16)
    max_rb = np.maximum(r, b)
    green_dom = g - max_rb

    # Clear pure green background and edge halo
    is_bg = (g > 110) & (green_dom > 35)
    soft_edge = (~is_bg) & (g > 90) & (green_dom > 15)

    out = rgba.copy()
    out[is_bg, 3] = 0
    # Despill fringe pixels
    if np.any(soft_edge):
        out[soft_edge, 1] = np.minimum(out[soft_edge, 1], max_rb[soft_edge]).astype(np.uint8)
        out[soft_edge, 3] = np.clip(255 - (green_dom[soft_edge] - 15) * 6, 0, 255).astype(np.uint8)
    return out


def find_four_view_segments(alpha: np.ndarray):
    """Finds 3 optimal minimum-ink valley split columns separating 4 views left-to-right."""
    h, w = alpha.shape
    col_density = (alpha > 40).sum(axis=0).astype(np.float32)

    def best_split(lo_frac: float, hi_frac: float) -> int:
        lo = max(1, int(w * lo_frac))
        hi = min(w - 1, int(w * hi_frac))
        sub = col_density[lo:hi]
        min_val = float(sub.min())
        # Prefer the midpoint of zero/minimum-ink valley run so cuts sit dead-center in whitespace
        valley_idxs = np.where(sub <= min_val + 1.5)[0]
        if len(valley_idxs) > 0:
            mid = int(np.median(valley_idxs))
            return lo + mid
        return lo + int(np.argmin(sub))

    s1 = best_split(0.16, 0.36)
    s2 = best_split(max(s1 / float(w) + 0.14, 0.40), 0.62)
    s3 = best_split(max(s2 / float(w) + 0.14, 0.64), 0.86)
    return [(0, s1), (s1, s2), (s2, s3), (s3, w)]


def slice_4views(raw_path: Path, out_dir: Path, target_size: int = 1024):
    img = Image.open(raw_path).convert("RGBA")
    arr = np.array(img)
    keyed = remove_chroma_green(arr)
    alpha = keyed[:, :, 3]
    segments = find_four_view_segments(alpha)

    names = ["front", "left", "back", "right"]
    out_dir.mkdir(parents=True, exist_ok=True)
    thumbs = []

    # Shared uniform baseline height scaling across all 4 views
    bboxes = []
    max_span = 1
    for x0, x1 in segments:
        sub_alpha = alpha[:, x0:x1] > 40
        ys, xs = np.where(sub_alpha)
        if len(ys) == 0:
            bboxes.append((x0, 0, x1, arr.shape[0]))
            continue
        y0, y1 = int(ys.min()), int(ys.max()) + 1
        rx0, rx1 = x0 + int(xs.min()), x0 + int(xs.max()) + 1
        bboxes.append((rx0, y0, rx1, y1))
        max_span = max(max_span, rx1 - rx0, y1 - y0)

    usable = int(target_size * 0.84)
    scale = usable / float(max_span)
    baseline_y = int(target_size * 0.92)

    for name, (x0, y0, x1, y1) in zip(names, bboxes):
        crop = Image.fromarray(keyed[y0:y1, x0:x1], mode="RGBA")
        nw = max(1, int(round(crop.width * scale)))
        nh = max(1, int(round(crop.height * scale)))
        resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)

        # Composite onto solid dark slate neutral background for Meshy multi-view consistency
        canvas = Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
        px = (target_size - nw) // 2
        py = max(16, baseline_y - nh)
        canvas.alpha_composite(resized, (px, py))
        canvas.save(out_dir / f"{name}.png")

        thumb = Image.new("RGBA", (256, 256), (34, 30, 44, 255))
        thumb.alpha_composite(canvas.resize((256, 256), Image.Resampling.LANCZOS))
        thumbs.append(thumb)

    # Save 2x2 QC contact sheet
    qc = Image.new("RGBA", (512, 512), (20, 16, 28, 255))
    qc.paste(thumbs[0], (0, 0))
    qc.paste(thumbs[1], (256, 0))
    qc.paste(thumbs[2], (0, 256))
    qc.paste(thumbs[3], (256, 256))
    qc.save(out_dir / "qc_4views.png")
    print(f"[slice_4views] Sliced {raw_path.name} -> {out_dir} (4x {target_size}x{target_size} + qc_4views.png)")


def main():
    parser = argparse.ArgumentParser(description="Slice 16:9 4-view chroma turnaround into 4 centered PNGs")
    parser.add_argument("--input", required=True, help="Raw 4-view PNG path")
    parser.add_argument("--out-dir", required=True, help="Output directory")
    parser.add_argument("--size", type=int, default=1024)
    args = parser.parse_args()
    slice_4views(Path(args.input), Path(args.out_dir), target_size=args.size)


if __name__ == "__main__":
    main()
