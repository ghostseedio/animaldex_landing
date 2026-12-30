import TierBadge from "@/app/[locale]/(composited)/rankings/_components/tier-badge";

type TierLegendProps = {
    tiers: string[];
    /** A list's own words for its tiers. */
    words?: Record<string, string>;
};

const definitions: Record<string, string> = {
    S: "category leaders with the strongest evidence or AnimalDex stat profile",
    A: "high-ranking specialists that remain near the top of the comparison",
    B: "strong fits with clear category relevance",
    C: "credible entries with narrower or more contextual advantages",
    D: "weaker category fits included for broad comparison",
    E: "edge cases or low-fit entries in expanded lists"
};

/** What the letters mean: a fold for the page's list of folds. */
export default function TierLegend({tiers, words}: TierLegendProps) {
    const uniqueTiers = Array.from(new Set(tiers)).sort((left, right) => "SABCDE".indexOf(left) - "SABCDE".indexOf(right));

    if (uniqueTiers.length === 0) {
        return null;
    }

    return (
        <details className="fold">
            <summary><h2>Tier guide</h2></summary>
            <div>
                <p>
                    Tier labels summarize category fit for this list. They are not interchangeable across unrelated measurements such as speed, bite force, cognition, or body size.
                </p>
                <dl className="mt-4 flex flex-col gap-3">
                    {uniqueTiers.map((tier) => (
                        <div key={tier} className="flex items-start gap-3">
                            <dt><TierBadge tier={tier} /></dt>
                            <dd className="pt-1">{words?.[tier] ?? definitions[tier] ?? definitions.E}</dd>
                        </div>
                    ))}
                </dl>
            </div>
        </details>
    );
}
