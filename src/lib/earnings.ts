/**
 * Phase 2 Earnings ledger decode contracts for web.
 * No UI wiring. No fake balances. Server remains authoritative.
 */

import {APP_MARKET_WORDS_EN, fillAppMarketWords, type AppMarketWords} from "@/lib/app-market-words";

export type EarningsCurrencyBalance = {
    currencyCode: string;
    pendingAmountMinor: number;
    availableAmountMinor: number;
    heldAmountMinor: number;
    paidAmountMinor: number;
    lifetimeEarnedAmountMinor: number;
};

export type EarningsSummary = {
    balances: EarningsCurrencyBalance[];
};

export type EarningEntry = {
    id: string;
    currencyCode: string;
    amountMinor: number;
    sourceType: string;
    displayStatus: string;
    displayLabel: string;
    createdAt: string;
    sourceReference: string;
};

export type EarningActivityItem = {
    id: string;
    sourceType: string;
    sourceId: string;
    displayTitle: string;
    amountMinor: number;
    currencyCode: string;
    currentStatus: string;
    earnedAt: string;
    latestStatusAt: string;
    payoutId: string | null;
    amountPrefix: string;
};

export const EARNINGS_ALLOWED_SOURCE_TYPES = [
    "creator_reward",
    "guide_settlement",
    "campaign_reward",
    "adjustment",
    "payout",
    "merch_commission",
] as const;

export const EARNINGS_FORBIDDEN_SOURCE_TYPES = [
    "credit",
    "gift",
    "endorsement",
    "xp",
    "score",
    "pvp",
    "pack",
    "credit_offer",
] as const;

export function mapEarningsSummaryRow(row: Record<string, unknown>): EarningsCurrencyBalance {
    return {
        currencyCode: String(row.currency_code ?? ""),
        pendingAmountMinor: Number(row.pending_amount_minor ?? 0),
        availableAmountMinor: Number(row.available_amount_minor ?? 0),
        heldAmountMinor: Number(row.held_amount_minor ?? 0),
        paidAmountMinor: Number(row.paid_amount_minor ?? 0),
        lifetimeEarnedAmountMinor: Number(row.lifetime_earned_amount_minor ?? 0),
    };
}

export function mapEarningEntryRow(row: Record<string, unknown>): EarningEntry {
    return {
        id: String(row.id ?? ""),
        currencyCode: String(row.currency_code ?? ""),
        amountMinor: Number(row.amount_minor ?? 0),
        sourceType: String(row.source_type ?? ""),
        displayStatus: String(row.display_status ?? ""),
        displayLabel: String(row.display_label ?? ""),
        createdAt: String(row.created_at ?? ""),
        sourceReference: String(row.source_reference ?? ""),
    };
}

export function mapEarningActivityRow(row: Record<string, unknown>): EarningActivityItem {
    return {
        id: String(row.id ?? ""),
        sourceType: String(row.source_type ?? ""),
        sourceId: String(row.source_id ?? ""),
        displayTitle: String(row.display_title ?? "Earning"),
        amountMinor: Number(row.amount_minor ?? 0),
        currencyCode: String(row.currency_code ?? ""),
        currentStatus: String(row.current_status ?? ""),
        earnedAt: String(row.earned_at ?? ""),
        latestStatusAt: String(row.latest_status_at ?? ""),
        payoutId: row.payout_id ? String(row.payout_id) : null,
        amountPrefix: String(row.amount_prefix ?? ""),
    };
}


export type CreatorRewardReceiptSummary = {
    periodId: string;
    periodSlug: string;
    periodDisplayName: string;
    periodStart: string | null;
    periodEnd: string | null;
    currencyCode: string;
    amountMinor: number;
    status: string;
    financialStatus: string | null;
    eligibilityState: string;
    contributionCategories: string[];
    createdAt: string | null;
    // Provider-confirmed payment provenance (populated for paid rewards only).
    paidAt: string | null;
    provider: string | null;
    paymentMethodLabel: string | null;
    providerPaymentReference: string | null;
    providerTransferRef: string | null;
    destinationMask: string | null;
    finalSourceAmountMinor: number | null;
    finalSourceCurrency: string | null;
    finalTargetAmountMinor: number | null;
    finalTargetCurrency: string | null;
};

