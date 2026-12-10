import os
from pathlib import Path
from typing import List, Optional, Tuple


DEFAULT_SIBLING_ENV = Path(r"p:\Vibe Coding Projects\OFA_Online\.env")


def _parse_env_file(path: Path) -> dict:
    data = {}
    if not path.exists():
        return data
    for raw in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        v = v.strip().strip('"').strip("'")
        if v and not v.startswith("your_"):
            data[k] = v
    return data


def load_pipeline_keys() -> Tuple[List[str], Optional[str]]:
    """
    Loads ordered Gemini API keys and Meshy API key from environment variables
    and local dev .env without logging secret values.
    """
    file_env = _parse_env_file(DEFAULT_SIBLING_ENV)

    gemini_var_names = [
        "GLG_GEMINI_API_KEY",
        "GEMINI_API_KEY_GLG",
        "GUILD_GEMINI_API_KEY",
        "POE2_GEMINI_API_KEY",
        "GEMINI_API_KEY",
        "GEMINI_API_KEY_PROD",
        "GEMINI_API_KEY_BACKUP",
        "GEMINI_API_KEY_FALLBACK",
    ]
    seen = set()
    gemini_keys: List[str] = []
    # Prefer real AI Studio keys (AIza...) from sibling .env or OS env before session tokens
    raw_candidates: List[str] = []
    for name in gemini_var_names:
        for src in (file_env.get(name), os.environ.get(name)):
            if src and src.strip():
                raw_candidates.append(src.strip())
    raw_candidates.sort(key=lambda k: 0 if k.startswith("AIza") else 1)
    for val in raw_candidates:
        if val not in seen:
            seen.add(val)
            gemini_keys.append(val)

    meshy_key = os.environ.get("MESHY_API_KEY") or file_env.get("MESHY_API_KEY")
    return gemini_keys, (meshy_key.strip() if meshy_key else None)
