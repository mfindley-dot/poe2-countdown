"""
Batch Orchestrator for Pipeline A (Nano Banana 3 -> Meshy v2 -> Blender 5.2 -> Pixel Compiler)
"""
import argparse
import concurrent.futures
import json
import subprocess
import sys
from pathlib import Path

from env_loader import load_pipeline_keys
from generate_4view import generate_4view_turnaround
from slice_turnaround_4views import slice_4views
from meshy_reconstruct import process_one as meshy_process_one
from compile_spritesheet import compile_actor_sheet


BLENDER_EXE = r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"

ROSTER = [
    # 3 Playable Heroes (64x64)
    {
        "id": "hero_shadow",
        "height_m": 1.75,
        "cell": 64,
        "rig": "biped",
        "desc": "Agile hooded gothic Shadow assassin in dark amethyst cloak and emerald trim, dual-wielding glowing toxic green Viper Daggers, boots and chunky silhouette",
    },
    {
        "id": "hero_ranger",
        "height_m": 1.75,
        "cell": 64,
        "rig": "biped",
        "desc": "Agile gothic Ranger huntress in bronze-leather armor and crimson scarf holding a bold thick curved recurve bow cleanly at her side",
    },
    {
        "id": "hero_witch",
        "height_m": 1.75,
        "cell": 64,
        "rig": "biped",
        "desc": "Dark-fantasy Witch necromancer wearing crimson-purple gothic vestments and horned circlet holding a bold glowing amethyst skull staff",
    },
    # 4 Act 1 & Act 2 Mobs (64x64)
    {
        "id": "mob_ogham_husk",
        "height_m": 1.70,
        "cell": 64,
        "rig": "biped",
        "desc": "Bloated moss-covered drowned undead Ogham villager zombie in tattered gray-green rags with glowing pale teal eyes and hunched shoulders",
    },
    {
        "id": "mob_briar_stalker",
        "height_m": 1.65,
        "cell": 64,
        "rig": "biped",
        "desc": "Stocky thorny forest bramble beast wolf-hound with glowing amber eyes and thick moss-bark plates along its spine, standing upright in A-pose",
    },
    {
        "id": "mob_vastiri_raider",
        "height_m": 1.75,
        "cell": 64,
        "rig": "biped",
        "desc": "Desert Faridun nomad raider in crimson turban, weathered ochre bandit armor, holding a chunky curved sandstone-steel scimitar",
    },
    {
        "id": "mob_sun_construct",
        "height_m": 1.85,
        "cell": 64,
        "rig": "biped",
        "desc": "Bulky ancient Vaal desert sandstone golem scarab-automaton with glowing turquoise crystal core on its chest and chunky bronze-stone fists",
    },
    # 2 Mini-Bosses + 2 Act Bosses + Banker (96x96)
    {
        "id": "miniboss_miller",
        "height_m": 2.35,
        "cell": 96,
        "rig": "biped",
        "desc": "Massive mutated bloated Ogham Miller brute boss in blood-stained apron wielding a gigantic notched butcher meat cleaver and sack",
    },
    {
        "id": "boss_count_geonor",
        "height_m": 2.55,
        "cell": 96,
        "rig": "biped",
        "desc": "Towering gothic frost-cursed Count werewolf nobleman boss in ornate silver-steel armor and tattered winter fur cape, glowing ice-blue eyes and massive clawed gauntlets",
    },
    {
        "id": "miniboss_rathbreaker",
        "height_m": 2.35,
        "cell": 96,
        "rig": "biped",
        "desc": "Savage hulking Desert Hyena-Lord warlord Rathbreaker with scarred tan fur hide, bronze shoulder spikes, and a huge jagged bone-spiked greatclub",
    },
    {
        "id": "boss_jamanra",
        "height_m": 2.75,
        "cell": 96,
        "rig": "biped",
        "desc": "Gigantic lightning-infused desert colossus Jamanra the Abomination in golden bronze mask helm and sandstone armor plates wielding a massive storm-gold halberd",
    },
    {
        "id": "boss_creg_banker",
        "height_m": 1.90,
        "cell": 64,
        "rig": "biped",
        "desc": "Jolly round goblin-noble guild treasurer accountant wearing brass spectacles, burgundy velvet waistcoat, and carrying a bulging golden coin sack on his back",
    },
]


