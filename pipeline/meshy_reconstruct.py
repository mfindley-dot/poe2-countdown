import argparse
import base64
import json
import sys
import time
from pathlib import Path
from typing import Dict, List
import requests

from env_loader import load_pipeline_keys

MESHY_BASE = "https://api.meshy.ai/openapi/v2"
MODEL_CANDIDATES = ["meshy-7.5", "meshy-6", "meshy-5", "latest"]


def file_to_data_uri(path: Path) -> str:
    raw = path.read_bytes()
    b64 = base64.b64encode(raw).decode("ascii")
    return f"data:image/png;base64,{b64}"


def submit_multi_image(view_paths: List[Path], headers: Dict[str, str], prompt_hint: str) -> str:
    data_uris = [file_to_data_uri(p) for p in view_paths]
    last_err = None
    for ai_model in MODEL_CANDIDATES:
        payload = {
            "image_urls": data_uris,
            "ai_model": ai_model,
            "should_texture": True,
            "should_remesh": True,
            "topology": "quad",
            "target_polycount": 18000,
            "enable_pbr": True,
            "texture_prompt": prompt_hint,
        }
        # Always include texture_model when should_texture is True
        payload["texture_model"] = "meshy-7"
        res = requests.post(f"{MESHY_BASE}/multi-image-to-3d", headers=headers, json=payload, timeout=45)
        if res.status_code in (200, 201, 202):
            body = res.json()
            task_id = body.get("result") or body.get("id")
            if task_id:
                print(f"[meshy] Submitted multi-image-to-3d task={task_id} (ai_model={ai_model})")
                return task_id
        # Fallback if model enum rejected by current API tier
        err_txt = res.text[:300]
        last_err = f"HTTP {res.status_code}: {err_txt}"
        print(f"[meshy] Attempt ai_model={ai_model} failed -> {last_err}")
        if res.status_code in (401, 402, 403):
            raise RuntimeError(f"Meshy auth/billing error: {last_err}")
    raise RuntimeError(f"Meshy submission failed across all models: {last_err}")


def poll_task(task_id: str, headers: Dict[str, str], timeout_s: int = 420) -> dict:
    deadline = time.time() + timeout_s
    last_pct = -1
    while time.time() < deadline:
        res = requests.get(f"{MESHY_BASE}/tasks/{task_id}", headers=headers, timeout=30)
        if res.status_code != 200:
            time.sleep(4)
            continue
        data = res.json()
        status = data.get("status", "UNKNOWN")
        pct = data.get("progress", 0)
        if pct != last_pct:
            print(f"[meshy] task={task_id} status={status} progress={pct}%")
            last_pct = pct
        if status == "SUCCEEDED":
            return data
        if status in ("FAILED", "CANCELED", "EXPIRED"):
            raise RuntimeError(f"Meshy task {task_id} {status}: {data.get('task_error') or data}")
        time.sleep(5)
    raise TimeoutError(f"Meshy task {task_id} timed out after {timeout_s}s")


def download_glb(task_data: dict, out_glb: Path):
    out_obj = task_data.get("output") if isinstance(task_data.get("output"), dict) else task_data
    glb_url = (out_obj.get("model_urls") or {}).get("glb") or (task_data.get("model_urls") or {}).get("glb")
    if not glb_url:
        raise RuntimeError(f"No glb URL in Meshy response: {task_data}")
    res = requests.get(glb_url, timeout=120)
    res.raise_for_status()
    out_glb.parent.mkdir(parents=True, exist_ok=True)
    out_glb.write_bytes(res.content)
    print(f"[meshy] Downloaded GLB -> {out_glb} ({len(res.content) // 1024} KB)")


def process_one(asset_id: str, work_dir: Path, prompt_hint: str, headers: Dict[str, str]):
    out_glb = work_dir / f"{asset_id}.glb"
    if out_glb.exists() and out_glb.stat().st_size > 10000:
        print(f"[meshy] Reusing cached GLB: {out_glb}")
        return out_glb
    views = [work_dir / f"{v}.png" for v in ("front", "left", "back", "right")]
    missing = [str(p) for p in views if not p.exists()]
    if missing:
        raise FileNotFoundError(f"Missing 4-view slices for {asset_id}: {missing}")
    task_id = submit_multi_image(views, headers, prompt_hint)
    (work_dir / "meshy_task_id.txt").write_text(task_id, encoding="utf-8")
    data = poll_task(task_id, headers)
    download_glb(data, out_glb)
    return out_glb


def main():
    parser = argparse.ArgumentParser(description="Meshy API v2 4-view reconstruction to GLB")
    parser.add_argument("--id", required=True)
    parser.add_argument("--work-dir")
    parser.add_argument("--prompt", default="stylized chunky gothic fantasy game character, crisp color blocking, bold readable shading, no noisy micro-grime")
    args = parser.parse_args()

    _, meshy_key = load_pipeline_keys()
    if not meshy_key:
        print("Error: MESHY_API_KEY not found", file=sys.stderr)
        sys.exit(1)

    headers = {"Authorization": f"Bearer {meshy_key}", "Content-Type": "application/json"}
    wdir = Path(args.work_dir or f"pipeline/work/{args.id}")
    process_one(args.id, wdir, args.prompt, headers)


if __name__ == "__main__":
    main()
