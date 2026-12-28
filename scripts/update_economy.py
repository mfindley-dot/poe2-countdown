#!/usr/bin/env python3
"""
Fetches live Path of Exile 2 (1.0 Conquerors of Wraeclast) Currency Exchange
data from poe.ninja across 13 categories and writes a compact JSON snapshot
for the GLG Guild Hall Market & Damage Suite (zero external dependencies).
"""
from __future__ import annotations

import datetime
import json
import pathlib
import urllib.parse
import urllib.request

LEAGUE = "Conquerors of Wraeclast"
CATEGORIES = [
    "Currency",
    "LineageSupportGems",
    "Runes",
    "SoulCores",
    "Essences",
    "Delirium",
    "Ritual",
    "Breach",
    "Fragments",
    "Abyss",
    "Expedition",
    "UncutGems",
    "Idols",
]

SPOTLIGHT_NAMES = {
    "Divine Orb",
    "Chaos Orb",
    "Exalted Orb",
    "Orb of Annulment",
    "Mirror of Kalandra",
    "Perfect Jeweller's Orb",
    "Greater Jeweller's Orb",
    "Vaal Orb",
    "Orb of Alchemy",
    "Fracturing Orb",
    "Atalui's Bloodletting",
    "Hyrri's Draw",
    "Lundara's Gale",
    "Omen of the Hunt",
    "An Audience with the King",
}

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "data" / "poe2_economy_live.json"


def fetch_category(league: str, category: str) -> dict:
    league_q = urllib.parse.quote_plus(league)
    url = f"https://poe.ninja/poe2/api/economy/exchange/current/overview?league={league_q}&type={category}"
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "GLG-PoE2-MarketSuite/1.0 (+https://mfindley-dot.github.io/poe2-countdown/)"},
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main() -> None:
    rates = {"chaos": 20.0, "exalted": 350.0}
    items_out = []

    for cat in CATEGORIES:
        try:
            payload = fetch_category(LEAGUE, cat)
        except Exception as exc:
            print(f"[warn] skipped {cat}: {exc}")
            continue

        if cat == "Currency":
            core_rates = (payload.get("core") or {}).get("rates") or {}
            if core_rates.get("chaos"):
                rates["chaos"] = round(float(core_rates["chaos"]), 2)
            if core_rates.get("exalted"):
                rates["exalted"] = round(float(core_rates["exalted"]), 1)

        meta_map = {it["id"]: it for it in payload.get("items", []) if "id" in it}
        for ln in payload.get("lines", []):
            item_id = ln.get("id")
            meta = meta_map.get(item_id, {})
            name = meta.get("name") or item_id
            div_val = float(ln.get("primaryValue") or 0)
            if not name or div_val <= 0:
                continue

            vol = round(float(ln.get("volumePrimaryValue") or 0), 1)
            sp = ln.get("sparkline") or {}
            chg = sp.get("totalChange")
            chg_f = round(float(chg), 1) if chg is not None else 0.0
            sp_data = [
                round(float(x), 1) if x is not None else None
                for x in (sp.get("data") or [])
            ]

            items_out.append({
                "id": item_id,
                "name": name,
                "cat": cat,
                "div": round(div_val, 4),
                "chaos": round(div_val * rates["chaos"], 2),
                "ex": round(div_val * rates["exalted"], 1),
                "vol": vol,
                "chg": chg_f,
                "spark": sp_data,
            })

    # Curated high-liquidity Boom & Bust movers (vol >= 50 Div, price >= 0.02 Div)
    liquid = [x for x in items_out if x["vol"] >= 50 and x["div"] >= 0.02]
    booming = sorted([x for x in liquid if x["chg"] > 15], key=lambda x: x["chg"], reverse=True)[:12]
    busting = sorted([x for x in liquid if x["chg"] < -15], key=lambda x: x["chg"])[:12]
    spotlight = [x for x in items_out if x["name"] in SPOTLIGHT_NAMES]
    spotlight.sort(key=lambda x: x["div"], reverse=True)

    # Keep all items with non-trivial volume or price so file stays fast & compact
    items_filtered = sorted(items_out, key=lambda x: x["vol"], reverse=True)

    snapshot = {
        "league": LEAGUE,
        "updatedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "rates": rates,
        "counts": {
            "total": len(items_filtered),
            "booming": len(booming),
            "busting": len(busting),
        },
        "spotlight": spotlight,
        "booming": booming,
        "busting": busting,
        "items": items_filtered,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(snapshot, separators=(",", ":")), encoding="utf-8")
    size_kb = OUT_PATH.stat().st_size / 1024
    print(
        f"Wrote {OUT_PATH} ({size_kb:.1f} KB) | {len(items_filtered)} items | "
        f"1 Div = {rates['chaos']}c / {rates['exalted']} Ex | "
        f"Booming={len(booming)} Busting={len(busting)}"
    )


if __name__ == "__main__":
    main()
