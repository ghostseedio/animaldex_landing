/**
 * The companion loop with the owner (AnimalDex 20261028120000; owner,
 * 2026-10-28: "capture animal - talk to it - work through personal problems
 * together"): what the animal is helping them with in their life (its focus),
 * the step it set on it, and what it did in one reply — a step of theirs it
 * saw them complete, or another of their animals it sent them to.
 *
 * The animal picks all of it in conversation; the site only shows it. Port of
 * iOS `AnimalCompanionLoop`, `AnimalCompanionEvent` and
 * `AnimalChatCompanionUpdate`. Pure, so the drawer, the thread store and the
 * tests share one decoder; a malformed field is dropped, never the answer.
 *
 * 3.2 (docs/your-step/SPEC.md, section 4): the loop carries the open step as
 * the server holds it (`companion.open_step`), so the chat's step card is
 * keyed off server state, never off reply text; `trial_set` carries the new
 * step's id and `trial_done` the XP it paid.
 *
 * 3.2 Debates (SPEC section 6): when the animal offered a debate in its own
 * words and the offer was allowed, `debate_offer` carries the problem it heard
 * and the owner's animals it named; the chat's quick replies and setup band
 * come from it, never from the hidden marker in the reply.
 */

import {decodeAnimalStep, stepFrequency, stepUuid, type AnimalStep, type StepFrequency} from "@/lib/your-step";
import {decodeDebateOffer, type DebateOffer} from "@/lib/debates";
import {talkChatPath} from "@/lib/ask-animaldex/talk";

export type AskCompanionLoop = {
    focus: string | null;
    /** The open step's words, for the places that only show it. */
    openTrial: string | null;
    /** The open step itself: its id, whether it is accepted, the Trial it came from. Null without an id. */
    openStep: AnimalStep | null;
    yourTrialsDone: number;
};

export type AskCompanionStepDone = {
    /** The step's id (`trial_done.id`), when the server sent it: its card in the thread then says it is done. */
    id?: string;
    step: string;
    powerEarned: boolean;
    /** The progression XP the step paid (`your_step:<id>`, +5, at most one a day per animal), the proof bonus included; 0 when none. */
    xp: number;
    /** Of `xp`, the proof bonus (`trial_done.proof_bonus`, 5): the photo or video showed the step. Absent when none. */
    proofBonus?: number;
    /** How it went (`trial_done.outcome`, 2026-11-03); absent when the animal did not say. */
    outcome?: StepOutcome;
    /** A debate's way that did not work: that debate is open again (`trial_done.debate_reopened`). */
    reopenedDebateId?: string;
};

/** How a step went: an honest attempt counts whichever it is; only "worked" settles the problem. */
export type StepOutcome = "worked" | "partly" | "didnt_work";

/** The step the animal set in this reply: the card goes under it. */
export type AskCompanionStepSet = {
    id: string | null;
    step: string;
    /** A Trial picked from this reply's Trials (its loop shows with the step); absent for a step the animal set. */
    trialFrequency?: StepFrequency;
};

export type AskCompanionReferral = {
    id: string | null;
    speciesProfileId: string;
    captureId: string | null;
    animal: string;
    nickname: string | null;
    /** The new Talk's (`done.companion.referrals`): why this one, a wild kind and not one of theirs, its icon art's slug and its chat's. */
    reason?: string;
    wild?: true;
    slug?: string;
    talkSlug?: string;
};

/** What the animal did in one reply, kept with that reply. */
export type AskCompanionEvent = {
    stepDone?: AskCompanionStepDone;
    stepSet?: AskCompanionStepSet;
    referral?: AskCompanionReferral;
    /** The new Talk: up to two animals to go to, each with its reason; drawn instead of `referral`. */
    referrals?: AskCompanionReferral[];
    /** The new Talk: this reply told its story to the end, and that part of its lesson counted (`done.lesson_done`). */
    lessonTold?: true;
    /** The animal offered a debate in this reply, and it was allowed: [Yes, start a debate] [Not now] under it. */
    debateOffer?: DebateOffer;
    /**
     * A public chat's step (web only, 2026-11-01): set in this reply, saved
     * nowhere; the chat shows it with the app as the way to take it on.
     */
    stepPreview?: {step: string};
};

/** `done.companion`: the loop now, and what changed in this reply. */
export type AskCompanionUpdate = {
    loop: AskCompanionLoop;
    event: AskCompanionEvent;
};

export const EMPTY_COMPANION_LOOP: AskCompanionLoop = {focus: null, openTrial: null, openStep: null, yourTrialsDone: 0};

/** Word for word with iOS. The step's own words are the companion words' `journey`. */
export const COMPANION_COPY = {
    workingOn: "Working on: {focus}",
    notThisAnyMore: "Not this any more",
    talkTo: "Talk to {name}",
    talkToHint: "It already knows what you talked about."
} as const;

