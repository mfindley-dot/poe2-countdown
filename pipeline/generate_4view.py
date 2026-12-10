import argparse
import sys
from pathlib import Path
from PIL import Image
from google import genai
from google.genai import types

from env_loader import load_pipeline_keys

IMAGE_MODELS = [
    "gemini-3.1-flash-image",
    "gemini-3-pro-image",
    "gemini-3.1-flash-image-preview",
]


def call_gemini_image(contents, out_path: Path, aspect_ratio: str = "16:9"):
    gemini_keys, _ = load_pipeline_keys()
    if not gemini_keys:
        raise RuntimeError("No Gemini API keys found in environment or sibling .env")

    last_err = None
    for idx, key in enumerate(gemini_keys):
        client = genai.Client(api_key=key)
        for model_name in IMAGE_MODELS:
            try:
                cfg = types.GenerateContentConfig(
                    response_modalities=["IMAGE"],
                    image_config=types.ImageConfig(aspect_ratio=aspect_ratio),
                )
                res = client.models.generate_content(
                    model=model_name,
                    contents=contents,
                    config=cfg,
                )
                for part in (getattr(res, "parts", None) or []):
                    if getattr(part, "inline_data", None) is not None:
                        img = part.as_image()
                        out_path.parent.mkdir(parents=True, exist_ok=True)
                        img.save(str(out_path))
                        print(f"[generate_4view] Saved {out_path} via {model_name} (key #{idx+1})")
                        return out_path
            except Exception as err:
                last_err = err
                err_s = str(err).lower()
                print(f"[generate_4view] {model_name} (key #{idx+1}) error: {err}")
                if "not found" in err_s or "not supported" in err_s:
                    continue
                if any(tok in err_s for tok in ("quota", "429", "resource_exhausted", "api_key", "api key", "401", "403", "unauthenticated", "access_token")):
                    break
    raise RuntimeError(f"All Gemini image generation attempts failed: {last_err}")


def generate_style_anchor(out_path: Path):
    prompt = (
        "Studio concept art turnaround sheet (16:9 wide) showing 3 stylized gothic dark-fantasy RPG heroes side-by-side "
        "on a solid flat dark slate background (#1f1a29) with ZERO text and ZERO borders: "
        "(1) agile hooded Shadow assassin dual-wielding glowing green Viper Daggers, dark amethyst cloak; "
        "(2) agile bronze-leather Ranger holding a large glowing crimson-gold bow; "
        "(3) crimson-robed Witch holding a curved bone skull staff. "
        "Chunky stylized 1:2.6 head-to-body heroic proportions, thick crisp silhouettes, bold saturated color blocking, "
        "oversized readable weapons and boots, clean cel-shaded surfaces with no noisy micro-grime or thin hair wisps, "
        "even softbox lighting so colors pop crisply at 64x64 pixel-art scale."
    )
    return call_gemini_image([prompt], out_path, aspect_ratio="16:9")


def generate_4view_turnaround(asset_id: str, description: str, anchor_path: Path, out_path: Path):
    prompt = (
        "Generate a wide 16:9 studio character turnaround sheet with 4 cleanly separated orthographic views arranged "
        "strictly left-to-right in this exact order: Front view, Left Profile view, Back view, Right Profile view, "
        "on a solid flat pure chroma-key green (#00FF00) background with ZERO text, ZERO labels, ZERO grid lines, and ZERO borders. "
        "Match the exact chunky stylized proportions (1:2.6 head-to-body ratio), bold readable silhouette, and gothic dark-fantasy "
        "color harmony of the attached style reference image. "
        f"Subject: {description}. "
        "Neutral combat-ready A-pose stance with clear gap between arms and torso and legs slightly parted, "
        "oversized readable hands, boots, and weapon silhouette (no thin floating tendrils or tiny filigree that vanish at 64px). "
        "Flat, even studio softbox lighting with zero floor shadows, exact same height and baseline alignment across all 4 views."
    )
    contents = []
    if anchor_path.exists():
        contents.append(Image.open(anchor_path))
    contents.append(prompt)
    return call_gemini_image(contents, out_path, aspect_ratio="16:9")


def main():
    parser = argparse.ArgumentParser(description="Generate style anchor or 4-view turnaround via Gemini Image")
    parser.add_argument("--anchor", action="store_true", help="Generate refs/style_anchor.png")
    parser.add_argument("--id", help="Asset ID")
    parser.add_argument("--desc", help="Subject description")
    parser.add_argument("--anchor-path", default="refs/style_anchor.png")
    parser.add_argument("--out", help="Output PNG path")
    args = parser.parse_args()

    if args.anchor:
        out = Path(args.out or "refs/style_anchor.png")
        generate_style_anchor(out)
        return

    if not args.id or not args.desc:
        print("Error: --id and --desc required unless --anchor is specified", file=sys.stderr)
        sys.exit(1)

    out = Path(args.out or f"pipeline/work/{args.id}/turnaround_raw.png")
    generate_4view_turnaround(args.id, args.desc, Path(args.anchor_path), out)


if __name__ == "__main__":
    main()
