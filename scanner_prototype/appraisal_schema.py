import json
from typing import List, Dict, Optional
from pydantic import BaseModel, Field

# Define precise Pydantic schemas for structured Gemini outputs
# This acts as the template for Deno Edge routing or direct API bindings

class PseudoGrouping(BaseModel):
    group_name: str = Field(
        description="Functional category for pooling stats, e.g., 'Total Elemental Resistance', 'Total Flat Life', 'Total Caster Critical'."
    )
    mods: List[str] = Field(
        description="The list of specific item modifiers that fall into this group."
    )
    min_combined_value: float = Field(
        description="The combined lower-bound value of these pooled mods to search for on Trade API."
    )

class CraftingMetadata(BaseModel):
    essential_components: List[str] = Field(
        description="List of qualitative crafting ingredients needed. Gemini must NOT guess costs, only identify materials like 'Essence of Wrath', 'Veiled Orb', 'Prefixes Cannot Be Changed', 'Fractured Base'."
    )
    synergy_multiplier: float = Field(
        default=1.0,
        description="Qualitative multiplier (e.g. 1.0 - 1.5) representing how perfectly the stats align for the target build. E.g. three T1 spellcaster mods get a 1.4 synergy boost. No pricing guesses!"
    )

class KNNParameters(BaseModel):
    target_dimensions: List[str] = Field(
        description="The primary stats/affixes to prioritize as dimensions in our spatial distance calculation."
    )
    dimension_weights: Dict[str, float] = Field(
        description="Relative importance weights for each dimension in K-NN vector calculations. E.g., {'Life %': 1.5, 'Crit Multi': 1.2}."
    )

class KeyStatEvaluation(BaseModel):
    stat_name: str = Field(
        description="The clean name/description of the key stat (e.g., 'Added Fire Damage', 'Maximum Life', 'Elemental Resistance', 'Crit Multiplier')."
    )
    actual_value: float = Field(
        description="The parsed actual numerical value of this roll on the item."
    )
    min_possible: float = Field(
        description="The typical minimum roll possible for this stat tier or base item tier."
    )
    max_possible: float = Field(
        description="The typical maximum roll possible for this stat tier or base item tier."
    )
    roll_rating: str = Field(
        description="Qualitative rating of the roll: 'Perfect', 'Excellent', 'Above Average', 'Average', or 'Low'."
    )

class AppraisalDecision(BaseModel):
    name: str = Field(description="The formal name of the item, or base name if rare.")
    base_type: str = Field(description="The base type of the gear (e.g., 'Amber Amulet', 'Eternal Sword').")
    rarity: str = Field(description="Item rarity: Unique, Rare, Magic, or Normal.")
    item_level: int = Field(default=80, description="Item level (ilvl) as parsed from the text.")
    level_req: int = Field(default=0, description="Required level to equip the item.")
    explicit_mods: List[str] = Field(default=[], description="List of raw explicit modifiers parsed from the item.")
    implicit_mods: List[str] = Field(default=[], description="List of raw implicit modifiers parsed from the item.")
    
    target_archetype: str = Field(
        description="The primary build archetype this item is designed for (e.g., 'Cold Conversion Bow', 'Aura Stacker Ring', 'Bleed Bow', 'Chaos DoT Caster')."
    )
    
    strategy_route: str = Field(
        description="The mathematical valuation strategy to route to: 'PSEUDO_STAT', 'CRAFTING_FLOOR', or 'KNN'."
    )
    
    pseudo_groupings: Optional[List[PseudoGrouping]] = Field(
        default=[],
        description="Required if strategy_route is 'PSEUDO_STAT'. Groups individual stats into functional aggregates to maximize Trade API query volume."
    )
    
    crafting_metadata: Optional[CraftingMetadata] = Field(
        default=None,
        description="Required if strategy_route is 'CRAFTING_FLOOR'. Defines qualitative metadata components to resolve price via static local math weights."
    )
    
    knn_parameters: Optional[KNNParameters] = Field(
        default=None,
        description="Required if strategy_route is 'KNN'. Defines the multi-parameter dimension vectors for experimental neighbor analysis."
    )
    
    key_stats_evaluation: Optional[List[KeyStatEvaluation]] = Field(
        default=[],
        description="Detailed qualitative evaluations for the 2-4 key stats determining the item's valuation, including actual rolls, roll range bounds, and ratings."
    )
    
    bot_culling_logs: str = Field(
        default="",
        description="Qualitative review of trade listings that would be culled (e.g., identifying fake bot posts or outliers)."
    )
    
    flavor_text: str = Field(
        default="",
        description="A brief, thematic, or humorous comment from a hypothetical guild member about the item."
    )
    
    confidence_score: int = Field(
        default=85,
        description="A self-assessed rating from 1 to 100 on how confident you are in this pricing strategy and build alignment."
    )
    
    confidence_reason: str = Field(
        default="",
        description="A brief qualitative reason explaining the confidence score, citing build synergies or potential volatility."
    )


# System instructions to lock Gemini into a qualitative-only mindset
APPRAISAL_SYSTEM_INSTRUCTION = """
You are the Strategic Router and Qualitative Metadata Engine for the GLG PoE2 Appraisal system.
Your job is to analyze raw copied item text, identify its qualitative stats/archetype, and decide the optimal mathematical valuation route.

CRITICAL CONSTRAINTS:
1. NO PROBABILITY GUESSING: Under Strategy 2 (CRAFTING_FLOOR), you MUST NEVER output raw probability counts (e.g., 'avg_essences_needed: 150') or hardcoded prices. Output only the 'essential_components' list and the qualitative 'synergy_multiplier'. The client-side system will calculate actual crafting math using a static local weight database.
2. ROUTING PREFERENCE: Prioritize 'PSEUDO_STAT' as the primary routing engine for standard high-end gear. Choose 'CRAFTING_FLOOR' only for near-perfect multi-T1/T2 craftable rares that serve highly specific archetypes. Keep 'KNN' isolated for niche, experimental, or highly volatile items (like jewels and cluster jewels).
3. SELF-ASSESSED TRUST INDEX: You must assign a 'confidence_score' (1-100) and 'confidence_reason'. Green (90-100) represents high-volume meta items or pure commodities. Yellow/Orange (60-89) represents good stats but off-meta or niche synergies. Red (<60) represents conflictive stats with extreme volatility.
4. META-CONTEXT AWARENESS: If a user prepends '[META-CONTEXT: <context_text>]' at the top of the item text, you MUST read it, identify the active league meta hype (e.g., streamer bow meta), factor this directly into your qualitative decisions (such as boosting synergy_multiplier up to 1.8x for CRAFTING_FLOOR if highly demanded), and explain this active multiplier in the confidence_reason and flavor_text!
5. KEY STAT ROLL EVALUATIONS: You must populate the 'key_stats_evaluation' array with the 2-4 most valuable/important explicit rolls on the item. For each of these key stats, identify the parsed numerical value, estimate the minimum and maximum possible roll bounds for that stat tier on that base item type, and assign a qualitative roll rating ('Perfect', 'Excellent', 'Above Average', 'Average', or 'Low').
"""