function object(value: unknown): Record<string, unknown> | null {
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function text(value: unknown): string | null {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
}

const uuid = stepUuid;

function count(value: unknown): number {
    const parsed = typeof value === "number" ? value : Number.NaN;
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

function stepDoneFrom(raw: unknown): AskCompanionStepDone | null {
    const row = object(raw);
    const step = text(row?.step);
    if (!row || !step) return null;
    // `power_waits_for_training` is always false since 3.2 (kept for old apps).
    const id = uuid(row.id);
    const xp = count(row.xp ?? row.xp_awarded);
    // Never more than the step paid: an old server sends none, so 0.
    const proofBonus = Math.min(xp, count(row.proof_bonus ?? row.proof_bonus_xp));
    const outcome = row.outcome === "worked" || row.outcome === "partly" || row.outcome === "didnt_work" ? row.outcome : null;
    const reopenedDebateId = uuid(row.debate_reopened);
    return {
        ...(id ? {id} : {}),
        step,
        powerEarned: row.power_earned === true,
        xp,
        ...(proofBonus > 0 ? {proofBonus} : {}),
        ...(outcome ? {outcome} : {}),
        ...(reopenedDebateId ? {reopenedDebateId} : {})
    };
}

function stepSetFrom(raw: unknown): AskCompanionStepSet | null {
    const row = object(raw);
    const step = text(row?.step);
    return row && step ? {id: uuid(row.id), step} : null;
}

function referralFrom(raw: unknown): AskCompanionReferral | null {
    const row = object(raw);
    const speciesProfileId = uuid(row?.species_profile_id);
    const animal = text(row?.animal);
    if (!row || !speciesProfileId || !animal) return null;
    return {
        id: uuid(row.id),
        speciesProfileId,
        captureId: uuid(row.capture_id),
        animal,
        nickname: text(row.nickname)
    };
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const REFERRALS_MOST = 2;

function slugOf(value: unknown): string | null {
    const slug = text(value);
    return slug && SLUG.test(slug) ? slug : null;
}

/** The new Talk's referrals, as the server sends them (`read` takes one's own fields, whichever way they are written). */
function referralsFrom(raw: unknown, read: (entry: unknown) => AskCompanionReferral | null): AskCompanionReferral[] {
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((entry) => {
        const referral = read(entry);
        const row = object(entry);
        if (!referral || !row) return [];
        const reason = text(row.reason);
        const slug = slugOf(row.slug);
        const talkSlug = slugOf(row.talk_slug ?? row.talkSlug);
        return [{
            ...referral,
            ...(reason ? {reason} : {}),
            ...(row.wild === true ? {wild: true as const} : {}),
            ...(slug ? {slug} : {}),
            ...(talkSlug ? {talkSlug} : {})
        }];
    }).slice(0, REFERRALS_MOST);
}

/** Decodes `done.companion`. Null when it is absent or not an object. */
export function parseCompanionUpdate(raw: unknown): AskCompanionUpdate | null {
    const row = object(raw);
    if (!row) return null;
    const stepDone = stepDoneFrom(row.trial_done);
    const stepSet = stepSetFrom(row.trial_set);
    const referral = referralFrom(row.referral);
    const referrals = referralsFrom(row.referrals, referralFrom);
    const debateOffer = decodeDebateOffer(row.debate_offer);
    const openStep = decodeAnimalStep(row.open_step);
    const previewStep = text(object(row.trial_preview)?.step);
    return {
        loop: {
            focus: text(row.focus),
            openTrial: openStep?.step ?? text(row.open_trial),
            openStep,
            yourTrialsDone: count(row.your_trials_done)
        },
        event: {
            ...(stepDone ? {stepDone} : {}),
            ...(stepSet ? {stepSet} : {}),
            ...(referral ? {referral} : {}),
            ...(referrals.length > 0 ? {referrals} : {}),
            ...(debateOffer ? {debateOffer} : {}),
            ...(previewStep ? {stepPreview: {step: previewStep}} : {})
        }
    };
}

/**
 * `animal_companion_focus_v1`: the loop as it stands, before any turn. Its
 * focus and step are objects there (`{id, focus, since}`, and the step
 * object `{id, step, set_at, accepted_at, trial_frequency, has_report}`).
 */
export function parseCompanionFocus(raw: unknown): AskCompanionLoop | null {
    const row = object(raw);
    if (!row) return null;
    const openStep = decodeAnimalStep(row.open_trial);
    return {
        focus: text(object(row.focus)?.focus),
        openTrial: openStep?.step ?? text(object(row.open_trial)?.step),
        openStep,
        yourTrialsDone: count(row.your_trials_done)
    };
}

/** The loop as the companion route answered it (already decoded once), read back tolerantly. */
export function normalizeCompanionLoop(raw: unknown): AskCompanionLoop | null {
    const row = object(raw);
    if (!row) return null;
    const step = object(row.openStep);
    const openStep = step
        ? decodeAnimalStep({
            id: step.id,
            step: step.step,
            set_at: step.setAt,
            accepted_at: step.acceptedAt,
            trial_frequency: step.trialFrequency,
            has_report: step.hasReport
        })
        : null;
    return {
        focus: text(row.focus),
        openTrial: openStep?.step ?? text(row.openTrial),
        openStep,
        yourTrialsDone: count(row.yourTrialsDone)
    };
}

export function isEmptyCompanionEvent(event: AskCompanionEvent | null | undefined): boolean {
    return !event || (!event.stepDone && !event.stepSet && !event.referral && !event.referrals?.length && !event.lessonTold && !event.debateOffer && !event.stepPreview);
}

function storedReferral(raw: unknown): AskCompanionReferral | null {
    const row = object(raw);
    return row ? referralFrom({id: row.id, species_profile_id: row.speciesProfileId, capture_id: row.captureId, animal: row.animal, nickname: row.nickname}) : null;
}

/** The stored form, read back tolerantly: a thread saved by an older build has none. */
export function normalizeCompanionEvent(raw: unknown): AskCompanionEvent | null {
    const row = object(raw);
    if (!row) return null;
    const stepDoneRow = object(row.stepDone);
    const stepDoneId = uuid(stepDoneRow?.id);
    const stepDone = stepDoneRow && text(stepDoneRow.step)
        ? (() => {
            const xp = count(stepDoneRow.xp);
            const proofBonus = Math.min(xp, count(stepDoneRow.proofBonus));
            return {
                ...(stepDoneId ? {id: stepDoneId} : {}),
                step: text(stepDoneRow.step) as string,
                powerEarned: stepDoneRow.powerEarned === true,
                xp,
                ...(proofBonus > 0 ? {proofBonus} : {})
            };
        })()
        : null;
    const stepSetRow = object(row.stepSet);
    const stepSetFrequency = stepFrequency(stepSetRow?.trialFrequency);
    const stepSet = stepSetRow && text(stepSetRow.step)
        ? {id: uuid(stepSetRow.id), step: text(stepSetRow.step) as string, ...(stepSetFrequency ? {trialFrequency: stepSetFrequency} : {})}
        : null;
    const referral = storedReferral(row.referral);
    const referrals = referralsFrom(row.referrals, storedReferral);
    const debateOffer = decodeDebateOffer(row.debateOffer);
    const previewStep = text(object(row.stepPreview)?.step);
    const event: AskCompanionEvent = {
        ...(stepDone ? {stepDone} : {}),
        ...(stepSet ? {stepSet} : {}),
        ...(referral ? {referral} : {}),
        ...(referrals.length > 0 ? {referrals} : {}),
        ...(row.lessonTold === true ? {lessonTold: true as const} : {}),
        ...(debateOffer ? {debateOffer} : {}),
        ...(previewStep ? {stepPreview: {step: previewStep}} : {})
    };
    return isEmptyCompanionEvent(event) ? null : event;
}

/**
 * "Leo the African Lion", or the animal alone when it has no name of its own
 * (iOS `AnimalCompanionNaming`). `template` is that in the reader's language
 * ("{nickname} sang {animal}").
 */
export function companionDisplayName(
    nickname: string | null | undefined,
    animal: string,
    template = "{nickname} the {animal}"
): string {
    const trimmed = nickname?.trim() ?? "";
    if (!trimmed || trimmed.toLowerCase() === animal.trim().toLowerCase()) return animal;
    return template.replace("{nickname}", trimmed).replace("{animal}", animal);
}

/** Where "Talk to …" goes: that capture's card, which opens its chat on the referral. */
export function referralCapturePath(referral: AskCompanionReferral): string | null {
    if (!referral.captureId) return null;
    const query = referral.id ? `?referral=${encodeURIComponent(referral.id)}` : "";
    return `/app/capture/${referral.captureId}${query}`;
}

/**
 * Where a suggested animal opens (the new Talk): its own chat, by the chat's slug. An icon's shorter name ("cat" for "domestic-cat") would
 * be forwarded there, and a forward drops `?card=`: the public chat would open instead of their own animal's. So without the chat's slug an
 * animal of theirs opens from its card, as a referral always did. A wild kind has no card: its public chat, by either name.
 */
export function talkReferralHref(referral: AskCompanionReferral): string | null {
    if (referral.wild) {
        const slug = referral.talkSlug ?? referral.slug;
        return slug ? talkChatPath({slug, captureId: null}) : null;
    }
    if (!referral.captureId || !referral.talkSlug) return referralCapturePath(referral);
    const path = talkChatPath({slug: referral.talkSlug, captureId: referral.captureId});
    return referral.id ? `${path}&referral=${encodeURIComponent(referral.id)}` : path;
}

/** A `?referral=` value worth sending: a uuid, or nothing. */
export function resolveReferralId(raw: unknown): string | null {
    return uuid(raw);
}
