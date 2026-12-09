/**
 * 3.4 round 3, R9 "Hide what nobody uses" (owner 2026-12-09; production, last 30 days: Debates 3 people, DMs 2;
 * trades, gifts, battles, comparison votes and feed polls 0). The ways IN to these features are gone from the web app;
 * their pages, routes and code stay, so a deep link, a notification or an old share still opens without a crash.
 *
 * One place, so bringing a feature back is one line. Training, Trials and Missions are NOT here: they stay reachable
 * in two taps from Profile and from the capture card. Fusion and Comparison posts stay too.
 */
export const HIDDEN_ENTRY_POINTS = {
    /** "Start a debate" (chat •••, step sections, the Bond tab), the locked Debates chip, pinned feed debates, the card's debates list, the Settings roster row, the Diary tab. */
    debates: true,
    /** The feedback poll card in the Discover feed. */
    feedPolls: true,
    /** Offer on a post or card, Trades in Settings. */
    trades: true,
    /** Gift on a post, the card's gifts panel, Gifts in Settings. */
    gifts: true,
    /** Battles / arena / matchups (already redirects to Debates; nothing may link to them). */
    battles: true,
    /** Wildlife Guides in Settings and the Shop tab's guides. */
    guideSales: true,
    /** Earnings in Settings. */
    creatorEarnings: true,
    /** The Shop (Settings → Shop, the Profile's Shop tab). */
    shop: true,
    /** A Widgets promo (the web never had one; listed so nothing adds it back). */
    widgets: true,
    /** The Profile's Diary tab (problems worked through, public debates). */
    diary: true
} as const;

export type HiddenEntryPoint = keyof typeof HIDDEN_ENTRY_POINTS;

/** Whether a feature's ways in are hidden on the web app. */
export function entryHidden(feature: HiddenEntryPoint): boolean {
    return HIDDEN_ENTRY_POINTS[feature];
}
