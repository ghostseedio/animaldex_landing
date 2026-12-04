/**
 * Import from Instagram (/app/import/instagram) in the reader's language: its connect screen, its progress and
 * review screens, its sheets and the error lines it shows. English here, the locale's `appImport` over it key by key.
 * `{name}`-style placeholders are filled with `fillImportWords`; plurals are separate `...One` / `...Other` keys.
 *
 * The sentence builders of `lib/instagram-import.ts` (status lines, hints, blockers, cost labels, error lines) are
 * mirrored here as `import…` helpers that take the words, so the page says them in the reader's language while the
 * shared library (marketing pages, tests, the iOS-parity contract) keeps its English. Left in English on purpose:
 * `pricing_explanation` (written by the server with the quote), animal and place names, "Instagram", "App Store"
 * and "Google Play".
 */

import type {
    AnimalDexIndexMatch,
    ExternalImportCandidateRow,
    ExternalImportConnectionRow,
    ImportSettingTag,
    InstagramImportQuote,
    InstagramMaterializationQuote,
    PrimaryReviewAction
} from "@/lib/instagram-import";
import {
    hasConfirmedLocation,
    hasResolvedLocation,
    indexNumber,
    isActiveInstagramConnection,
    isGenuinelyUnknown,
    locationIsUnknown,
    requiresReauthorizationStatus,
    suggestedMatch,
    titleText,
    catalogStateOf
} from "@/lib/instagram-import";