export type CreatorRewardReceiptDetail = CreatorRewardReceiptSummary & {
    eligibilityMessage: string | null;
};

/**
 * Parse the canonical `payment_details` JSON object returned by the Creator
 * Reward receipt RPCs (`list_my_creator_reward_receipts` /
 * `get_my_creator_reward_receipt`). This is the single source of truth for paid
 * receipt provenance, built server-side from the provider-final payout snapshot.
 */
export function parseReceiptPaymentDetails(raw: unknown) {
    const details = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const provider = details.provider ? String(details.provider) : null;
    return {
        paidAt: details.paid_at ? String(details.paid_at) : null,
        provider,
        paymentMethodLabel: provider ? "Wise" : null,
        providerPaymentReference: details.payment_reference ? String(details.payment_reference) : null,
        providerTransferRef: details.provider_transfer_ref ? String(details.provider_transfer_ref) : null,
        destinationMask: details.destination_mask ? String(details.destination_mask) : null,
        finalSourceAmountMinor:
            details.source_amount_minor == null ? null : Number(details.source_amount_minor),
        finalSourceCurrency: details.source_currency ? String(details.source_currency) : null,
        finalTargetAmountMinor:
            details.target_amount_minor == null ? null : Number(details.target_amount_minor),
        finalTargetCurrency: details.target_currency ? String(details.target_currency) : null,
    };
}

export function mapCreatorRewardReceiptSummary(row: Record<string, unknown>): CreatorRewardReceiptSummary {
    return {
        periodId: String(row.period_id ?? ""),
        periodSlug: String(row.period_slug ?? ""),
        periodDisplayName: String(row.period_display_name ?? ""),
        periodStart: row.period_start ? String(row.period_start) : null,
        periodEnd: row.period_end ? String(row.period_end) : null,
        currencyCode: String(row.currency_code ?? ""),
        amountMinor: Number(row.amount_minor ?? 0),
        status: String(row.status ?? ""),
        financialStatus: row.financial_status ? String(row.financial_status) : null,
        eligibilityState: String(row.eligibility_state ?? ""),
        contributionCategories: Array.isArray(row.contribution_categories)
            ? row.contribution_categories.map(String)
            : [],
        createdAt: row.created_at ? String(row.created_at) : null,
        ...parseReceiptPaymentDetails(row.payment_details),
    };
}

export function mapCreatorRewardReceiptDetail(row: Record<string, unknown>): CreatorRewardReceiptDetail {
    return {
        ...mapCreatorRewardReceiptSummary(row),
        eligibilityMessage: row.eligibility_message ? String(row.eligibility_message) : null,
    };
}

export type CreatorRewardPeriodProgress = {
    featureEnabled: boolean;
    mayParticipate: boolean;
    isProvisional: boolean;
    eligibility: {state: string; message: string | null};
    period: {
        id: string;
        displayName: string;
        status: string;
        currencyCode: string;
        poolAmountMinor: number | null;
        daysRemaining: number | null;
        timelineFraction: number | null;
    } | null;
    activity: {
        liveCaptureCount: number;
        uniqueSpeciesCount: number;
        activeDays: number;
        averageGrade: number | null;
        giftUniqueSenders: number;
        giftCount: number;
    };
    signals: Array<{
        key: string;
        title: string;
        subtitle: string;
        count: number;
        target: number;
        fraction: number;
        active: boolean;
        systemImage?: string;
    }>;
};

