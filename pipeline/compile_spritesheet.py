import argparse
import json
from pathlib import Path
from typing import Dict, List, Tuple
import numpy as np
from PIL import Image


def load_palette(hex_path: Path) -> Tuple[np.ndarray, Tuple[int, int, int]]:
    colors = []
    for raw in hex_path.read_text(encoding="utf-8").splitlines():
        h = raw.strip().lstrip("#")
        if len(h) == 6:
            colors.append([int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)])
    if not colors:
        raise ValueError(f"Empty palette: {hex_path}")
    arr = np.array(colors, dtype=np.float32)
    outline = tuple(int(c) for c in arr[0])
    return arr, outline


def weighted_rgb_quantize(rgb: np.ndarray, alpha: np.ndarray, palette: np.ndarray) -> np.ndarray:
    """Fast perceptual-weighted RGB nearest-neighbor quantization strictly onto palette."""
    out = np.zeros_like(rgb, dtype=np.uint8)
    mask = alpha > 0
    if not np.any(mask):
        return out
    fg = rgb[mask].astype(np.float32)
    # Redmean-weighted Euclidean distance in RGB
    diff = fg[:, None, :] - palette[None, :, :]
    rmean = (fg[:, None, 0] + palette[None, :, 0]) * 0.5
    weights_r = 2.0 + rmean / 256.0
    weights_g = 4.0
    weights_b = 2.0 + (255.0 - rmean) / 256.0
    dist = weights_r * (diff[:, :, 0] ** 2) + weights_g * (diff[:, :, 1] ** 2) + weights_b * (diff[:, :, 2] ** 2)
    best_idx = np.argmin(dist, axis=1)
    out[mask] = palette[best_idx].astype(np.uint8)
    return out


def post_process_frame(img: Image.Image, palette: np.ndarray, outline_rgb: Tuple[int, int, int], alpha_thresh: int = 128, add_outline: bool = True) -> Image.Image:
    rgba = np.array(img.convert("RGBA"))
    alpha = rgba[:, :, 3]
    binary_alpha = np.where(alpha >= alpha_thresh, 255, 0).astype(np.uint8)

    # Quantize foreground colors strictly to master palette
    q_rgb = weighted_rgb_quantize(rgba[:, :, :3], binary_alpha, palette)
    out = np.zeros_like(rgba, dtype=np.uint8)
    fg_mask = binary_alpha > 0
    out[fg_mask, :3] = q_rgb[fg_mask]
    out[fg_mask, 3] = 255

    if add_outline:
        h, w = binary_alpha.shape
        opaque = fg_mask
        up = np.zeros_like(opaque)
        down = np.zeros_like(opaque)
        left = np.zeros_like(opaque)
        right = np.zeros_like(opaque)
        up[1:, :] = opaque[:-1, :]
        down[:-1, :] = opaque[1:, :]
        left[:, 1:] = opaque[:, :-1]
        right[:, :-1] = opaque[:, 1:]
        outline_mask = (~opaque) & (up | down | left | right)

        # Selective outlining (sel-out): 35% of darkest adjacent pixel snapped toward outline color
        if np.any(outline_mask):
            ys, xs = np.where(outline_mask)
            for y, x in zip(ys, xs):
                nbrs = []
                if y > 0 and opaque[y - 1, x]:
                    nbrs.append(out[y - 1, x, :3])
                if y + 1 < h and opaque[y + 1, x]:
                    nbrs.append(out[y + 1, x, :3])
                if x > 0 and opaque[y, x - 1]:
                    nbrs.append(out[y, x - 1, :3])
                if x + 1 < w and opaque[y, x + 1]:
                    nbrs.append(out[y, x + 1, :3])
                if nbrs:
                    avg_col = np.mean(nbrs, axis=0) * 0.28 + np.array(outline_rgb) * 0.72
                    # Snap outline pixel onto palette too for strict zero-off-palette discipline
                    q_out = weighted_rgb_quantize(avg_col.reshape(1, 1, 3), np.array([[255]], dtype=np.uint8), palette)[0, 0]
                    out[y, x, :3] = q_out
                    out[y, x, 3] = 255

    return Image.fromarray(out, mode="RGBA")