export const APP_IMPORT_WORDS_EN = {
    /** Connect screen and page header. */
    eyebrow: "Connected services",
    title: "Import from Instagram",
    description: "Find animal posts you already photographed and add the ones you choose to your Dex.",
    connectTitle: "Bring your Instagram animals into AnimalDex",
    connectBody: "We will look through your posts for animals and add the ones you choose to your Dex.",
    connectInstagram: "Connect Instagram",
    useDifferentAccount: "Use a different account",
    checkForNewPosts: "Check for new posts",
    signInAgain: "Instagram needs you to sign in again.",
    compatibleNote: "Instagram import needs a compatible Instagram professional account. Personal accounts cannot always connect.",
    checkingInstagram: "Checking Instagram…",
    loadingImport: "Loading Instagram import…",
    connectFailed: "Instagram was not connected. Try again.",
    connectCancelled: "Instagram connect was cancelled.",
    /** The connection line ("Connected as @name") and the settings row. */
    statusChecking: "Checking…",
    statusReauth: "Reauthorization required",
    statusConnectedAs: "Connected as @{name}",
    statusConnected: "Connected",
    statusNotConnected: "Not connected",
    settingsRowNote: "Import wildlife posts from Instagram.",
    /** Checkout notices after a purchase. */
    billingCancelled: "Checkout was cancelled. Your Instagram import is still here. You were not charged.",
    billingPending: "Your payment was received, but your balance is still updating. Refresh the quote, or wait a moment.",
    billingNoPurchase: "Your Instagram import is still here. Refresh the quote if you already paid.",
    billingReceived: "Payment received — updating your AnimalDex…",
    billingProRefreshing: "Pro is active. Instagram Import is included. Refreshing your quote…",
    billingCreditsRefreshing: "Your Credits are updated. Refreshing your quote…",
    billingProDone: "Pro is active. Instagram Import is included.",
    billingCreditsDone: "Your Credits are updated. Continue when you are ready.",
    billingStillUpdating: "Your payment was received, but your balance is still updating. Use Refresh balance.",
    /** Finding posts: the headline, the detail line and the notes. */
    progressInitial: "Looking through your posts…",
    progressSpotting: "Spotting the animals…",
    progressRecheckVideos: "Re-checking your videos…",
    progressCloserVideos: "Taking a closer look at your videos…",
    progressCheckingAgain: "Checking your posts again…",
    progressAnotherLook: "Taking another look…",
    progressLookingNew: "Looking for new posts…",
    detailScreened: "{screened} of {total} checked",
    detailVideosOne: "{count} video checked",
    detailVideosOther: "{count} videos checked",
    detailPosts: "{count} posts checked",
    batchNote: "We'll process your posts in batches. Progress is saved — you can leave and come back anytime.",
    largeArchive: "Processing is taking a little longer because your archive is large.",
    pause: "Pause",
    noticeVideosSkipped: "Some videos could not be checked in this browser. Photos and other posts are still ready to review. You can try those Reels again later, or import them from the iOS app.",
    noticeNoNew: "No new animal posts this time.",
    noticePaused: "Search paused. Open this screen again to continue.",
    /** Nothing to review. */
    emptyNoNewTitle: "No new animal posts",
    emptyNoneTitle: "No animal posts found yet",
    emptyNoNewDetail: "We did not find additional animal posts since the last check.",
    emptySkippedDetail: "Photos may still appear after another check. Videos this browser could not sample were skipped.",
    emptyNoneDetail: "We did not spot any animals we could identify in your recent posts.",
    /** Review grid. */
    checkNow: "Check now",
    videoBadge: "VIDEO",
    unscreenedOne: "1 post still needs checking — tap refresh to identify animals.",
    unscreenedOther: "{count} posts still need checking — tap refresh to identify animals.",
    unknownAnimal: "Unknown animal",
    thisPost: "this post",
    notIndexed: "Not indexed",
    catalogPending: "Preparing AnimalDex entry",
    catalogNeedsReview: "Needs catalog review",
    catalogBroad: "Needs a more specific species",
    severalDifferent: "Different animals in shot",
    severalConfirm: "Several in shot · confirm",
    severalAnimals: "Several animals",
    locationAdded: "Location added",
    locationUnknown: "Location unknown",
    noLocationYet: "No location yet",
    /** The sticky bar under the grid. */
    locationButtonOne: "Location",
    locationButtonOther: "Location for {count}",
    importZero: "Import",
    importCount: "Import {count}",
    confirmSpecies: "Confirm species",
    hintConfirmSpecies: "Location is set. Confirm the species next.",
    hintReady: "Ready to add to your Dex.",
    hintTapPosts: "Tap posts to select them.",
    hintSetLocation: "Set a capture location first.",
    hintNotReady: "These posts aren't ready to import yet.",
    blockPick: "Pick the posts you want to add.",
    blockNeedSpeciesOne: "This post still needs a species before it can be imported.",
    blockNeedSpeciesOther: "{count} selected posts still need a species before they can be imported.",
    locationRequired: "A confirmed capture location is required to import this post.",
    blockLocationUnknownOther: "A confirmed capture location is required — {count} selected posts are marked unknown.",
    blockNoLocationOne: "1 post still needs a capture location.",
    blockNoLocationOther: "{count} posts still need a capture location.",
    blockConfirmOne: "Confirm the species to import this post.",
    blockConfirmOther: "Confirm the species on {count} selected posts.",
    reviewBillingExplainer: "Checking posts may use Credits when you scan or refresh. Adding to your Dex uses Credits when you tap Import. Setting location is free.",
    screeningQuoteExplainer: "This charge is for checking your posts for animals. Importing selected animals is billed separately when you tap Import. Setting location is free.",
    importIncludedPro: "Import included with Pro",
    importWillUse: "Import will use {cost}",
    /** Screening quote sheet and cost labels. */
    quoteTitle: "Ready to check your archive",
    quotePostsFound: "{count} Instagram posts found",
    quoteNeedScreening: "{count} posts need AnimalDex screening",
    quoteMoreLater: "{count} more can be checked in a later batch",
    screeningCost: "Screening cost",
    importCost: "Import cost",
    balanceLine: "Balance: {balance}",
    neededSuffix: "{cost} needed",
    creditsOne: "1 Credit",
    creditsOther: "{count} Credits",
    creditsNote: "AnimalDex Credits are in-app currency and cannot be withdrawn for cash.",
    continueIncluded: "Continue — included with Pro",
    continueFree: "Continue",
    continueFor: "Continue for {cost}",
    cancel: "Cancel",
    close: "Close",
    includedWithPro: "Included with Pro",
    onUs: "On us",
    zeroCredits: "0 Credits",
    nothingNew: "Nothing new",
    noScreeningCredits: "No screening credits used",
    nothingNewNeeded: "Nothing new needed checking.",
    includedPlan: "Included with your Pro plan.",
    freeAllowance: "This check used your free screening allowance.",
    noCreditsCharged: "No credits charged for this check.",
    postsCheckedOne: "1 post checked.",
    postsCheckedOther: "{count} posts checked.",
    screeningFor: "Screening for this check: {cost}",
    /** Location sheet. */
    locTitleOne: "Where was this?",
    locTitleOther: "Where were these?",
    locNoteOne: "This location will be saved to 1 post.",
    locNoteOther: "This location will be saved to all {count} selected posts.",
    searchPlace: "Search for a place",
    searching: "Searching…",
    confirmLocationOne: "Confirm location",
    confirmLocationOther: "Confirm for {count} posts",
    dontKnowOne: "I don't know",
    dontKnowOther: "I don't know for these {count}",
    locRequiredNote: "A confirmed capture location is required to import this post. Marking it unknown keeps it out of your review queue.",
    /** Species sheet. */
    speciesTitle: "What animal is this?",
    speciesPendingDetail: "An AnimalDex entry is being prepared for this animal. Check back once it's ready.",
    speciesBroadDetail: "The identification is too broad to import yet.",
    speciesNeedsReviewDetail: "This identification still needs catalog review.",
    speciesNoneDetail: "There is no species to confirm for this post.",
    speciesTap: "Tap the animal this post shows, then confirm.",
    bestMatch: "Best match",
    groupBadge: "Group",
    /** Details sheet. */
    accTitle: "Confirm details",
    accNote: "Confirm these details are accurate. Imported posts are published to Discover.",
    notEnoughCredits: "You do not have enough Credits to import these animals.",
    settingLabel: "Setting",
    settingWild: "Wild",
    settingFarm: "Farm",
    settingDomestic: "Domestic",
    settingZoo: "Zoo",
    attest: "I confirm these details are accurate",
    strikeWarning: "False or misleading details can result in an account strike. Three strikes suspend the account.",
    confirmAndImport: "Confirm and import",
    /** Importing and the result. */
    importingNote: "Downloading originals one at a time. Already added captures stay in your Dex if you leave.",
    addingOne: "Adding {name}…",
    addingMany: "Adding {name} — {index} of {total}",
    summaryOne: "1 animal added to your Dex",
    summaryOther: "{count} animals added to your Dex",
    summaryNone: "Nothing could be imported",
    summaryPartial: "{imported} added · {failed} couldn't be imported",
    addedNoteOne: "1 animal added to your AnimalDex. Totals are unique AnimalDex entries — some may be group-level identities, not species names.",
    addedNoteOther: "{count} animals added to your AnimalDex. Totals are unique AnimalDex entries — some may be group-level identities, not species names.",
    viewMyAnimalDex: "View my AnimalDex",
    importMore: "Import more",
    backToPosts: "Back to posts",
    getTheApp: "Get the app to capture new animals in the field.",
    /** Error lines (the server's codes, said plainly). */
    errStart: "We couldn't start this Instagram check. Try again.",
    errFrame: "We couldn't finish checking one video. Your progress was saved; try again to resume.",
    errSuspended: "This account is suspended.",
    errAttestation: "Confirm these details are accurate before importing.",
    errMediaGone: "The original post is no longer available on Instagram.",
    errPoster: "We couldn't get a cover image for this video.",
    errTooLarge: "This video is too large to import right now.",
    errTruncated: "The download from Instagram was incomplete. Try again.",
    errInProgress: "This post is already being imported.",
    errNeedsSpecies: "This post still needs a species.",
    errSignIn: "Please sign in again.",
    errPreparedPath: "We couldn't store this post's video in the right place. Reported for investigation.",
    errPosterRequired: "This video has no usable cover image yet.",
    errPrimary: "This post's media couldn't be ordered correctly.",
    errIdentity: "This species isn't ready in the AnimalDex index yet.",
    errNotConnected: "Connect Instagram to continue.",
    errCancelled: "This Instagram check was stopped. Already imported captures are still in your Dex.",
    errBusy: "Checking your wildlife posts is taking a little longer because your archive is large.",
    errCredits: "You do not have enough Credits. Your selected posts are still here — buy Credits or Go Pro, then continue.",
    errEntitlement: "Your Pro status changed. Refresh this import and try again.",
    errPriceChanged: "The import cost changed. Your posts are still here. Refresh the quote before continuing.",
    errAlreadyPro: "This account already has AnimalDex Pro. Refresh the quote — Instagram Import should now be included.",
    errCheckoutOff: "Web checkout is not available yet. Your Instagram import is still here.",
    errConfirmImportCost: "Confirm the import cost before AnimalDex adds these animals.",
    errConfirmCheck: "Confirm this check before AnimalDex continues.",
    errScope: "This Instagram check could not continue from where it stopped. Tap Check for new posts to resume — your reviewed posts are still here.",
    errSession: "Your session expired. Sign in again — your Instagram import progress is saved on this account.",
    errLoadPosts: "We couldn't load your Instagram posts. Refresh and try again.",
    errGeneric: "Something went wrong checking your posts. Your reviewed posts are still here — try again to resume."
};

