import concurrent.futures
import io
from pathlib import Path
import numpy as np
from PIL import Image
import requests

from env_loader import load_pipeline_keys
from meshy_reconstruct import MESHY_BASE, poll_task, download_glb
from run_roster import ROSTER

RECOVERED_IDS = [
    "01a25e39-80b9-75b0-9c8e-454bc58779ba",
    "01a25e39-80b7-756e-abcd-4f89705491ce",
    "01a25e39-80b7-73d3-bb46-488862f93c39",
    "01a25e39-80e2-7302-92ab-ad5d346f1300",
    "01a25e39-a400-744d-bbad-95b4c534719c",
    "01a25e39-a4a1-72b1-96d7-7ac12e49bf84",
    "01a25e39-a5b0-7736-8fee-4ac65580ee8d",
    "01a25e39-a688-737c-b46c-8b7cc04efe78",
    "01a25e39-c42b-7262-af82-0f51609b9fd1",
    "01a25e39-c1e9-711d-bbc1-ae636c63ef95",
    "01a25e39-c122-7252-8108-5f915d24c345",
    "01a25e39-c6bb-7374-ae7d-ebb986973842",
]


def thumb_vec(img: Image.Image) -> np.ndarray:
    arr = np.array(img.convert("RGB").resize((48, 48), Image.Resampling.BILINEAR), dtype=np.float32)
    return arr.flatten()


def match_asset_id(task_info: dict, ref_vecs: dict) -> str:
    urls = (task_info.get("input") or {}).get("image_urls") or []
    if not urls:
        raise RuntimeError(f"No input.image_urls on task {task_info.get('id')}")
    r = requests.get(urls[0], timeout=30)
    r.raise_for_status()
    im = Image.open(io.BytesIO(r.content))
    vec = thumb_vec(im)
    best_id = None
    best_err = 1e18
    for aid, rvec in ref_vecs.items():
        err = float(np.mean((vec - rvec) ** 2))
        if err < best_err:
            best_err = err
            best_id = aid
    return best_id


def recover_one(tid: str, ref_vecs: dict, headers: dict):
    res = requests.get(f"{MESHY_BASE}/tasks/{tid}", headers=headers, timeout=30)
    res.raise_for_status()
    info = res.json()
    matched_id = match_asset_id(info, ref_vecs)
    wdir = Path("pipeline/work") / matched_id
    out_glb = wdir / f"{matched_id}.glb"
    (wdir / "meshy_task_id.txt").write_text(tid, encoding="utf-8")
    if out_glb.exists() and out_glb.stat().st_size > 10000:
        print(f"[recover] Already downloaded {matched_id}.glb")
        return matched_id
    print(f"[recover] Matched task {tid} -> {matched_id} (status={info.get('status')})")
    if info.get("status") == "SUCCEEDED":
        download_glb(info, out_glb)
    else:
        done = poll_task(tid, headers, timeout_s=480)
        download_glb(done, out_glb)
    return matched_id


def main():
    _, meshy_key = load_pipeline_keys()
    if not meshy_key:
        raise RuntimeError("Missing MESHY_API_KEY")
    headers = {"Authorization": f"Bearer {meshy_key}", "Content-Type": "application/json"}
    ref_vecs = {}
    for it in ROSTER:
        fp = Path("pipeline/work") / it["id"] / "front.png"
        ref_vecs[it["id"]] = thumb_vec(Image.open(fp))

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
        futs = [ex.submit(recover_one, tid, ref_vecs, headers) for tid in RECOVERED_IDS]
        done_ids = [f.result() for f in concurrent.futures.as_completed(futs)]
    print(f"[recover] All recovered ({len(done_ids)}): {sorted(done_ids)}")


if __name__ == "__main__":
    main()
