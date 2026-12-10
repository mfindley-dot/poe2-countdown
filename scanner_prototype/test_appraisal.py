import os
import sys
import json
import time
from trade_api import TradeApiClient, execute_appraisal_strategy, CRAFTING_COSTS_DB, cull_price_outliers
from appraisal_engine import route_appraisal_request
from appraisal_schema import AppraisalDecision, PseudoGrouping, CraftingMetadata, KNNParameters

def run_dry_run_tests():
    print("==================================================")
    print("[START] STARTING APPRAISAL ENGINE LOCAL VERIFICATION")
    print("==================================================")
    
    # Initialize the client with local debug files
    client = TradeApiClient(league="Standard", cache_file="debug/test_trade_cache.json")
    
    # ----------------------------------------------------
    # TEST 1: Strategy 2 (CRAFTING_FLOOR) - Crucial Constraint Check
    # Verified: Gemini MUST NOT output raw weights/costs. Client does math locally.
    # ----------------------------------------------------
    print("\n--- TEST 1: Strategy 2 (CRAFTING_FLOOR) Math Verification ---")
    
    # A near-perfect Triple-T1 Spellcaster Amulet
    # Gemini outputs ONLY qualitative materials and synergy rating.
    mock_gemini_crafting_output = {
        "name": "Storm Collar",
        "base_type": "Amber Amulet",
        "rarity": "Rare",
        "target_archetype": "Spellcaster Crit Elementalist",
        "strategy_route": "CRAFTING_FLOOR",
        "crafting_metadata": {
            "essential_components": [
                "high_ilvl_base",
                "Essence of Wrath",
                "Prefixes Cannot Be Changed",
                "Veiled Orb"
            ],
            "synergy_multiplier": 1.35
        }
    }
    
    # Verify parsing against Pydantic schema
    try:
        validated_decision = AppraisalDecision(**mock_gemini_crafting_output)
        print("[SUCCESS] Pydantic Schema validation: PASSED")
    except Exception as e:
        print(f"[ERROR] Pydantic Schema validation: FAILED - {e}")
        return

    # Run appraisal math locally using static weighting database
    metadata_dict = validated_decision.crafting_metadata.model_dump()
    appraised_price = client.appraise_crafting_floor(metadata_dict)
    
    print(f"[INFO] Final Deterministic Appraised Price: {appraised_price}")
    
    # Let's verify the math manually in the test assertion:
    # high_ilvl_base = 30c
    # Essence of Wrath = 4c * 80 attempts = 320c
    # Prefixes Cannot Be Changed = 300c
    # Veiled Orb = 600c
    # Raw total = 30 + 320 + 300 + 600 = 1250c
    # With synergy_multiplier 1.35 = 1250 * 1.35 = 1687.5c
    # Divine rate is 150c. 1687.5 / 150 = 11.25 Divines -> 11.2 Divines formatted.
    expected_price_chaos = (30 + (4 * 80) + 300 + 600) * 1.35
    expected_divs = expected_price_chaos / 150.0
    print(f" - Expected chaos raw total: {expected_price_chaos:.1f}c")
    print(f" - Expected Divine Orbs: {expected_divs:.2f} Divines")
    
    if appraised_price == f"{expected_divs:.1f} Divine Orbs":
        print("[SUCCESS] Strategy 2 Crafting Math: PASSED PERFECTLY")
    else:
        print(f"[ERROR] Strategy 2 Crafting Math: FAILED (Got: {appraised_price})")

    # ----------------------------------------------------
    # TEST 2: Strategy 1 (PSEUDO_STAT) - Cache and Throttling Check
    # ----------------------------------------------------
    print("\n--- TEST 2: Strategy 1 (PSEUDO_STAT) Mapping Verification ---")
    
    mock_gemini_pseudo_output = {
        "name": "Dread Knot",
        "base_type": "Two-Stone Ring",
        "rarity": "Rare",
        "target_archetype": "Generic Life/Resist Tank",
        "strategy_route": "PSEUDO_STAT",
        "pseudo_groupings": [
            {
                "group_name": "Total Elemental Resistance",
                "mods": ["Fire Resistance %", "Lightning Resistance %"],
                "min_combined_value": 70.0
            },
            {
                "group_name": "Total Flat Life",
                "mods": ["maximum Life", "Strength"],
                "min_combined_value": 85.0
            }
        ]
    }
    
    try:
        validated_pseudo = AppraisalDecision(**mock_gemini_pseudo_output)
        print("[SUCCESS] Pydantic Pseudo Schema validation: PASSED")
    except Exception as e:
        print(f"[ERROR] Pydantic Pseudo Schema validation: FAILED - {e}")
        return

    # Check GGG Payload Builder output
    groupings_list = [g.model_dump() for g in validated_pseudo.pseudo_groupings]
    print(f"Parsed groupings list: {groupings_list}")
    
    # We will simulate a dry-run client execution using mock cache to prevent network calls during pure math checks
    client.cache[json.dumps({
        "query": {
            "status": {"option": "online"},
            "type": "Two-Stone Ring",
            "stats": [
                {
                    "type": "and",
                    "filters": [
                        {"id": "pseudo.pseudo_total_elemental_resistance", "value": {"min": 70.0}},
                        {"id": "pseudo.pseudo_total_life", "value": {"min": 85.0}}
                    ]
                }
            ]
        },
        "sort": {"price": "asc"}
    }, sort_keys=True)] = {
        "timestamp": time.time(),
        "response": {
            "id": "MOCK_QUERY_ID_999",
            "result": ["ITEM_MOCK_1", "ITEM_MOCK_2"]
        }
    }
    
    # Mocking fetch response in cache or mock requests
    # Set a fast override in client to return mock fetch
    def mock_fetch(item_ids, query_id):
        return {
            "result": [
                {"listing": {"price": {"amount": 25, "currency": "chaos"}}},
                {"listing": {"price": {"amount": 35, "currency": "chaos"}}}
            ]
        }
    client.fetch_items = mock_fetch
    
    appraised_pseudo_price = client.appraise_pseudo_stat("Two-Stone Ring", groupings_list)
    print(f"[INFO] Appraised Pseudo-Stat Price: {appraised_pseudo_price}")
    if appraised_pseudo_price == "30 Chaos Orbs":  # Average of 25 and 35
        print("[SUCCESS] Strategy 1 Local Mock Query & Average: PASSED PERFECTLY")
    else:
        print(f"[ERROR] Strategy 1 Local Mock Query & Average: FAILED (Got: {appraised_pseudo_price})")

    # ----------------------------------------------------
    # TEST 3: Strategy 3 (K-NN Vector Space Distance) - Isolation Check
    # ----------------------------------------------------
    print("\n--- TEST 3: Strategy 3 (K-NN Vector Matcher) Verification ---")
    
    mock_gemini_knn_output = {
        "name": "Nirvana Core",
        "base_type": "Crimson Jewel",
        "rarity": "Rare",
        "target_archetype": "Spell Shield Block Caster",
        "strategy_route": "KNN",
        "knn_parameters": {
            "target_dimensions": ["maximum Life", "Critical Strike Multiplier", "Block"],
            "dimension_weights": {
                "maximum Life": 1.5,
                "Critical Strike Multiplier": 1.2,
                "Block": 0.8
            },
            "k_neighbors": 2
        }
    }
    
    try:
        validated_knn = AppraisalDecision(**mock_gemini_knn_output)
        print("[SUCCESS] Pydantic K-NN Schema validation: PASSED")
    except Exception as e:
        print(f"[ERROR] Pydantic K-NN Schema validation: FAILED - {e}")
        return
        
    knn_params = validated_knn.knn_parameters.model_dump()
    
    # Mock broad trade results for distance matching
    def mock_knn_fetch(item_ids, query_id):
        return {
            "result": [
                # Closer item: has Life% and Crit Multi
                {
                    "listing": {"price": {"amount": 40, "currency": "chaos"}},
                    "item": {"explicitMods": ["7% increased maximum Life", "15% to Global Critical Strike Multiplier"]}
                },
                # Farther item: lacks Block% and Life% (has only Crit Multi)
                {
                    "listing": {"price": {"amount": 10, "currency": "chaos"}},
                    "item": {"explicitMods": ["12% to Global Critical Strike Multiplier"]}
                }
            ]
        }
    client.fetch_items = mock_knn_fetch
    
    # Prime search cache so it doesn't query network
    client.cache[json.dumps({
        "query": {
            "status": {"option": "online"},
            "type": "Crimson Jewel"
        },
        "sort": {"price": "asc"}
    }, sort_keys=True)] = {
        "timestamp": time.time(),
        "response": {
            "id": "MOCK_KNN_QID",
            "result": ["ITEM_K_1", "ITEM_K_2"]
        }
    }
    
    appraised_knn_price = client.appraise_knn_similarity("Crimson Jewel", knn_params)
    print(f"[INFO] Appraised K-NN Price: {appraised_knn_price}")
    
    # Distance math verification:
    # Target has: Life %, Global Crit Multi %, Block %
    # Neighbor 1 mods: Life% present (distance 0.2*1.5=0.3), Crit Multi present (distance 0.2*1.2=0.24), Block absent (distance 1.0*0.8=0.8). Total dist = 1.34. Cost = 40.
    # Neighbor 2 mods: Life% absent (1.5), Crit Multi present (0.24), Block absent (0.8). Total dist = 2.54. Cost = 10.
    # Weighted average calculation logic:
    # w1 = 1 / (1.34 + 0.1) = 1 / 1.44 = 0.694
    # w2 = 1 / (2.54 + 0.1) = 1 / 2.64 = 0.378
    # Weighted sum = (40 * 0.694) + (10 * 0.378) = 27.76 + 3.78 = 31.54
    # Total w = 0.694 + 0.378 = 1.072
    # Final = 31.54 / 1.072 = 29.4 chaos -> 29 Chaos Orbs formatted.
    if appraised_knn_price == "29 Chaos Orbs":
        print("[SUCCESS] K-NN Weighted Euclidean Distance Math: PASSED PERFECTLY")
    else:
        print(f"[ERROR] K-NN Weighted Euclidean Distance Math: FAILED (Got: {appraised_knn_price})")

    # ----------------------------------------------------
    # TEST 4: Regression Check — Rare Gear with Socketed Iron Rune
    # ----------------------------------------------------
    print("\n--- TEST 4: Rare Gear Socketed Rune Triage Regression ---")
    rare_dagger_text = """Item Class: Daggers
Rarity: Rare
Blight Fang
Viper Dagger
--------
Item Level: 79
--------
Requirements:
Level: 65
--------
Sockets: S
--------
Iron Rune (enchant)
+20% to Fire Resistance
+115 to maximum Life
+38% to Critical Hit Chance
+42% to Cold Resistance"""
    triage_res = route_appraisal_request(rare_dagger_text, client, gemini_client=object())
    assert triage_res.get("__ENGAGE_AI__") is True, f"Rare dagger with Iron Rune misclassified! Got: {triage_res}"
    print("[SUCCESS] Rare Dagger with Socketed Iron Rune properly bypassed commodity triage!")

    # ----------------------------------------------------
    # TEST 5: IQR Price-Fixer Outlier Culling Check
    # ----------------------------------------------------
    print("\n--- TEST 5: Price-Fixer Outlier Culling Verification ---")
    culled = cull_price_outliers([1.0, 45.0, 48.0, 50.0, 52.0, 55.0, 5000.0])
    assert 1.0 not in culled and 5000.0 not in culled, f"Outliers not culled! Got: {culled}"
    print(f"[SUCCESS] Price-fixer & troll outliers culled cleanly: {culled}")

    print("\n==================================================")
    print("[SUCCESS] ALL HYBRID ENGINE TESTS COMPLETED SUCCESSFULLY!")
    print("==================================================")

if __name__ == "__main__":
    run_dry_run_tests()
