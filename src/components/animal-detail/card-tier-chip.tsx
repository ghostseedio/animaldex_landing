import BattleTierChip from "@/app/[locale]/(composited)/animals/battle-tier-chip";
import {isUnratedCard, parseCaptureBattleTier, type CaptureBattleStats} from "@/lib/capture-battle-tier";

/**
 * A card's tier chip: the letter the card's data carries (the server's `battle_tier`), or "Unrated" for an animal
 * that could not be identified. No letter in the data, no chip.
 */
export default function CardTierChip({tier, stats, word, unratedLabel, testId}: {
    tier: string | null | undefined;
    stats: Partial<CaptureBattleStats> | null | undefined;
    word: string;
    unratedLabel: string;
    testId?: string;
}) {
    const letter = parseCaptureBattleTier(tier);
    if (!letter) return null;
    return (
        <BattleTierChip
            tier={isUnratedCard({tier: letter, baseStats: stats}) ? "unrated" : letter}
            label={word}
            title={isUnratedCard({tier: letter, baseStats: stats}) ? unratedLabel : `${word} ${letter}`}
            unratedLabel={unratedLabel}
            compact
            square
            testId={testId}
        />
    );
}