export type AppImportWords = typeof APP_IMPORT_WORDS_EN;

/** The locale's `appImport` over the English, key by key (a missing or blank key falls back to English). */
export function appImportWords(raw: unknown): AppImportWords {
    const given = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    return Object.fromEntries(Object.entries(APP_IMPORT_WORDS_EN).map(([key, value]) => {
        const candidate = given[key];
        return [key, typeof candidate === "string" && candidate.trim() ? candidate : value];
    })) as AppImportWords;
}

/** "{name}" and the like filled with the values given. */
export function fillImportWords(text: string, values: Record<string, string | number>) {
    return text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));
}

/** "1 Credit" / "{count} Credits". */
export function importCreditsLabel(count: number, words: AppImportWords) {
    return count === 1 ? words.creditsOne : fillImportWords(words.creditsOther, {count});
}

/** `connectQueryMessage` in the reader's words. */
export function importConnectMessage(status: "ok" | "failed" | "cancelled" | null, words: AppImportWords) {
    if (status === "failed") return words.connectFailed;
    if (status === "cancelled") return words.connectCancelled;
    return null;
}

/** `connectionStatusLabel` in the reader's words. */
export function importConnectionStatus(row: ExternalImportConnectionRow | null | undefined, words: AppImportWords, connecting = false) {
    if (connecting) return words.statusChecking;
    if (requiresReauthorizationStatus(row)) return words.statusReauth;
    if (isActiveInstagramConnection(row)) {
        const name = row?.provider_username?.trim();
        return name ? fillImportWords(words.statusConnectedAs, {name: name.replace(/^@/, "")}) : words.statusConnected;
    }
    return words.statusNotConnected;
}

