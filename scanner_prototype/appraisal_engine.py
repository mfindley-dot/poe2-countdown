import os
import sys
import re
import json
from typing import Dict, Any, Optional

# Import dependencies
try:
    from appraisal_schema import AppraisalDecision, APPRAISAL_SYSTEM_INSTRUCTION
    from trade_api import TradeApiClient, CRAFTING_COSTS_DB, cull_price_outliers
except ImportError:
    print("Error: Missing local appraisal dependencies inside appraisal_engine.py")
    sys.exit(1)

# List of high-value, high-variance chase uniques that command roll-dependent premiums
# These items MUST engage the Gemini AI router to evaluate perfect rolls and roll tiers!
CHASE_UNIQUES_WATCHLIST = [
    "astramentis",
    "ingenuity",
    "temporalis",
    "dream fragments",
    "headhunter",
    "mageblood",
    "the taming",
    "dreamfeather"
]

# Static baseline commodity values in Chaos for instant local lookup (Patch 1.0 Conquerors of Wraeclast)
COMMODITY_BASELINES = {
    # Core currencies
    "mirror of kalandra": 40000.0,
    "hinekoras lock": 15000.0,
    "divine orb": 150.0,
    "conqueror forgemark": 18.0,
    "exalted orb": 15.0,
    "vaal blood vial": 12.0,
    "crimson iron ingot": 4.5,
    "greater exalted orb": 25.0,
    "perfect exalted orb": 45.0,
    "omen of whittling": 180.0,
    "omen of dextral erasure": 220.0,
    "omen of sinistral erasure": 220.0,
    "chaos orb": 1.0,
    "greater chaos orb": 2.2,
    "perfect chaos orb": 5.0,
    "regal orb": 0.8,
    "greater regal orb": 2.0,
    "perfect regal orb": 4.0,
    "vaal orb": 2.0,
    "orb of alchemy": 0.5,
    "orb of chance": 0.2,
    "orb of annulment": 5.0,
    "fracturing orb": 50.0,
    "artificers orb": 8.0,
    "orb of transmutation": 0.2,
    "greater orb of transmutation": 0.5,
    "perfect orb of transmutation": 1.2,
    "orb of augmentation": 0.15,
    "greater orb of augmentation": 0.3,
    "perfect orb of augmentation": 0.8,
    "scroll of wisdom": 0.05,
    
    # Jeweller tiers
    "lesser jewellers orb": 0.1,
    "greater jewellers orb": 1.0,
    "perfect jewellers orb": 5.0,
    
    # Runes of Aldur League items
    "verisium ore": 0.5,
    "runic alloy": 2.0,
    "aldurs legacy rune": 300.0,
    "iron rune": 0.2,
    "gold rune": 0.5,
    "stone rune": 0.3,
    
    # Essences
    "essence of wrath": 4.0,
    "essence of anger": 4.0,
    "essence of hatred": 4.0,
    "essence of contempt": 5.0,
    "essence of zeal": 3.0,
    "essence of spite": 4.0,
    "essence of torment": 3.0
}

def is_high_variance_chase_unique(unique_name: str) -> bool:
    name_clean = unique_name.strip().lower()
    return any(chase in name_clean for chase in CHASE_UNIQUES_WATCHLIST)

def clean_poe_formatting(text: str) -> str:
    """Strip brackets, colors, and line-break codes that GGG generates."""
    return re.sub(r"<<.*?>>", "", text).replace("\r", "").strip()

