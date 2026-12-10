import os
import sys
import time
import json
import urllib.request
import urllib.parse
from typing import List, Dict, Any, Optional

# Static Local Crafting Weights Database for Strategy 2 (CRAFTING_FLOOR)
# Keeps all mathematical logic and probability estimates strictly on the client side.
CRAFTING_COSTS_DB = {
    "bases": {
        "standard_rare_base": 5.0,        # Average cost of an item base in Chaos
        "high_ilvl_base": 30.0,           # ilvl 82+ good base
        "fractured_base": 1500.0,         # Divine-tier fractured base (10 Divines @ 150c)
        "influenced_base": 150.0          # Special influence base
    },
    "essences": {
        "Essence of Wrath": {"cost_chaos": 4.0, "avg_attempts": 80},
        "Essence of Anger": {"cost_chaos": 4.0, "avg_attempts": 80},
        "Essence of Hatred": {"cost_chaos": 4.0, "avg_attempts": 80},
        "Essence of Contempt": {"cost_chaos": 5.0, "avg_attempts": 100},
        "Essence of Zeal": {"cost_chaos": 3.0, "avg_attempts": 75},
        "Essence of Spite": {"cost_chaos": 4.0, "avg_attempts": 80},
        "Essence of Torment": {"cost_chaos": 3.0, "avg_attempts": 60},
        "Generic Essence": {"cost_chaos": 3.0, "avg_attempts": 80}
    },
    "metamods": {
        "Prefixes Cannot Be Changed": 300.0,  # 2 Divine Orbs
        "Suffixes Cannot Be Changed": 300.0,  # 2 Divine Orbs
        "Can have up to 3 Crafted Modifiers": 300.0, # 2 Divine Orbs
        "Multimod": 300.0,
        "Omen of Whittling": 180.0,
        "Omen of Dextral Erasure": 220.0,
        "Omen of Sinistral Erasure": 220.0,
        "Conqueror Forgemark": 18.0
    },
    "orbs": {
        "Veiled Orb": 600.0,              # 4 Divine Orbs
        "Chaos Orb Spam": {"cost_chaos": 1.0, "avg_attempts": 350},
        "Greater Chaos Orb": {"cost_chaos": 2.2, "avg_attempts": 160},
        "Exalted Orb Slam": 15.0,
        "Greater Exalted Orb": 25.0,
        "Perfect Exalted Orb": 45.0,
        "Orb of Annulment": 5.0,
        "Vaal Orb": 2.0
    },
    "divine_rate": 150.0                  # Chaos per Divine Orb standard rate
}