export function mapCreatorRewardPeriodProgress(raw: unknown): CreatorRewardPeriodProgress {
    const row = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const eligibility = (row.eligibility && typeof row.eligibility === "object"
        ? row.eligibility
        : {}) as Record<string, unknown>;
    const period = row.period && typeof row.period === "object" ? (row.period as Record<string, unknown>) : null;
    const activity = (row.activity && typeof row.activity === "object" ? row.activity : {}) as Record<string, unknown>;
    const signals = Array.isArray(row.signals) ? row.signals : [];

    return {
        featureEnabled: Boolean(row.featureEnabled),
        mayParticipate: Boolean(row.mayParticipate),
        isProvisional: row.isProvisional !== false,
        eligibility: {
            state: String(eligibility.state ?? "feature_disabled"),
            message: eligibility.message ? String(eligibility.message) : null,
        },
        period: period
            ? {
                  id: String(period.id ?? ""),
                  displayName: String(period.displayName ?? ""),
                  status: String(period.status ?? ""),
                  currencyCode: String(period.currencyCode ?? "GBP"),
                  poolAmountMinor:
                      period.poolAmountMinor == null ? null : Number(period.poolAmountMinor),
                  daysRemaining: period.daysRemaining == null ? null : Number(period.daysRemaining),
                  timelineFraction:
                      period.timelineFraction == null ? null : Number(period.timelineFraction),
              }
            : null,
        activity: {
            liveCaptureCount: Number(activity.liveCaptureCount ?? 0),
            uniqueSpeciesCount: Number(activity.uniqueSpeciesCount ?? 0),
            activeDays: Number(activity.activeDays ?? 0),
            averageGrade: activity.averageGrade == null ? null : Number(activity.averageGrade),
            giftUniqueSenders: Number(activity.giftUniqueSenders ?? 0),
            giftCount: Number(activity.giftCount ?? 0),
        },
        signals: signals.map((s) => {
            const signal = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
            return {
                key: String(signal.key ?? ""),
                title: String(signal.title ?? signal.key ?? ""),
                subtitle: String(signal.subtitle ?? ""),
                count: Number(signal.count ?? 0),
                target: Number(signal.target ?? 1),
                fraction: Number(signal.fraction ?? 0),
                active: Boolean(signal.active),
                systemImage: signal.systemImage ? String(signal.systemImage) : undefined,
            };
        }),
    };
}

/** The period card's title; `words` is the reader's `appMarket` (English when left out). */
export function eligibilityTitle(state: string, words: AppMarketWords = APP_MARKET_WORDS_EN): string {
    switch (state) {
        case "participating":
            return words.earningsEligibilityParticipating;
        case "period_closing":
            return words.earningsEligibilityPeriodClosing;
        case "waiting_for_period":
            return words.earningsEligibilityWaiting;
        case "not_participating":
            return words.earningsEligibilityNotParticipating;
        case "excluded":
            return words.earningsEligibilityExcluded;
        case "feature_disabled":
            return words.earningsEligibilityFeatureDisabled;
        default:
            return words.earningsEligibilityDefault;
    }
}

export type PayoutChecklistItem = {
    id: string;
    title: string;
    detail: string;
    isComplete: boolean;
};

export function scrubConsumerPayoutCopy(text?: string | null): string | null {
    if (!text) return null;
    const banned = [
        "Wise",
        "Ghostseed",
        "corridor",
        "finance",
        "manual",
        "provider",
        "recipient ref",
        "account requirements",
        "without an app update",
        "eligibility confirmed",
    ];
    if (banned.some((b) => text.toLowerCase().includes(b.toLowerCase()))) return null;
    return text;
}

