import {CREDIT_REASON_WORDS_EN, type CreditReasonWords} from "@/lib/credit-reason-words";

/**
 * Credit history (iOS `CreditTransactionItem.humanLabel` and
 * `signedDeltaText`): each `credit_transactions` row as the line iOS shows,
 * in the reader's words. Pure; the read is `data/credit-history.ts`.
 */

export type CreditTransaction = {
    id: string;
    delta: number;
    reason: string;
    createdAt: string;
    metadata: {
        product_code?: string | null;
        action?: string | null;
        mission_title?: string | null;
        stat?: string | null;
    } | null;
};

const PRO_CODES = new Set(["pro_upgrade", "pro_upgrade_annual", "pro_annual"]);

function capitalizeWords(text: string) {
    return text.split(" ").map((word) => (word ? word[0].toUpperCase() + word.slice(1).toLowerCase() : word)).join(" ");
}

export function decodeCreditTransactions(raw: unknown): CreditTransaction[] {
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((row) => {
        if (!row || typeof row !== "object") return [];
        const record = row as Record<string, unknown>;
        const id = typeof record.id === "string" ? record.id : null;
        const delta = Number(record.delta);
        const createdAt = typeof record.created_at === "string" ? record.created_at : null;
        if (!id || !Number.isFinite(delta) || !createdAt) return [];
        const metadata = record.metadata && typeof record.metadata === "object" ? record.metadata as CreditTransaction["metadata"] : null;
        return [{id, delta, reason: typeof record.reason === "string" ? record.reason : "", createdAt, metadata}];
    });
}

type ReasonKey = keyof CreditReasonWords;

/** What each action of the ledger is called: first when it takes Credits, then when it gives them. */
const ACTIONS: Record<string, [ReasonKey | null, ReasonKey | null]> = {
    scan_analysis: ["scan", "scanBack"],
    scan_analysis_refund: [null, "scanBack"],
    capture_gate_refund_2026_11: [null, "scanBack"],
    reanalysis: ["reanalysis", "reanalysisBack"],
    premium_unlock: ["premium", "premiumBack"],
    pro_monthly_credits: ["purchaseUndone", "proCredits"],
    google_play_purchase: [null, "purchase"],
    app_store_refund: ["purchaseUndone", "added"],
    app_store_pro_refund: ["purchaseUndone", "added"],
    google_play_refund: ["purchaseUndone", "added"],
    paddle_pro_refund: ["purchaseUndone", "added"],
    signup_starter: [null, "starter"],
    referral_reward_inviter: [null, "referral"],
    referral_reward_invitee: [null, "welcome"],
    wild_unique_species_credit: [null, "firstCapture"],
    holiday_gift: [null, "holidayGift"],
    delay_gift: [null, "waitGift"],
    stuck_photos_gift: [null, "stuckGift"],
    admin_grant: [null, "team"],
    ark_survival: [null, "arkEarnings"],
    ark_earnings: [null, "arkEarnings"],
    heart_heal: ["hearts", "added"],
    season_heart: ["hearts", "added"],
    season_heart_back: [null, "added"],
    season_prize: [null, "lastStanding"],
    ark_revive: ["hearts", "added"],
    ark_upkeep: ["upkeep", "added"],
    wild_release: ["released", "releasedBack"],
    wild_release_refund: [null, "releasedBack"],
    ark_dialogue_voice: ["arkVoices", "arkVoicesBack"],
    ark_dialogue_voice_refund: [null, "arkVoicesBack"],
    ark_gathering_voice: ["arkVoices", "arkVoicesBack"],
    ark_gathering_voice_refund: [null, "arkVoicesBack"],
    ark_gathering_live: ["arkMeeting", "arkMeetingBack"],
    ark_gathering_live_refund: [null, "arkMeetingBack"],
    // Old Applied Insight refreshes and paid chat messages are both the animal chat now.
    applied_insight_refresh: ["chat", "chatBack"],
    animal_chat_message: ["chat", "chatBack"],
    animal_chat_refund: [null, "chatBack"],
    animal_chat_speech: ["speech", "speechBack"],
    animal_chat_speech_refund: [null, "speechBack"],
    capture_gift: ["gift", "giftBack"],
    capture_gift_refund: [null, "giftBack"],
    debate_win: [null, "debateWon"],
    animal_trial_reward: [null, "trial"],
    animal_power_reward: [null, "power"],
    fused_power_reward: [null, "fusedPower"],
    training_reward: [null, "training"],
    stat_boost: ["trainedStat", "trainedBack"],
    health_restore: ["health", "healthBack"],
    principle_fusion: ["fusion", "added"],
    challenge_stake_escrow_debit: ["stake", "stakeBack"],
    challenge_stake_draw_refund: [null, "stakeBack"],
    challenge_stake_payout: [null, "payout"],
    challenge_ai_payout: [null, "payout"],
    challenge_ai_payout_reversal: ["payoutUndone", null],
    capture_credit_offer_escrow: ["cardOffer", "cardOfferBack"],
    capture_credit_offer_expired_refund: [null, "cardOfferBack"],
    capture_credit_offer_payout: [null, "cardSold"],
    animal_pack_purchase: ["packBought", null],
    animal_pack_sale: [null, "packSold"],
    wildlife_guide_purchase: ["guideBought", "guideBack"],
    wildlife_guide_refund: [null, "guideBack"],
    instagram_import_photo: ["instagram", "instagramBack"],
    instagram_import_video: ["instagram", "instagramBack"],
    instagram_import_screening: ["instagram", "instagramBack"],
    instagram_import_release: [null, "instagramBack"],
    balance_reconciliation: ["corrected", "corrected"],
    anticheat_clawback: ["rules", null]
};

/** The line for a movement the table above does not know, by its kind. */
function plainReason(reason: string, spent: boolean): ReasonKey {
    switch (reason.toLowerCase()) {
        case "analysis": return spent ? "scan" : "scanBack";
        case "purchase": return "purchase";
        case "grant": return "bonus";
        case "refund": return "refund";
        case "adjustment": return "adjustment";
        default: return spent ? "used" : "added";
    }
}

export function creditTransactionLabel(item: CreditTransaction, words: CreditReasonWords = CREDIT_REASON_WORDS_EN): string {
    const {delta, metadata} = item;
    switch (metadata?.product_code) {
        case "purchase_25": return words.bought25;
        case "purchase_100": return words.bought100;
        default: if (PRO_CODES.has(metadata?.product_code ?? "")) return words.pro;
    }
    const action = metadata?.action ?? "";
    const spent = delta < 0;
    if (action === "mission_reward" && !spent) return metadata?.mission_title || words.mission;
    const stat = action === "stat_boost" && spent ? metadata?.stat?.replace(/_/g, " ") : null;
    if (stat) return words.trained.replace("{stat}", capitalizeWords(stat));
    return words[ACTIONS[action]?.[spent ? 0 : 1] ?? plainReason(item.reason, spent)];
}

/** "+25", "-2", or "PRO" for a Pro purchase. */
export function creditTransactionDelta(item: CreditTransaction): string {
    if (PRO_CODES.has(item.metadata?.product_code ?? "")) return "PRO";
    return `${item.delta >= 0 ? "+" : ""}${item.delta}`;
}