def cull_price_outliers(prices: List[float]) -> List[float]:
    """Cull bot/price-fixer lowball and extreme troll outlier listings using IQR + median guards."""
    valid = sorted([float(p) for p in prices if p is not None and p > 0])
    if len(valid) < 5:
        return valid
    n = len(valid)
    mid = valid[n // 2] if n % 2 == 1 else (valid[n // 2 - 1] + valid[n // 2]) / 2.0
    q1 = valid[n // 4]
    q3 = valid[(3 * n) // 4]
    iqr = max(q3 - q1, mid * 0.15)
    lower = max(q1 - 1.5 * iqr, mid * 0.35)
    upper = max(q3 + 2.5 * iqr, mid * 2.5)
    filtered = [p for p in valid if lower <= p <= upper]
    return filtered if filtered else valid

class TradeApiClient:
    DEFAULT_LEAGUE = "Conquerors of Wraeclast"

    def __init__(self, league: str = DEFAULT_LEAGUE, cache_file: str = "debug/trade_cache.json"):
        self.league = league or self.DEFAULT_LEAGUE
        self.cache_file = cache_file
        self.last_request_time = 0.0
        self.request_delay = 1.8           # Strict rate-limit delay (1.8s between calls)
        self.user_agent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) PoE2Appraiser/1.0"
        self.last_query_id = None
        self.cache = self._load_cache()

    def normalize_currency_to_chaos(self, amount: Any, currency: Optional[str]) -> Optional[float]:
        """Converts Chaos, Exalted, or Divine listing prices to Chaos equivalent."""
        if amount is None or not currency:
            return None
        cost = float(amount)
        cur = str(currency).strip().lower()
        if cur in ("divine", "div"):
            return cost * float(CRAFTING_COSTS_DB.get("divine_rate", 150.0))
        if cur in ("exalted", "ex", "exa"):
            return cost * float(CRAFTING_COSTS_DB["orbs"].get("Exalted Orb Slam", 15.0))
        return cost

    def fetch_active_league(self) -> str:
        """Discovers the current active PoE 2 challenge league, caching for 6 hours."""
        cache_key = "active_poe2_league"
        cached = self.cache.get(cache_key)
        if isinstance(cached, dict) and time.time() - cached.get("timestamp", 0) < 21600 and cached.get("league"):
            self.league = cached["league"]
            return self.league

        url = "https://www.pathofexile.com/api/trade2/data/leagues"
        response = self._send_request(url, method="GET")
        if response and isinstance(response.get("result"), list):
            poe2 = [l for l in response["result"] if l.get("realm", "poe2") == "poe2"]
            challenge = [
                l for l in poe2
                if not any(l.get("id", "").startswith(p) for p in ("Standard", "Hardcore", "Solo Self-Found"))
            ]
            chosen = (challenge[0] if challenge else (poe2[0] if poe2 else {})).get("id")
            if chosen:
                self.league = chosen
                self.cache[cache_key] = {"timestamp": time.time(), "league": chosen}
                self._save_cache()
                return chosen
        return self.league

    def _load_cache(self) -> Dict[str, Any]:
        os.makedirs(os.path.dirname(self.cache_file) or "debug", exist_ok=True)
        if os.path.exists(self.cache_file):
            try:
                with open(self.cache_file, "r") as f:
                    return json.load(f)
            except Exception:
                pass
        return {}

    def _save_cache(self):
        try:
            with open(self.cache_file, "w") as f:
                json.dump(self.cache, f, indent=2)
        except Exception as e:
            print(f"[TRADE CLIENT] Failed to write cache: {e}")

    def fetch_live_divine_rate(self) -> float:
        """Fetches the active exchange rate of Divine Orbs in Chaos Orbs directly from GGG's live indexer."""
        cache_key = "live_divine_rate_cache"
        if cache_key in self.cache:
            cached_data = self.cache[cache_key]
            # 1-hour cache expiration check (3600 seconds)
            if time.time() - cached_data.get("timestamp", 0) < 3600:
                rate = cached_data.get("rate", 150.0)
                # Sync local DB rate
                CRAFTING_COSTS_DB["divine_rate"] = rate
                return rate

        print(f"[TRADE CLIENT] Refreshing real-time Divine exchange indexer for league: {self.league}...")
        league_slug = urllib.parse.quote(self.league, safe="")
        url = f"https://www.pathofexile.com/api/trade2/exchange/poe2/{league_slug}"
        payload = {
            "exchange": {
                "status": {"option": "online"},
                "have": ["chaos"],
                "want": ["divine"]
            }
        }
        
        response = self._send_request(url, data=payload, method="POST")
        if response and "result" in response:
            results = response["result"]
            rates = []
            
            # GGG Exchange response returns offers indexed by seller entry hashes
            for entry_id, entry_data in results.items():
                offers = entry_data.get("offers", [])
                for offer in offers:
                    exchange_data = offer.get("exchange", {})
                    item_data = offer.get("item", {})
                    
                    exc_currency = exchange_data.get("currency")
                    exc_amount = exchange_data.get("amount")
                    item_currency = item_data.get("currency")
                    item_amount = item_data.get("amount")
                    
                    if exc_currency == "chaos" and item_currency == "divine" and exc_amount and item_amount:
                        rate = float(exc_amount) / float(item_amount)
                        rates.append(rate)
            
            if rates:
                # Cull price-fixing outliers before averaging
                filtered_rates = cull_price_outliers(rates)[:5]
                avg_rate = sum(filtered_rates) / len(filtered_rates)
                print(f"[TRADE CLIENT] Live Divine rate indexer loaded successfully: 1 Divine = {avg_rate:.1f} Chaos")
                
                # Cache the results
                self.cache[cache_key] = {
                    "timestamp": time.time(),
                    "rate": avg_rate
                }
                self._save_cache()
                CRAFTING_COSTS_DB["divine_rate"] = avg_rate
                return avg_rate
                
        # Fallback to static weights standard rate if GGG Trade API is offline or rate-limited
        fallback_rate = CRAFTING_COSTS_DB.get("divine_rate", 150.0)
        print(f"[TRADE CLIENT] Live indexer offline or timed out. Falling back to static standard rate: {fallback_rate}c")
        return fallback_rate

    def _throttle(self):
        """Strict rate limiting to protect GGG endpoints from HTTP 429 blocks."""
        elapsed = time.time() - self.last_request_time
        if elapsed < self.request_delay:
            sleep_time = self.request_delay - elapsed
            time.sleep(sleep_time)
        self.last_request_time = time.time()

    def _send_request(self, url: str, data: Optional[Dict] = None, method: str = "GET") -> Optional[Dict]:
        self._throttle()
        try:
            req_data = json.dumps(data).encode("utf-8") if data else None
            headers = {
                "User-Agent": self.user_agent,
                "Content-Type": "application/json",
                "Accept": "application/json"
            }
            req = urllib.request.Request(url, data=req_data, headers=headers, method=method)
            with urllib.request.urlopen(req, timeout=10) as res:
                return json.loads(res.read().decode("utf-8"))
        except Exception as err:
            print(f"[TRADE CLIENT] HTTP Error: {err}")
            return None

    def search_item(self, query_payload: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """Hits GGG's trade search endpoint for PoE 2."""
        # Check cache first using hashed query string
        cache_key = json.dumps(query_payload, sort_keys=True)
        if cache_key in self.cache:
            # Simple 10-minute cache expiration
            cached_data = self.cache[cache_key]
            if time.time() - cached_data.get("timestamp", 0) < 600:
                print("[TRADE CLIENT] Using cached search query results.")
                return cached_data["response"]

        print(f"[TRADE CLIENT] Querying GGG Trade Search API for league: {self.league}...")
        league_slug = urllib.parse.quote(self.league, safe="")
        url = f"https://www.pathofexile.com/api/trade2/search/poe2/{league_slug}"
        response = self._send_request(url, data=query_payload, method="POST")
        
        if response and "id" in response:
            self.cache[cache_key] = {
                "timestamp": time.time(),
                "response": response
            }
            self._save_cache()
            return response
        return None

    def fetch_items(self, item_ids: List[str], query_id: str) -> Optional[Dict[str, Any]]:
        """Fetches details for a small subset of item IDs."""
        if not item_ids:
            return None
        ids_str = ",".join(item_ids[:10])  # Fetch at most 10 items to prevent huge payloads
        url = f"https://www.pathofexile.com/api/trade2/fetch/{ids_str}?query={query_id}"
        print(f"[TRADE CLIENT] Fetching item details for IDs: {ids_str}...")
        return self._send_request(url, method="GET")

    # ==========================================
    # STRATEGY 1: PSEUDO-STAT VALUATION ENGINE
    # ==========================================
    def appraise_pseudo_stat(self, base_type: str, pseudo_groupings: List[Dict[str, Any]]) -> str:
        """Prioritized primary strategy. Runs a single broad query and averages active listings."""
        self.fetch_live_divine_rate()
        # Convert Pydantic-like pseudo groups to official GGG search payload
        stats_filters = []
        
        # Mapping qualitative groupings to official GGG Trade API fields
        for grouping in pseudo_groupings:
            group_name = grouping.get("group_name", "").lower()
            min_val = grouping.get("min_combined_value", 0.0)
            
            # Common translation lookups
            id_val = "pseudo.pseudo_total_elemental_resistance"
            if "resistance" in group_name:
                id_val = "pseudo.pseudo_total_elemental_resistance"
            elif "life" in group_name:
                id_val = "pseudo.pseudo_total_life"
            elif "attribute" in group_name or "stat" in group_name:
                id_val = "pseudo.pseudo_total_attributes"
            
            stats_filters.append({
                "id": id_val,
                "value": {"min": min_val}
            })

        query_payload = {
            "query": {
                "status": {"option": "online"},
                "type": base_type,
                "stats": [
                    {
                        "type": "and",
                        "filters": stats_filters
                    }
                ]
            },
            "sort": {"price": "asc"} # Ascending: grab cheapest listings first
        }

        search_res = self.search_item(query_payload)
        if not search_res or not search_res.get("result"):
            print("[APPRAISAL] No active trade listings found matching pseudo-stat aggregates.")
            return "1 Chaos Orb"

        result_ids = search_res["result"]
        query_id = search_res["id"]
        self.last_query_id = query_id
        
        # Fetch up to 10 items (max single fetch batch) to detect & cull price-fixers via IQR
        fetch_res = self.fetch_items(result_ids[:10], query_id)
        if not fetch_res or not fetch_res.get("result"):
            return "1 Chaos Orb"

        prices_in_chaos = []
        for item_data in fetch_res["result"]:
            listing = item_data.get("listing", {})
            price_info = listing.get("price", {})
            cost = self.normalize_currency_to_chaos(price_info.get("amount"), price_info.get("currency"))
            if cost is not None:
                prices_in_chaos.append(cost)

        if not prices_in_chaos:
            return "5 Chaos Orbs"

        culled = cull_price_outliers(prices_in_chaos)
        avg_chaos = sum(culled) / len(culled)
        
        # Format human-readably
        if avg_chaos >= CRAFTING_COSTS_DB["divine_rate"]:
            div_val = avg_chaos / CRAFTING_COSTS_DB["divine_rate"]
            return f"{div_val:.1f} Divine Orbs"
        else:
            return f"{int(avg_chaos)} Chaos Orbs"

    # ==========================================
    # STRATEGY 2: CLIENT-SIDE CRAFTING FLOOR
    # ==========================================
    def appraise_crafting_floor(self, metadata: Dict[str, Any]) -> str:
        """Strictly deterministic local probability weights engine. Gemini outputs only materials."""
        self.fetch_live_divine_rate()
        components = metadata.get("essential_components", [])
        synergy_mult = metadata.get("synergy_multiplier", 1.0)
        
        total_cost_chaos = 0.0
        
        print(f"[APPRAISAL] Calculating deterministic crafting cost for: {components}")

        for comp in components:
            # Check essences
            if comp in CRAFTING_COSTS_DB["essences"]:
                cfg = CRAFTING_COSTS_DB["essences"][comp]
                cost = cfg["cost_chaos"] * cfg["avg_attempts"]
                total_cost_chaos += cost
                print(f" - {comp}: {cfg['cost_chaos']}c x {cfg['avg_attempts']} attempts = {cost}c")
            
            # Check orbs / spamming
            elif comp in CRAFTING_COSTS_DB["orbs"]:
                cfg = CRAFTING_COSTS_DB["orbs"][comp]
                if isinstance(cfg, dict): # E.g., Chaos spam
                    cost = cfg["cost_chaos"] * cfg["avg_attempts"]
                else: # Fixed costs
                    cost = cfg
                total_cost_chaos += cost
                print(f" - {comp}: Local fixed/avg cost = {cost}c")
                
            # Check metamods
            elif comp in CRAFTING_COSTS_DB["metamods"]:
                cost = CRAFTING_COSTS_DB["metamods"][comp]
                total_cost_chaos += cost
                print(f" - Metamod [{comp}]: {cost}c")
                
            # Check bases
            elif comp in CRAFTING_COSTS_DB["bases"]:
                cost = CRAFTING_COSTS_DB["bases"][comp]
                total_cost_chaos += cost
                print(f" - Base [{comp}]: {cost}c")
                
            # Fallback
            else:
                # Default unknown craft material flat cost
                total_cost_chaos += 20.0

        # Calculate final cost applying qualitative synergy multiplier
        final_chaos = total_cost_chaos * synergy_mult
        print(f" -> Synergy multiplier: {synergy_mult}x | Raw cost: {total_cost_chaos}c | Final cost: {final_chaos:.1f}c")

        if final_chaos >= CRAFTING_COSTS_DB["divine_rate"]:
            div_val = final_chaos / CRAFTING_COSTS_DB["divine_rate"]
            return f"{div_val:.1f} Divine Orbs"
        else:
            return f"{int(final_chaos)} Chaos Orbs"

    # ==========================================
    # STRATEGY 3: ISOLATED EXPERIMENTAL K-NN
    # ==========================================
    def appraise_knn_similarity(self, base_type: str, knn_params: Dict[str, Any]) -> str:
        """Experimental, heavily throttled distance regression. Isolated from standard pipelines."""
        self.fetch_live_divine_rate()
        print("[TRADE CLIENT] Executing heavily throttled K-NN similarity scan...")
        
        dimensions = knn_params.get("target_dimensions", [])
        weights = knn_params.get("dimension_weights", {})
        k = knn_params.get("k_neighbors", 3)
        
        # Broad lookup
        query_payload = {
            "query": {
                "status": {"option": "online"},
                "type": base_type
            },
            "sort": {"price": "asc"}
        }
        
        search_res = self.search_item(query_payload)
        if not search_res or not search_res.get("result"):
            return "5 Chaos Orbs"
            
        result_ids = search_res["result"]
        query_id = search_res["id"]
        self.last_query_id = query_id
        
        # Heavily throttled: Fetch at most 10 items to prevent 429 locks
        fetch_res = self.fetch_items(result_ids[:10], query_id)
        if not fetch_res or not fetch_res.get("result"):
            return "5 Chaos Orbs"
            
        # Simplified vector similarity math:
        # Distance calculation relative to target base 1.0 (assuming target item has highest/perfect rolls)
        neighbor_pricing = []
        for item in fetch_res["result"]:
            listing = item.get("listing", {})
            price_info = listing.get("price", {})
            amount = price_info.get("amount")
            currency = price_info.get("currency")
            cost = self.normalize_currency_to_chaos(amount, currency)
            if cost is None:
                continue
                
            # Build mock dimensions vector distance based on item mods matching dimensions list
            mods_str = "".join(item.get("item", {}).get("explicitMods", [])).lower()
            distance = 0.0
            
            for dim in dimensions:
                dim_weight = weights.get(dim, 1.0)
                # If neighbor lacks this crucial dimension mod, increase distance penalty
                if dim.lower() not in mods_str:
                    distance += 1.0 * dim_weight
                else:
                    distance += 0.2 * dim_weight # Similar/present
            
            neighbor_pricing.append((distance, cost))
            
        # Sort by distance ascending
        neighbor_pricing.sort(key=lambda x: x[0])
        
        if not neighbor_pricing:
            return "5 Chaos Orbs"
            
        # Compute distance-weighted average of top K neighbors
        top_k = neighbor_pricing[:k]
        total_weight = sum([1.0 / (dist + 0.1) for dist, _ in top_k])
        weighted_sum = sum([cost / (dist + 0.1) for dist, cost in top_k])
        
        final_chaos = weighted_sum / total_weight
        
        if final_chaos >= CRAFTING_COSTS_DB["divine_rate"]:
            div_val = final_chaos / CRAFTING_COSTS_DB["divine_rate"]
            return f"{div_val:.1f} Divine Orbs"
        else:
            return f"{int(final_chaos)} Chaos Orbs"

# Global dispatcher utility
def execute_appraisal_strategy(route: str, base_type: str, parameters: Dict[str, Any], client: TradeApiClient) -> str:
    if route == "PSEUDO_STAT":
        return client.appraise_pseudo_stat(base_type, parameters.get("pseudo_groupings", []))
    elif route == "CRAFTING_FLOOR":
        return client.appraise_crafting_floor(parameters)
    elif route == "KNN":
        return client.appraise_knn_similarity(base_type, parameters)
    else:
        return "10 Chaos Orbs"
