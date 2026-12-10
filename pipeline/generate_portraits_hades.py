import argparse
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from google import genai
from google.genai import types

from env_loader import load_pipeline_keys

IMAGE_MODELS = [
    "gemini-3.1-flash-image",
    "gemini-3-pro-image",
]

PORTRAITS = {
    "portrait_shadow": "Hooded dark-fantasy Shadow rogue assassin wearing an amethyst leather collar and obsidian scarf, one eye glinting coldly under the hood, raising a glowing emerald Viper Dagger near his chin, wry confident smirk, Supergiant Hades comic inked cel-shaded style.",
    "portrait_ranger": "Sharp-eyed gothic Ranger huntress with swept raven hair, bronze pauldrons, crimson leather quiver strap and glowing emerald-gold bow limb over her shoulder, fiercely focused expression, Supergiant Hades graphic novel ink style.",
    "portrait_witch": "Palid aristocratic dark Witch necromancer wearing torn crimson-gold silk vestments and a horned skull circlet, channeling purple chaos flames in one hand, amused arrogant glare, Supergiant Hades inked illustration style.",
    "portrait_hooded_one": "Mysterious gaunt elder sage in a tattered travel-stained indigo cloak and brass clasps, deep shadowed cowl hiding half his weathered bearded face, weary dry-humored expression, gripping an ancient gnarled staff, Supergiant Hades graphic novel ink style.",
    "portrait_count_geonor": "Regal frostbitten nobleman werewolf warlord Count Geonor in cracked steel-and-fur gothic plate armor, silver-streakedmane, glowing icy blue lupine eyes, aristocratic disdainful scowl, Supergiant Hades inked comic bust style.",
    "portrait_jamanra": "Towering lightning-scarred Faridun colossus warlord Jamanra, weathered sandstone-bronze ceremonial mask helm half-broken, glowing crackling golden storm-arcs across his scarred chest and glaive haft, imperious dramatic sneer, Supergiant Hades graphic novel style.",
    "portrait_creg": "Grumpy overworked guild treasury accountant merchant Creg wearing brass spectacles, burgundy velvet ledger coat, holding a glowing Chaos Orb in one ink-stained hand and an overflowing ledger scroll in the other, exasperated expression, Supergiant Hades inked style.",
}


def key_green_background(img: Image.Image) -> Image.Image:
    rgba = np.array(img.convert("RGBA"))
    r = rgba[:, :, 0].astype(np.int16)
    g = rgba[:, :, 1].astype(np.int16)
    b = rgba[:, :, 2].astype(np.int16)
    max_rb = np.maximum(r, b)
    diff = g - max_rb
    bg = (g > 110) & (diff > 32)
    edge = (~bg) & (g > 85) & (diff > 12)
    out = rgba.copy()
    out[bg, 3] = 0
    if np.any(edge):
        out[edge, 1] = np.minimum(out[edge, 1], max_rb[edge]).astype(np.uint8)
        out[edge, 3] = np.clip(255 - (diff[edge] - 12) * 7, 0, 255).astype(np.uint8)
    return Image.fromarray(out, mode="RGBA")


def generate_portrait(pid: str, desc: str, out_dir: Path, force: bool = False):
    out_path = out_dir / f"{pid}.png"
    if out_path.exists() and not force:
        print(f"[portraits] Cached {out_path}")
        return out_path

    gemini_keys, _ = load_pipeline_keys()
    if not gemini_keys:
        raise RuntimeError("No Gemini API keys found")

    prompt = (
        "Draw a dramatic chest-up character dialogue portrait in the exact bold black-ink linework, "
        "sharp angular shadows, and vivid jewel-toned painterly shading style of Supergiant Games' Hades. "
        f"Subject: {desc} "
        "Isolate the character cleanly against a 100% flat solid chroma-key bright green (#00FF00) background with ZERO "
        "background scenery, ZERO UI frames, ZERO text, and ZERO green cast shadows on the character. "
        "Keep full shoulders, head, and foreground weapon cleanly inside the frame margins with a crisp dramatic rim highlight."
    )

    last_err = None
    for idx, key in enumerate(gemini_keys):
        client = genai.Client(api_key=key)
        for model_name in IMAGE_MODELS:
            try:
                res = client.models.generate_content(
                    model=model_name,
                    contents=[prompt],
                    config=types.GenerateContentConfig(
                        response_modalities=["IMAGE"],
                        image_config=types.ImageConfig(aspect_ratio="3:4"),
                    ),
                )
                for part in (getattr(res, "parts", None) or []):
                    if getattr(part, "inline_data", None) is not None:
                        raw = part.as_image()
                        # Convert google-genai image bytes cleanly via temp PIL load if needed
                        tmp_path = out_dir / f"_raw_{pid}.png"
                        out_dir.mkdir(parents=True, exist_ok=True)
                        raw.save(str(tmp_path))
                        keyed = key_green_background(Image.open(tmp_path))
                        keyed = keyed.resize((512, 682), Image.Resampling.LANCZOS)
                        keyed.save(out_path)
                        tmp_path.unlink(missing_ok=True)
                        print(f"[portraits] Saved {out_path} via {model_name} (key #{idx+1})")
                        return out_path
            except Exception as err:
                last_err = err
                err_s = str(err).lower()
                print(f"[portraits] {pid} {model_name} (key #{idx+1}) error: {err}")
                if any(tok in err_s for tok in ("quota", "429", "resource_exhausted", "api_key", "api key", "401", "403", "unauthenticated", "access_token")):
                    break
    raise RuntimeError(f"Failed to generate portrait {pid}: {last_err}")


def main():
    parser = argparse.ArgumentParser(description="Generate Hades-style inked character dialogue portraits")
    parser.add_argument("--only", default="", help="Comma-separated portrait IDs to generate")
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--out-dir", default="assets/portraits")
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    targets = [x.strip() for x in args.only.split(",") if x.strip()] if args.only else list(PORTRAITS.keys())
    for pid in targets:
        if pid not in PORTRAITS:
            print(f"Unknown portrait ID: {pid}", file=sys.stderr)
            sys.exit(1)
        generate_portrait(pid, PORTRAITS[pid], out_dir, force=args.force)


if __name__ == "__main__":
    main()