/** `titleText` with the reader's "Unknown animal" when nothing names the post. */
export function importTitleText(candidate: ExternalImportCandidateRow, words: AppImportWords) {
    const title = titleText(candidate);
    return title === "Unknown animal" ? words.unknownAnimal : title;
}

/** `displayName`: the animal, or "this post" when there is none. */
export function importDisplayName(candidate: ExternalImportCandidateRow, words: AppImportWords) {
    return titleText(candidate) === "Unknown animal" ? words.thisPost : titleText(candidate);
}

/** `indexedTitle`: "#12 Red Fox". */
export function importIndexedTitle(match: AnimalDexIndexMatch, words: AppImportWords) {
    const name = match.display_name?.trim() || words.unknownAnimal;
    return match.animaldex_number != null ? `#${match.animaldex_number} ${name}` : name;
}

/** `indexStatusLine`. */
export function importIndexStatusLine(candidate: ExternalImportCandidateRow, words: AppImportWords) {
    if (isGenuinelyUnknown(candidate)) return words.unknownAnimal;
    const number = indexNumber(candidate);
    if (number != null) return `#${String(number).padStart(3, "0")}`;
    return words.notIndexed;
}

/** `catalogStatusLine`. */
export function importCatalogStatusLine(candidate: ExternalImportCandidateRow, words: AppImportWords) {
    if (isGenuinelyUnknown(candidate)) return null;
    switch (catalogStateOf(candidate)) {
        case "pending":
            return words.catalogPending;
        case "needs_review":
            return words.catalogNeedsReview;
        case "broad":
            return words.catalogBroad;
        default:
            return null;
    }
}

/** `severalIndividualsNote`. */
export function importSeveralNote(candidate: ExternalImportCandidateRow, words: AppImportWords) {
    if (candidate.species_profile_id) return null;
    const evidence = candidate.identity_evidence;
    if (evidence?.contradictory_animal_signals) return words.severalDifferent;
    if (evidence?.several_individuals || evidence?.multi_animal_detected) {
        return suggestedMatch(candidate) ? words.severalConfirm : words.severalAnimals;
    }
    return null;
}

/** `locationSummary`: the place's label (the user's own words), or what is missing. */
export function importLocationSummary(candidate: ExternalImportCandidateRow, words: AppImportWords) {
    const label = candidate.location_display_label?.trim();
    if (label) return label;
    if (hasConfirmedLocation(candidate)) return words.locationAdded;
    if (candidate.location_state === "unknown") return words.locationUnknown;
    return words.noLocationYet;
}

