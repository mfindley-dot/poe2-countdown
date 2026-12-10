import base64
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))
from env_loader import load_pipeline_keys  # noqa: E402

OUT_DIR = ROOT / "assets" / "images" / "ui"
OUT_DIR.mkdir(parents=True, exist_ok=True)

ASSETS = [
    (
        "guild_sanctum_bg.png",
        (
            "Wide 16:9 dark gothic fantasy architectural interior of an ancient obsidian stone "
            "treasury vault inspired by Path of Exile 2. Towering carved basalt arches, hammered "
            "antique brass filigree trim, distant warm flickering iron braziers along the far "
            "edges, subtle drifting golden dust motes in volumetric light shafts. Keep the central "
            "60% of the composition deeply shadowed, calm, and low-contrast so foreground UI cards "
            "and typography read effortlessly. Painterly dark-fantasy concept art, zero text, "
            "zero logos, zero characters, zero UI elements."
        ),
    ),
    (
        "chambers_hearth_bg.png",
        (
            "Wide 16:9 dark gothic fantasy private chamber interior inspired by Path of Exile 2. "
            "Weathered dark oak wainscoting, recessed stone hearth casting a warm amber glow from "
            "the lower corners, wrought-iron candle sconces along the side walls, subtle velvet "
            "drapery and moody volumetric atmosphere. Deeply vignetted dark center for crisp UI "
            "readability. High-craft painterly dark-fantasy concept art, zero text, zero logos, "
            "zero characters, zero frames or UI."
        ),
    ),
    (
        "game_keyart_bg.png",
        (
            "Wide 16:9 AAA dark gothic fantasy action-RPG title screen key art backdrop inspired by "
            "Path of Exile 2 Acts 1 and 2. Left 45% is deep obsidian twilight framing weathered gothic "
            "cathedral masonry in calm, low-contrast shadow ideal for left-aligned menu typography. "
            "Right 55% opens into a dramatic misty horizon blending frost-lit Ogham pine silhouettes "
            "and distant golden Vastiri desert temple spires under a storm-lit sky with subtle "
            "drifting golden embers. Painterly studio concept art, zero text, zero logos, zero "
            "characters, zero UI elements."
        ),
    ),
]


def generate_image(prompt: str, out_path: Path, keys: list) -> None:
    if out_path.exists() and out_path.stat().st_size > 20000:
        print(f"[SKIP] {out_path.name} already exists ({out_path.stat().st_size:,} bytes)")
        return
    models = ["gemini-3.1-flash-image", "gemini-nano-banana-3", "gemini-3-pro-image"]
    payload = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"responseModalities": ["IMAGE", "TEXT"]},
    }
    raw = json.dumps(payload).encode("utf-8")

    for model in models:
        for key in keys:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={key}"
            req = urllib.request.Request(url, data=raw, headers={"Content-Type": "application/json"})
            try:
                with urllib.request.urlopen(req, timeout=90) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
                for part in parts:
                    inline = part.get("inlineData") or part.get("inline_data")
                    if inline and inline.get("data"):
                        out_path.write_bytes(base64.b64decode(inline["data"]))
                        print(f"[OK] Generated {out_path.name} via {model} ({out_path.stat().st_size:,} bytes)")
                        return
            except urllib.error.HTTPError as err:
                print(f"[WARN] {model} HTTP {err.code}: {err.read().decode('utf-8', 'ignore')[:180]}")
            except Exception as err:
                print(f"[WARN] {model} error: {err}")
    raise RuntimeError(f"Failed generating {out_path.name}")


def main() -> None:
    keys, _ = load_pipeline_keys()
    if not keys:
        raise SystemExit("No GEMINI_API_KEY available.")
    for filename, prompt in ASSETS:
        generate_image(prompt, OUT_DIR / filename, keys)


if __name__ == "__main__":
    main()