/** The three payout steps; `words` is the reader's `appMarket` (English when left out). */
export function payoutChecklist(setup: {
    setupComplete?: boolean;
    payoutsEnabled?: boolean;
    canWithdraw?: boolean;
    maskedDestination?: string | null;
    destinationCountry?: string | null;
    destinationCurrency?: string | null;
    reasonCodes?: string[];
    payoutSlaDays?: number;
    availableAmountMinor?: number;
    targetPayBy?: string | null;
    blockerDetail?: string | null;
    nextStep?: string | null;
}, words: AppMarketWords = APP_MARKET_WORDS_EN): PayoutChecklistItem[] {
    const reasons = setup.reasonCodes ?? [];
    const done = (code: string) =>
        !reasons.some((r) => r === code || r.startsWith(code));
    const scrub = scrubConsumerPayoutCopy;
    const countryUnsupported = !done("country_unsupported");

    const setupDetail = setup.setupComplete
        ? setup.maskedDestination || words.earningsChecklistSetupSaved
        : countryUnsupported
          ? words.earningsChecklistSetupUnsupported
          : scrub(setup.blockerDetail) || words.earningsChecklistSetupAdd;

    const corridors = (
        setup as {
            corridors?: Array<{
                countryCode?: string;
                currencyCode?: string;
                minimumPayoutAmountMinor?: number;
            }>;
        }
    ).corridors;
    const matchedCorridor = corridors?.find(
        (c) =>
            c.countryCode === setup.destinationCountry &&
            c.currencyCode === setup.destinationCurrency
    );
    const minimum = matchedCorridor?.minimumPayoutAmountMinor;
    const currency = setup.destinationCurrency;
    const available = setup.availableAmountMinor ?? 0;
    const minimumDetail =
        minimum == null || !currency
            ? words.earningsChecklistMinimumNone
            : available >= minimum
              ? words.earningsChecklistMinimumReached
              : fillAppMarketWords(words.earningsChecklistMinimumMore, {amount: formatEarningsMinor(Math.max(0, minimum - available), currency)});

    return [
        {
            id: "setup",
            title: words.earningsChecklistSetupTitle,
            detail: setupDetail,
            isComplete: Boolean(setup.setupComplete),
        },
        {
            id: "legal",
            title: words.earningsChecklistLegalTitle,
            detail:
                setup.setupComplete || (done("legal_capacity") && done("monetization_profile_missing"))
                    ? words.earningsChecklistLegalConfirmed
                    : words.earningsChecklistLegalPending,
            isComplete: done("legal_capacity") && done("monetization_profile_missing"),
        },
        {
            id: "minimum",
            title: words.earningsChecklistMinimumTitle,
            detail: minimumDetail,
            isComplete: minimum != null && available >= minimum,
        },
    ];
}

/**
 * The state of a reward or a payment in the reader's words. Null for a state this build does not know: then nothing is said,
 * never the database's own word ("no_allocation").
 */
export function earningStatusLabel(status: string, words: AppMarketWords = APP_MARKET_WORDS_EN): string | null {
    switch (status.trim().toLowerCase()) {
        case "pending":
            return words.earningsStatusPending;
        case "available":
            return words.earningsStatusAvailable;
        case "held":
            return words.earningsStatusHeld;
        case "paid":
            return words.earningsStatusPaid;
        case "adjustment":
            return words.earningsStatusAdjustment;
        case "reversed":
        case "reversal":
            return words.earningsStatusReversal;
        case "under_review":
        case "risk_review":
            return words.earningsStatusUnderReview;
        case "no_allocation":
            return words.earningsStatusNoReward;
        case "not_eligible":
            return words.earningsEligibilityExcluded;
        default:
            return null;
    }
}

/** The second line of a reward receipt: what became of the period, and the amount when there is one. */
export function rewardReceiptLine(receipt: Pick<CreatorRewardReceiptSummary, "status" | "amountMinor" | "currencyCode">, words: AppMarketWords = APP_MARKET_WORDS_EN): string {
    const status = receipt.status.trim().toLowerCase();
    if (status === "calculating") return words.earningsReceiptFinalizing;
    if (status === "calculated") return words.earningsReceiptCalculated;
    if (status === "finalized" && receipt.amountMinor === 0) return words.earningsReceiptConfirmed;
    const label = earningStatusLabel(status, words);
    if (receipt.amountMinor === 0 && (status === "no_allocation" || status === "not_eligible")) return label ?? "";
    return [label, formatEarningsMinor(receipt.amountMinor, receipt.currencyCode)].filter(Boolean).join(" · ");
}