def compile_actor_sheet(
    asset_id: str,
    frames_dir: Path,
    normal_dir: Path,
    palette_path: Path,
    art_bible_path: Path,
    out_sheet: Path,
    out_normal_sheet: Path,
    out_json: Path,
    qc_gif: Path,
    floor_tile_path: Path = None,
):
    bible = json.loads(art_bible_path.read_text(encoding="utf-8"))
    palette, outline_rgb = load_palette(palette_path)
    alpha_thresh = bible["pixel_rules"]["binary_alpha_threshold"]
    directions: List[str] = bible["camera"]["directions"]
    anims: Dict[str, dict] = bible["animations"]

    max_cols = max(a["frames"] for a in anims.values())
    rows_meta = {}
    row_list = []

    sample_path = next(frames_dir.glob("*.png"))
    with Image.open(sample_path) as sample_im:
        cell_w, cell_h = sample_im.size

    for anim_name, cfg in anims.items():
        n_frames = cfg["frames"]
        for d in directions:
            key = f"{anim_name}_{d}"
            frames = []
            normals = []
            for f_idx in range(n_frames):
                fpath = frames_dir / f"{anim_name}_{d}_{f_idx:02d}.png"
                if not fpath.exists():
                    raise FileNotFoundError(f"Missing rendered frame: {fpath}")
                proc = post_process_frame(Image.open(fpath), palette, outline_rgb, alpha_thresh=alpha_thresh, add_outline=True)
                frames.append(proc)

                npath = normal_dir / f"{anim_name}_{d}_{f_idx:02d}.png"
                if npath.exists():
                    n_im = Image.open(npath).convert("RGBA")
                    n_arr = np.array(n_im)
                    n_arr[:, :, 3] = np.array(proc)[:, :, 3]
                    normals.append(Image.fromarray(n_arr, mode="RGBA"))
                else:
                    normals.append(Image.new("RGBA", (cell_w, cell_h), (128, 128, 255, 0)))

            row_idx = len(row_list)
            rows_meta[key] = {
                "row": row_idx,
                "frames": n_frames,
                "fps": cfg["fps"],
            }
            row_list.append((key, frames, normals))

    total_rows = len(row_list)
    sheet_w = max_cols * cell_w
    sheet_h = total_rows * cell_h
    sheet = Image.new("RGBA", (sheet_w, sheet_h), (0, 0, 0, 0))
    nsheet = Image.new("RGBA", (sheet_w, sheet_h), (0, 0, 0, 0))

    for r_idx, (_, frames, normals) in enumerate(row_list):
        for c_idx, (fr, nr) in enumerate(zip(frames, normals)):
            sheet.paste(fr, (c_idx * cell_w, r_idx * cell_h))
            nsheet.paste(nr, (c_idx * cell_w, r_idx * cell_h))

    out_sheet.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_sheet)
    if normal_dir.exists():
        nsheet.save(out_normal_sheet)

    meta = {
        "id": asset_id,
        "cellWidth": cell_w,
        "cellHeight": cell_h,
        "cols": max_cols,
        "rows": total_rows,
        "pivot": bible["pixel_rules"]["pivot"],
        "directions": directions,
        "animations": rows_meta,
    }
    out_json.write_text(json.dumps(meta, indent=2), encoding="utf-8")

    # Export Mandatory Visual QC Gate #2: 4x nearest-neighbor animated preview GIF
    qc_frames = []
    if floor_tile_path and floor_tile_path.exists():
        tile = Image.open(floor_tile_path).convert("RGBA").resize((cell_w, cell_h), Image.Resampling.NEAREST)
    else:
        tile = Image.new("RGBA", (cell_w, cell_h), (34, 30, 44, 255))
        # Subtle pixel checkerboard backdrop
        t_arr = np.array(tile)
        yy, xx = np.indices((cell_h, cell_w))
        chk = ((xx // 8) + (yy // 8)) % 2 == 0
        t_arr[chk] = [44, 39, 56, 255]
        tile = Image.fromarray(t_arr, mode="RGBA")

    preview_rows = [r for r in row_list if r[0].startswith(("idle_S", "walk_S", "walk_E", "attack_S", "death_S"))]
    if not preview_rows:
        preview_rows = row_list[:4]

    for _, frames, _ in preview_rows:
        for fr in frames:
            bg = tile.copy()
            bg.alpha_composite(fr)
            up4 = bg.resize((cell_w * 4, cell_h * 4), Image.Resampling.NEAREST).convert("P", palette=Image.Palette.ADAPTIVE)
            qc_frames.append(up4)

    qc_gif.parent.mkdir(parents=True, exist_ok=True)
    qc_frames[0].save(
        qc_gif,
        save_all=True,
        append_images=qc_frames[1:],
        duration=110,
        loop=0,
    )
    print(f"[compile] Packed {out_sheet} ({sheet_w}x{sheet_h}, {total_rows} rows) + {qc_gif}")


def main():
    parser = argparse.ArgumentParser(description="Compile Blender pixel frames into palette-locked spritesheet + QC GIF")
    parser.add_argument("--id", required=True)
    parser.add_argument("--work-dir")
    parser.add_argument("--palette", default="refs/palette.hex")
    parser.add_argument("--bible", default="config/art_bible.json")
    parser.add_argument("--out-dir", default="assets/sprites")
    parser.add_argument("--qc-dir", default="pipeline/qc")
    parser.add_argument("--floor-tile", default="")
    args = parser.parse_args()

    wdir = Path(args.work_dir or f"pipeline/work/{args.id}")
    odir = Path(args.out_dir)
    qdir = Path(args.qc_dir)
    compile_actor_sheet(
        asset_id=args.id,
        frames_dir=wdir / "frames",
        normal_dir=wdir / "frames_normal",
        palette_path=Path(args.palette),
        art_bible_path=Path(args.bible),
        out_sheet=odir / f"{args.id}_sheet.png",
        out_normal_sheet=odir / f"{args.id}_normal_sheet.png",
        out_json=odir / f"{args.id}_sheet.json",
        qc_gif=qdir / f"qc_{args.id}_4x.gif",
        floor_tile_path=Path(args.floor_tile) if args.floor_tile else None,
    )


if __name__ == "__main__":
    main()