/** `locationButtonTitle`. */
export function importLocationButtonTitle(count: number, words: AppImportWords) {
    return count <= 1 ? words.locationButtonOne : fillImportWords(words.locationButtonOther, {count});
}

/** `primaryButtonTitle`. */
export function importPrimaryButtonTitle(action: PrimaryReviewAction, count: number, words: AppImportWords) {
    if (action === "confirmSpecies") return words.confirmSpecies;
    return count === 0 ? words.importZero : fillImportWords(words.importCount, {count});
}

/** `reviewHint`. */
export function importReviewHint(action: PrimaryReviewAction, rows: ExternalImportCandidateRow[], words: AppImportWords) {
    switch (action) {
        case "confirmSpecies":
            return words.hintConfirmSpecies;
        case "importPosts":
            return words.hintReady;
        case "disabled":
            if (rows.length === 0) return words.hintTapPosts;
            if (rows.some((row) => locationIsUnknown(row) || !hasResolvedLocation(row))) return words.hintSetLocation;
            return words.hintNotReady;
    }
}

/** `selectionBlocker`. */
export function importSelectionBlocker(rows: ExternalImportCandidateRow[], words: AppImportWords): {message: string; tone: "warn" | "info"} | null {
    if (rows.length === 0) return {message: words.blockPick, tone: "info"};
    const unidentified = rows.filter(isGenuinelyUnknown).length;
    if (unidentified > 0) {
        return {
            message: unidentified === 1
                ? words.blockNeedSpeciesOne
                : fillImportWords(words.blockNeedSpeciesOther, {count: unidentified}),
            tone: "warn"
        };
    }
    const unknown = rows.filter(locationIsUnknown).length;
    if (unknown > 0) {
        return {
            message: unknown === 1
                ? words.locationRequired
                : fillImportWords(words.blockLocationUnknownOther, {count: unknown}),
            tone: "warn"
        };
    }
    const noLocation = rows.filter((row) => !hasResolvedLocation(row)).length;
    if (noLocation > 0) {
        return {
            message: noLocation === 1
                ? words.blockNoLocationOne
                : fillImportWords(words.blockNoLocationOther, {count: noLocation}),
            tone: "warn"
        };
    }
    const noSpecies = rows.filter((row) => !row.species_profile_id).length;
    if (noSpecies > 0) {
        return {
            message: noSpecies === 1
                ? words.blockConfirmOne
                : fillImportWords(words.blockConfirmOther, {count: noSpecies}),
            tone: "info"
        };
    }
    return null;
}

/** `summaryHeadline`. */
export function importSummaryHeadline(imported: number, failed: number, words: AppImportWords) {
    if (failed === 0) {
        return imported === 1 ? words.summaryOne : fillImportWords(words.summaryOther, {count: imported});
    }
    if (imported === 0) return words.summaryNone;
    return fillImportWords(words.summaryPartial, {imported, failed});
}

/** `screeningCostLabel`. */
export function importScreeningCostLabel(quote: InstagramImportQuote, words: AppImportWords) {
    if (quote.pro_included) return words.includedWithPro;
    if (quote.zero_cost_reason === "lifetime_free") return words.onUs;
    if (quote.zero_cost_reason === "meter_carry") return words.zeroCredits;
    if (quote.zero_cost_reason === "empty") return words.nothingNew;
    return importCreditsLabel(quote.credit_cost, words);
}

/** `materializationCostLabel`. */
export function importMaterializationCostLabel(quote: InstagramMaterializationQuote, words: AppImportWords) {
    if (quote.pro_included) return words.includedWithPro;
    return importCreditsLabel(quote.credit_cost, words);
}

/** `screeningBillingSummaryFromQuote`. */
export function importScreeningSummary(quote: InstagramImportQuote, words: AppImportWords): {headline: string; detail: string | null} {
    if (quote.posts_requiring_processing === 0) {
        return {
            headline: words.noScreeningCredits,
            detail: quote.zero_cost_reason === "empty" ? words.nothingNewNeeded : null
        };
    }
    const cost = importScreeningCostLabel(quote, words);
    let detail: string | null;
    if (quote.pro_included) {
        detail = words.includedPlan;
    } else if (quote.credit_cost === 0) {
        detail = quote.zero_cost_reason === "lifetime_free" ? words.freeAllowance : words.noCreditsCharged;
    } else {
        detail = quote.posts_requiring_processing === 1
            ? words.postsCheckedOne
            : fillImportWords(words.postsCheckedOther, {count: quote.posts_requiring_processing});
    }
    return {headline: fillImportWords(words.screeningFor, {cost}), detail};
}