def route_appraisal_request(raw_item_text: str, trade_client: TradeApiClient, gemini_client=None) -> Dict[str, Any]:
    """
    Local Triage Layer: Short-circuits the pipeline for simple commodities
    to save network latency, API tokens, and cloud computation costs.
    """
    raw_item_text = clean_poe_formatting(raw_item_text)
    item_lines = [line.strip() for line in raw_item_text.split('\n') if line.strip()]
    
    if not item_lines:
        return {
            "name": "Empty Item", "base_type": "Gear", "rarity": "Normal",
            "estimated_price_string": "0 Chaos Orbs",
            "bot_culling_logs": "Local Triage: Empty Text Block",
            "flavor_text": "Fumbled appraisal."
        }

    # Extract basic structural properties from top lines
    item_class_line = next((l for l in item_lines if l.startswith("Item Class:")), "")
    item_class = item_class_line.replace("Item Class:", "").strip().lower()
    rarity_line = next((l for l in item_lines if l.startswith("Rarity:")), "")
    rarity = rarity_line.replace("Rarity:", "").strip()
    
    item_name = "Unknown Item"
    item_base = "Gear"
    
    # Rarity-based header lines parsing
    # Typically: line 0 = Item Class, line 1 = Rarity, line 2 = Name, line 3 = Base
    if len(item_lines) > 2:
        # Ignore Item Class if it exists
        start_idx = 1 if item_lines[0].startswith("Item Class") else 0
        rarity_idx = next((i for i, l in enumerate(item_lines) if l.startswith("Rarity:")), 0)
        
        if rarity_idx + 1 < len(item_lines):
            item_name = item_lines[rarity_idx + 1]
            item_base = item_lines[rarity_idx + 2] if rarity_idx + 2 < len(item_lines) else item_name
            # If name is identical to base (Normal/Magic/Unidentified Unique)
            if item_name == item_base or "Rarity:" in item_base or "----" in item_base:
                item_base = item_name

    # Clean name/base from standard PoE separators
    item_name = item_name.replace("--------", "").strip()
    item_base = item_base.replace("--------", "").strip()
    
    # ----------------------------------------------------
    # TRIAGE CHECK 1: Pure Currency, Runes, and Essences (100% AI Bypass)
    # Check Rarity & Item Class header strictly (never match "rune" in socketed rare gear!)
    # ----------------------------------------------------
    is_currency = rarity == "Currency"
    name_lower = item_name.lower()
    is_socketable_class = any(k in item_class for k in ("socketable", "rune", "soul core", "idol"))
    is_currency_class = any(k in item_class for k in ("currency", "fragment", "tablet", "omen"))
    is_essence_or_frag = is_currency and any(k in name_lower for k in ("essence", "fragment", "splinter"))
    is_commodity = is_currency or is_socketable_class or is_currency_class or is_essence_or_frag

    if is_commodity:
        print(f"[LOCAL TRIAGE] Commodity detected ({item_name}). Bypassing AI layer.")
        
        # Check instant dynamic/static exchange lookup
        rate_key = item_name.lower().strip()
        
        # Pull live cached Divine rate dynamically if item is Divine Orb
        if "divine orb" in rate_key:
            live_rate = trade_client.fetch_live_divine_rate()
            price_str = f"{live_rate:.1f} Chaos Orbs"
        else:
            chaos_val = COMMODITY_BASELINES.get(rate_key, 2.0) # Fallback flat 2c
            # Format nicely
            if chaos_val >= trade_client.fetch_live_divine_rate():
                div_rate = trade_client.fetch_live_divine_rate()
                price_str = f"{(chaos_val / div_rate):.1f} Divine Orbs"
            else:
                price_str = f"{chaos_val:.1f} Chaos Orbs" if chaos_val < 1.0 else f"{int(chaos_val)} Chaos Orbs"
                
        return {
            "name": item_name,
            "base_type": item_base,
            "rarity": "Currency",
            "item_level": 1,
            "level_req": 0,
            "implicit_mods": [],
            "explicit_mods": ["Stackable trading commodity."],
            "strategy_route": "PSEUDO_STAT",
            "target_archetype": "Currency Exchange",
            "estimated_price_string": price_str,
            "bot_culling_logs": "LOCAL TRIAGE BYPASS: Core Exchange Commodity",
            "flavor_text": "Pristine and universally accepted. Trade safely."
        }

    # ----------------------------------------------------
    # TRIAGE CHECK 2: Static Uniques (100% AI Bypass)
    # ----------------------------------------------------
    if rarity == "Unique":
        if not is_high_variance_chase_unique(item_name):
            print(f"[LOCAL TRIAGE] Static Unique detected ({item_name}). Bypassing AI layer.")
            
            # Formulate broad standard GGG search payload by literal name
            query_payload = {
                "query": {
                    "status": {"option": "online"},
                    "name": item_name,
                    "type": item_base
                },
                "sort": {"price": "asc"}
            }
            
            # Single Trade API call and average of top 3 cheap listings
            search_res = trade_client.search_item(query_payload)
            price_str = "15 Chaos Orbs" # Default fallback
            
            if search_res and search_res.get("result"):
                result_ids = search_res["result"]
                query_id = search_res["id"]
                fetch_res = trade_client.fetch_items(result_ids[:3], query_id)
                
                if fetch_res and fetch_res.get("result"):
                    prices = []
                    for item in fetch_res["result"]:
                        p = item.get("listing", {}).get("price", {})
                        cost = trade_client.normalize_currency_to_chaos(p.get("amount"), p.get("currency"))
                        if cost is not None:
                            prices.append(cost)
                    if prices:
                        culled = cull_price_outliers(prices)
                        avg = sum(culled) / len(culled)
                        div_rate = trade_client.fetch_live_divine_rate()
                        if avg >= div_rate:
                            price_str = f"{(avg / div_rate):.1f} Divine Orbs"
                        else:
                            price_str = f"{int(avg)} Chaos Orbs"

            return {
                "name": item_name,
                "base_type": item_base,
                "rarity": "Unique",
                "item_level": 80,
                "level_req": 60,
                "implicit_mods": [],
                "explicit_mods": ["Static unique stats matched."],
                "strategy_route": "PSEUDO_STAT",
                "target_archetype": "Static Unique Baseline",
                "estimated_price_string": price_str,
                "bot_culling_logs": "LOCAL TRIAGE BYPASS: Static Unique Query",
                "flavor_text": f"A standard {item_name}. Reliable, steady price."
            }

    # ----------------------------------------------------
    # TRIAGE CHECK 3: "Trash" Rares / Magic / Normal Items (100% AI Bypass)
    # ----------------------------------------------------
    item_level = 80
    ilvl_match = re.search(r"Item Level:\s*(\d+)", raw_item_text)
    if ilvl_match:
        item_level = int(ilvl_match.group(1))
        
    is_magic = rarity == "Magic"
    is_normal = rarity == "Normal"
    
    # Count explicit mod lines: Typically appear after requirements dividers
    explicit_lines_count = 0
    # Mod lines are anything that isn't a header, req, or separator and has stats
    for line in item_lines:
        if any(keyword in line for keyword in ["Rarity:", "Class", "--------", "Requirements:", "Item Level:", "Level:"]):
            continue
        if re.search(r"\d+", line) and ("%" in line or "+" in line or "added" in line.lower() or "increased" in line.lower()):
            explicit_lines_count += 1

    if is_magic or is_normal or item_level < 60 or (rarity == "Rare" and explicit_lines_count < 3):
        print(f"[LOCAL TRIAGE] Trash gear identified ({item_name}, ilvl {item_level}). Bypassing AI layer.")
        return {
            "name": item_name,
            "base_type": item_base,
            "rarity": rarity,
            "item_level": item_level,
            "level_req": 40,
            "implicit_mods": [],
            "explicit_mods": ["Low modifier count or low item level."],
            "strategy_route": "PSEUDO_STAT",
            "target_archetype": "Vendor Trash",
            "estimated_price_string": "Trash Value",
            "bot_culling_logs": "LOCAL TRIAGE BYPASS: Below Level 60 or low modifier density",
            "flavor_text": "Vendor for Alteration Shards or Gold pieces immediately."
        }

    # ----------------------------------------------------
    # PASSTHROUGH: Complex high-value rare. Engage Gemini Semantic Router!
    # ----------------------------------------------------
    print(f"[LOCAL TRIAGE] Complex endgame rare item detected ({item_name}). Engaging Gemini Semantic Router...")
    
    if not gemini_client:
        # Fallback to local default appraisal if client not provided (useful during testing)
        return {
            "name": item_name,
            "base_type": item_base,
            "rarity": rarity,
            "item_level": item_level,
            "level_req": 60,
            "implicit_mods": [],
            "explicit_mods": ["Passthrough mock mods."],
            "strategy_route": "PSEUDO_STAT",
            "target_archetype": "Endgame Rare",
            "estimated_price_string": "Pending AI Router...",
            "bot_culling_logs": "Engage Gemini Semantic Router",
            "flavor_text": "A complex item worthy of deep study."
        }
        
    # We return a special key indicating passthrough to let the caller fetch Gemini structured JSON
    return {"__ENGAGE_AI__": True, "name": item_name, "base_type": item_base, "rarity": rarity, "item_level": item_level}