def run_stage1_slice(item: dict, force: bool = False):
    wdir = Path("pipeline/work") / item["id"]
    raw = wdir / "turnaround_raw.png"
    qc = wdir / "qc_4views.png"
    if not raw.exists() or force:
        generate_4view_turnaround(item["id"], item["desc"], Path("refs/style_anchor.png"), raw)
    if not qc.exists() or force:
        slice_4views(raw, wdir)


def run_stage2_meshy(item: dict):
    _, meshy_key = load_pipeline_keys()
    if not meshy_key:
        raise RuntimeError("Missing MESHY_API_KEY")
    headers = {"Authorization": f"Bearer {meshy_key}", "Content-Type": "application/json"}
    wdir = Path("pipeline/work") / item["id"]
    prompt_hint = "stylized chunky gothic fantasy game character, crisp color blocking, bold readable shading, no noisy micro-grime"
    return meshy_process_one(item["id"], wdir, prompt_hint, headers)


def run_stage3_4_blender_compile(item: dict, force: bool = False):
    aid = item["id"]
    wdir = Path("pipeline/work") / aid
    glb = wdir / f"{aid}.glb"
    sheet_png = Path("assets/sprites") / f"{aid}_sheet.png"
    if sheet_png.exists() and not force:
        print(f"[roster] Skipping already-compiled {sheet_png}")
        return

    frames_dir = wdir / "frames"
    if not any(frames_dir.glob("*.png")) or force:
        cmd = [
            BLENDER_EXE,
            "-b",
            "--factory-startup",
            "--python",
            "pipeline/render_pixel_spritesheet.py",
            "--",
            "--id", aid,
            "--glb", str(glb) if glb.exists() else "",
            "--out-dir", str(wdir),
            "--height-m", str(item["height_m"]),
            "--cell-w", str(item["cell"]),
            "--cell-h", str(item["cell"]),
            "--rig-type", item["rig"],
        ]
        res = subprocess.run(cmd, check=False)
        if res.returncode != 0:
            raise RuntimeError(f"Blender failed on {aid} (exit {res.returncode})")

    floor = "assets/env/tile_act2_vastiri.png" if ("vastiri" in aid or "sun_" in aid or "rathbreaker" in aid or "jamanra" in aid) else "assets/env/tile_act1_ogham.png"
    compile_actor_sheet(
        asset_id=aid,
        frames_dir=wdir / "frames",
        normal_dir=wdir / "frames_normal",
        palette_path=Path("refs/palette.hex"),
        art_bible_path=Path("config/art_bible.json"),
        out_sheet=Path("assets/sprites") / f"{aid}_sheet.png",
        out_normal_sheet=Path("assets/sprites") / f"{aid}_normal_sheet.png",
        out_json=Path("assets/sprites") / f"{aid}_sheet.json",
        qc_gif=Path("pipeline/qc") / f"qc_{aid}_4x.gif",
        floor_tile_path=Path(floor),
    )


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--stage", choices=["4view", "meshy", "blender", "all"], required=True)
    p.add_argument("--ids", default="", help="Optional comma-separated subset of IDs")
    p.add_argument("--workers", type=int, default=4)
    p.add_argument("--force", action="store_true")
    args = p.parse_args()

    wanted = {x.strip() for x in args.ids.split(",") if x.strip()}
    items = [it for it in ROSTER if not wanted or it["id"] in wanted]

    if args.stage in ("4view", "all"):
        with concurrent.futures.ThreadPoolExecutor(max_workers=min(args.workers, len(items))) as ex:
            futs = {ex.submit(run_stage1_slice, it, args.force): it["id"] for it in items}
            for fut in concurrent.futures.as_completed(futs):
                fut.result()

    if args.stage in ("meshy", "all"):
        with concurrent.futures.ThreadPoolExecutor(max_workers=min(args.workers, len(items))) as ex:
            futs = {ex.submit(run_stage2_meshy, it): it["id"] for it in items}
            for fut in concurrent.futures.as_completed(futs):
                fut.result()

    if args.stage in ("blender", "all"):
        with concurrent.futures.ThreadPoolExecutor(max_workers=min(3, len(items))) as ex:
            futs = {ex.submit(run_stage3_4_blender_compile, it, args.force): it["id"] for it in items}
            for fut in concurrent.futures.as_completed(futs):
                fut.result()


if __name__ == "__main__":
    main()
