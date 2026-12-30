/**
 * C34-PROFILE "Your shop & earnings" (AnimalDex-work/c34-profile/CONTRACT.md §4, §9): pure rules for the screen.
 *
 * - Withdraw: one primary button. It opens the request (payouts set up and allowed), or the Wise setup (not set up
 *   yet, setup available), or stays disabled with the server's own reason: nothing available, under the corridor's
 *   minimum (`list_my_payout_corridors`' minimum, never a hard-coded amount), or the eligibility blocker
 *   (`get_my_payout_eligibility`). Earnings and Withdraw never hide behind `creator_earnings` (§9).
 * - A guide's second line: "For sale · $4.99" / "Sales paused" / "Not for sale" (and, while `guide_sales` is off, the
 *   guide's public status instead of a price: nothing is for sale then).
 */

import {formatEarningsMinor, scrubConsumerPayoutCopy} from "@/lib/earnings";
import {fillGuideWords} from "@/lib/app-guides-words";

export type WithdrawSetup = {
    setupComplete?: boolean;
    payoutsEnabled?: boolean;
    canWithdraw?: boolean;
    setupProviderReady?: boolean;
    destinationCountry?: string | null;
    destinationCurrency?: string | null;
    blockerTitle?: string | null;
    corridors?: Array<{id?: string; countryCode: string; currencyCode?: string; enabledForSetup?: boolean; comingSoon?: boolean; minimumPayoutAmountMinor?: number | null}>;
};

export type WithdrawState = {action: "request" | "setup" | null; reason: string | null};

export function withdrawState(input: {
    availableMinor: number;
    currency: string;
    setup: WithdrawSetup | null;
    words: {nothing: string; minimum: string; notYet: string};
    locale?: string;
}): WithdrawState {
    const {availableMinor, currency, setup, words} = input;
    if (availableMinor <= 0) return {action: null, reason: words.nothing};
    if (setup?.setupComplete) {
        const corridor = setup.corridors?.find((c) => c.countryCode === setup.destinationCountry && (c.currencyCode ?? null) === (setup.destinationCurrency ?? null));
        const minimum = corridor?.minimumPayoutAmountMinor;
        const minimumCurrency = setup.destinationCurrency || currency;
        // The minimum is in the payout currency; compared only when it is the balance's own currency.
        if (minimum != null && minimum > 0 && minimumCurrency === currency && availableMinor < minimum) {
            return {action: null, reason: fillGuideWords(words.minimum, {amount: formatEarningsMinor(minimum, minimumCurrency, input.locale)})};
        }
        if (setup.payoutsEnabled && setup.canWithdraw) return {action: "request", reason: null};
        return {action: null, reason: scrubConsumerPayoutCopy(setup.blockerTitle ?? null) || words.notYet};
    }
    const canSetUp = Boolean(setup?.setupProviderReady) && (setup?.corridors ?? []).some((c) => c.id && c.enabledForSetup && !c.comingSoon);
    // Without a method the server's reason is "Add a payout method", which nobody can do here.
    return canSetUp ? {action: "setup", reason: null} : {action: null, reason: words.notYet};
}

/**
 * A guide's second line in "Your shop" (§4): "For sale · $4.99" only while `guide_sales` is on and the guide is public;
 * "Sales paused" after a missed reply; otherwise the guide's own status ("Writing", "Not shared", "Public" ...) or
 * "Not for sale". While `guide_sales` is off nothing is for sale, so a public guide says its status, never a price.
 */
export function guideShopLine(input: {
    statusKey: string;
    statusLabel: string;
    guideSales: boolean;
    amountMinor: number;
    currencyCode: string;
    words: {forSale: string; notForSale: string; salesPaused: string};
    price: (minor: number, currency: string) => string;
}): string {
    if (input.statusKey === "salesPaused") return input.words.salesPaused;
    if (input.statusKey === "public") {
        if (!input.guideSales) return input.statusLabel;
        return input.amountMinor > 0 ? fillGuideWords(input.words.forSale, {price: input.price(input.amountMinor, input.currencyCode)}) : input.words.notForSale;
    }
    return input.statusLabel || input.words.notForSale;
}