/** `importButtonChargeHint`. */
export function importChargeHintText(action: PrimaryReviewAction, quote: InstagramMaterializationQuote | null, words: AppImportWords) {
    if (action !== "importPosts" || !quote) return null;
    if (quote.pro_included) return words.importIncludedPro;
    if (quote.credit_cost === 0) return null;
    return fillImportWords(words.importWillUse, {cost: importMaterializationCostLabel(quote, words)});
}

/** `unscreenedPostsBanner`. */
export function importUnscreenedBanner(count: number, words: AppImportWords) {
    if (count <= 0) return null;
    return count === 1 ? words.unscreenedOne : fillImportWords(words.unscreenedOther, {count});
}

/** The label a Setting tag shows (the tag itself is what the server is sent). */
export function importSettingLabel(tag: ImportSettingTag, words: AppImportWords) {
    switch (tag) {
        case "Wild":
            return words.settingWild;
        case "Farm":
            return words.settingFarm;
        case "Domestic":
            return words.settingDomestic;
        case "Zoo":
            return words.settingZoo;
    }
}

/** `humanizeImportError`: the same checks in the same order, the line in the reader's words. */
export function importErrorText(error: unknown, words: AppImportWords) {
    const raw = (error instanceof Error ? error.message : String(error)).toLowerCase();
    if (raw.includes("missingoperation") || raw.includes("missing_operation")) return words.errStart;
    if (raw.includes("frameextractioninterrupted") || raw.includes("frame_extraction")) return words.errFrame;
    if (raw.includes("account_suspended")) return words.errSuspended;
    if (raw.includes("candidate_accuracy_attestation_required")) return words.errAttestation;
    if (raw.includes("candidate_location_required")) return words.locationRequired;
    if (raw.includes("source_media_missing") || raw.includes("source_media_deleted")) return words.errMediaGone;
    if (raw.includes("poster_unavailable") || raw.includes("poster_invalid")) return words.errPoster;
    if (raw.includes("source_too_large")) return words.errTooLarge;
    if (raw.includes("source_truncated") || raw.includes("mp4_") || raw.includes("jpeg_")) return words.errTruncated;
    if (raw.includes("materialization_in_progress")) return words.errInProgress;
    if (raw.includes("instagram_reauthorization_required") || raw.includes("reauthorization")) return words.signInAgain;
    if (raw.includes("candidate_not_approvable") || raw.includes("candidate_identity_required")) return words.errNeedsSpecies;
    if (raw.includes("unauthenticated")) return words.errSignIn;
    if (raw.includes("invalid_prepared_media_path")) return words.errPreparedPath;
    if (raw.includes("video_poster_required")) return words.errPosterRequired;
    if (raw.includes("exactly_one_primary")) return words.errPrimary;
    if (raw.includes("invalid_canonical_identity")) return words.errIdentity;
    if (raw.includes("instagram_not_connected")) return words.errNotConnected;
    if (raw.includes("import_stage_busy") || raw.includes("import_cancelled")) {
        return raw.includes("import_cancelled") ? words.errCancelled : words.errBusy;
    }
    if (raw.includes("insufficient_credits")) return words.errCredits;
    if (raw.includes("entitlement_changed")) return words.errEntitlement;
    if (raw.includes("import_quote_price_changed") || raw.includes("quote_expired") || raw.includes("quote expired")) return words.errPriceChanged;
    if (raw.includes("already_pro")) return words.errAlreadyPro;
    if (raw.includes("paddle_sandbox_not_configured") || raw.includes("checkout could not start")) return words.errCheckoutOff;
    if (raw.includes("import_materialization_quote_required") || raw.includes("import_materialization_in_progress")) return words.errConfirmImportCost;
    if (raw.includes("import_quote_required") || raw.includes("import_quote_exhausted")) return words.errConfirmCheck;
    if (
        raw.includes("invalid_thumbnail_screen_scope")
        || raw.includes("invalid_frame_target_scope")
        || raw.includes("invalid_frame_screen_scope")
        || raw.includes("candidate_outside_operation_scope")
    ) {
        return words.errScope;
    }
    if (raw.includes("session") && raw.includes("expir")) return words.errSession;
    if (raw.includes("decoding") || raw.includes("couldn't be read") || raw.includes("json")) return words.errLoadPosts;
    return words.errGeneric;
}