export function formatEarningsMinor(amountMinor: number, currencyCode: string, locale = "en-US"): string {
    return new Intl.NumberFormat(locale, { style: "currency", currency: currencyCode || "USD" }).format(amountMinor / 100);
}

export function hasAnyEarningsBalance(balances: EarningsCurrencyBalance[]): boolean {
    return balances.some((b) =>
        b.pendingAmountMinor !== 0 ||
        b.availableAmountMinor !== 0 ||
        b.heldAmountMinor !== 0 ||
        b.paidAmountMinor !== 0 ||
        b.lifetimeEarnedAmountMinor !== 0
    );
}

/** The English copy block, kept for callers that read it directly; the strings live in `app-market-words.ts`. */
export const EARNINGS_COPY = {
    homeSupporting: APP_MARKET_WORDS_EN.earningsHomeSupporting,
    emptyTitle: APP_MARKET_WORDS_EN.earningsEmptyTitle,
    emptyBody: APP_MARKET_WORDS_EN.earningsEmptyBody,
    creditsAreSeparateTitle: APP_MARKET_WORDS_EN.earningsCreditsSeparateTitle,
    creditsAreSeparateBody: APP_MARKET_WORDS_EN.earningsCreditsSeparateBody,
    payoutsTitle: APP_MARKET_WORDS_EN.earningsPayoutsTitle,
    payoutsComingLater: APP_MARKET_WORDS_EN.earningsPayoutsComingLater,
    availableNoPayoutNote: APP_MARKET_WORDS_EN.earningsAvailableNoPayoutNote,
    setUpPayoutsTitle: APP_MARKET_WORDS_EN.earningsSetUpPayoutsTitle,
    setUpPayoutsBody: APP_MARKET_WORDS_EN.earningsSetUpPayoutsBody,
    payoutsReadyTitle: APP_MARKET_WORDS_EN.earningsPayoutsReadyTitle,
    payoutsNotAvailableYet: APP_MARKET_WORDS_EN.earningsPayoutsNotAvailableYet,
    requestPayoutTitle: APP_MARKET_WORDS_EN.earningsRequestPayoutTitle,
    requestPayoutCTA: APP_MARKET_WORDS_EN.earningsRequestPayoutCta,
    requestPayoutYouSend: APP_MARKET_WORDS_EN.earningsRequestPayoutYouSend,
    requestPayoutYouReceive: APP_MARKET_WORDS_EN.earningsRequestPayoutYouReceive,
    requestPayoutMethod: APP_MARKET_WORDS_EN.earningsRequestPayoutMethod,
    requestPayoutRate: APP_MARKET_WORDS_EN.earningsRequestPayoutRate,
    requestPayoutFee: APP_MARKET_WORDS_EN.earningsRequestPayoutFee,
    requestPayoutFeeCovered: APP_MARKET_WORDS_EN.earningsRequestPayoutFeeCovered,
    requestPayoutEstimateNote: APP_MARKET_WORDS_EN.earningsRequestPayoutEstimateNote,
    requestPayoutHeldNote: APP_MARKET_WORDS_EN.earningsRequestPayoutHeldNote,
    giftsSignal: APP_MARKET_WORDS_EN.earningsGiftsSignal,
    score: APP_MARKET_WORDS_EN.earningsScoreNote,
    pool: APP_MARKET_WORDS_EN.earningsPoolNote,
    paymentModelNote: APP_MARKET_WORDS_EN.earningsPaymentModelNote,
    dontSeeCountry: APP_MARKET_WORDS_EN.earningsDontSeeCountry,
    comingSoonBody: APP_MARKET_WORDS_EN.earningsComingSoonBody,
    countryLabel: APP_MARKET_WORDS_EN.earningsCountryLabel,
    currencyLabel: APP_MARKET_WORDS_EN.earningsCurrencyLabel,
    legalCapacityHint: APP_MARKET_WORDS_EN.earningsLegalCapacityHint,
    privacyNote: APP_MARKET_WORDS_EN.earningsPrivacyNote,
} as const;
