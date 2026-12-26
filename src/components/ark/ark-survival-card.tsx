"use client";

/**
 * SURVIVAL-ODDS on the web (owner 2026-12-19, his Great Egret: "it needs to be clearer that completing Trials improves its chance of survival
 * ... show its current rate of surviving another Ark day, then how much doing a Trial would increase its chances ... it's the main thing we
 * want the users to do"; iOS `ArkSurvival.swift`): the person's own animal's chance of surviving the next Ark day and what a Trial today
 * adds, with one button, "Do a Trial". Every word is the server's (`ark-around-me`'s `survival.text`, in the person's language, numbers in);
 * nothing is worded here. The read is the Ark's one shared around-me read (`use-ark-around.ts`), so the card, the radar and the danger list
 * say the same thing, and nothing is drawn while the server sends no `survival` (an older server, someone else's animal, perils off).
 *
 * IOS-PANEL (owner 2026-12-20: "99.5% to 99.6% ... doesn't encourage the user to do anything"; iOS `ArkSurvival.swift`): the headline is the chance of
 * reaching old age, from the Ark's own record of animals taken by hunters (the server's `survival.old_age`, numbers only; the words are the apps' own,
 * `oldAge*` match words): "Chance of reaching old age: around 35%", what keeping up Trials would make of it (a habit, never a one-tap gain), who
 * can reach it right now with the risk as "1 in X", and the Trial button.
 *
 * SURVIVAL-ALL (owner 2026-12-21: a wild Long-spined Sea Urchin, not his, said "Chance of surviving the next Ark day: About 99.9%"): every animal aboard
 * has the old-age line, in one of three states (`survival.old_age`): the chance, "Living on borrowed time" (past its kind's longest age) or "Lifespan not
 * on record yet". Someone else's animal gets numbers only: no Trial button, no habit, no risk (their practice is theirs). The next Ark day's lines are gone:
 * with no `old_age` (the Ark's record could not be read) its owner's card is only the Trial button, someone else's animal has no card.
 *
 *   ArkSurvivalCard      the card: small title, a heart and the chance, the chance with a Trial in the accent, who can reach it (warm
 *                        while a hunter can), how a Trial helps, the button, how it is worked out in small print. Tinted green from 95%,
 *                        amber from 80%, else red.
 *   ArkSurvivalSection   the card for one of the person's own cards (the focus panel's first section, the drawer's Right now): the button
 *                        hands the server's "Let's do a Trial together..." to the animal's chat, which sends it as the person's own message
 *                        (`lib/ark-focus.ts`'s `send`). The button is drawn only while that chat is listening: nothing that cannot work.
 *   ArkSurvivalNote      the one line on the Ark animal card ("Chance of surviving the next Ark day  About 99.9%") with the same button;
 *                        with no chat listening the button opens its chat, then sends.
 */

import TalkSign from "@/components/ask-animaldex/talk-sign";
import {useSyncExternalStore} from "react";
import {useMatchWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import ArkChanceLoading from "@/components/ark/ark-chance-loading";
import {FOCUS_HEADING, FOCUS_NEON} from "@/components/ark/ark-focus-parts";
import {arkAroundAnimal, arkAroundCard, useArkAround} from "@/components/ark/use-ark-around";
import {type ArkOldAge, type ArkSurvival} from "@/lib/ark-around-me";
import {arkChatRequestsAccepted, emitArkChatRequest, watchArkChatRequests} from "@/lib/ark-focus";
import {ARK_OLD_AGE_TINT, arkOldAgeHabit, arkOldAgeRightNow, arkOldAgeShowsHabit, arkOldAgeStateHeadline, arkOldAgeStateTone} from "@/lib/ark-panel-lines";
import {MATCH_WORDS_EN, type MatchWords} from "@/lib/match-words";
import {trackEvent} from "@/lib/analytics";

type Tone = "good" | "caution" | "bad" | "quiet";
const TINT: Record<Tone, string> = ARK_OLD_AGE_TINT;
const WARM = "#FFB454";

/** True while a chat is listening for requests (a button that needs it is drawn only then). */
function useChatListening(): boolean {
    return useSyncExternalStore(watchArkChatRequests, arkChatRequestsAccepted, () => false);
}

function Icon({d, className = "h-4 w-4", fill = false}: {d: string; className?: string; fill?: boolean}) {
    return (
        <svg viewBox="0 0 24 24" className={className} fill={fill ? "currentColor" : "none"} stroke={fill ? "none" : "currentColor"} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d={d} />
        </svg>
    );
}

const HEART = "M12 21s-8-5.2-8-11.2A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8 2.8C20 15.8 12 21 12 21z";
const UP_RIGHT = "M7 17L17 7M9 7h8v8";
const PAW = "M8 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM16 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM4.5 15a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6zM19.5 15a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6zM12 12.5c-3 0-5.5 2.6-5.5 5 0 1.6 1.4 2.2 2.8 1.8.9-.3 1.8-.5 2.7-.5s1.8.2 2.7.5c1.4.4 2.8-.2 2.8-1.8 0-2.4-2.5-5-5.5-5z";
const SHIELD = "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5L16 9.5";

function track(survival: ArkSurvival, where: string) {
    trackEvent("ark_survival_trial", {counts: survival.trialCounts ? "true" : "false", where});
}

/** "Do a Trial · 29% safer": the primary pill. */
function TrialButton({label, onClick}: {label: string; onClick: () => void}) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-primary-400 px-4 text-center text-[14px] font-extrabold leading-[18px] text-canvas-950 transition-colors hover:bg-primary-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300 motion-reduce:transition-none"
            data-testid="ark-survival-trial"
        >
            <TalkSign kind="lesson" filled />
            <span>{label}</span>
        </button>
    );
}

/** IOS-PANEL: the chance of reaching old age, what keeping up Trials makes of it, and who can reach it right now. */
function OldAgeLines({old, words, locale, tint}: {old: ArkOldAge; words: MatchWords; locale: string; tint: string}) {
    const reaching = old.reachNames.length > 0;
    return (
        <>
            <h3 className={FOCUS_HEADING}>{words.oldAgeTitle}</h3>
            <p className="flex items-baseline gap-2.5">
                <span className="grid h-[22px] w-[22px] shrink-0 translate-y-1 place-items-center" style={{color: tint}}><Icon d={HEART} className="h-[18px] w-[18px]" fill /></span>
                <span className="min-w-0 font-display text-[22px] font-extrabold leading-7 text-white" data-testid="ark-survival-now">{arkOldAgeStateHeadline(old, words, locale)}</span>
            </p>
            {arkOldAgeShowsHabit(old) && old.habit !== null ? (
                <p className="flex items-start gap-2 text-[15px] font-semibold leading-5" style={{color: FOCUS_NEON}} data-testid="ark-survival-habit">
                    <span className="mt-0.5 shrink-0"><Icon d={UP_RIGHT} className="h-4 w-4" /></span>
                    <span className="min-w-0">{arkOldAgeHabit(old.habit, words, locale)}</span>
                </p>
            ) : null}
            <p className="flex items-start gap-2 text-[13px] font-semibold leading-[18px]" style={reaching ? {color: WARM} : undefined} data-testid="ark-survival-reach" data-reaching={reaching ? "1" : "0"}>
                <span className={`mt-px shrink-0 ${reaching ? "" : "text-white/60"}`}><Icon d={reaching ? PAW : SHIELD} className="h-3.5 w-3.5" fill={reaching} /></span>
                <span className={`min-w-0 ${reaching ? "" : "text-white/65"}`}>{arkOldAgeRightNow(old.reachNames, old.riskOneIn, words, locale)}</span>
            </p>
        </>
    );
}

export function ArkSurvivalCard({survival, onTrial, words = MATCH_WORDS_EN, locale = "en"}: {
    survival: ArkSurvival;
    /** Sends `survival.ask` as the person's own message in its chat; absent: no button. */
    onTrial: ((ask: string) => void) | null;
    /** IOS-PANEL: the apps' own words for the chance of reaching old age (English outside the app). */
    words?: MatchWords;
    locale?: string;
}) {
    const old = survival.oldAge ?? null;
    const tone: Tone = old ? arkOldAgeStateTone(old) : "good";
    const tint = TINT[tone];
    return (
        <section
            aria-label={words.oldAgeTitle}
            className="flex flex-col gap-2.5 rounded-[18px] bg-white/[0.06] p-3.5"
            style={{boxShadow: `inset 0 0 0 1px ${tint}59`}}
            data-testid="ark-survival"
            data-tone={tone}
            data-view={old ? "old-age" : "trial-only"}
        >
            {old ? <OldAgeLines old={old} words={words} locale={locale} tint={tint} /> : null}
            {onTrial ? <TrialButton label={survival.button} onClick={() => onTrial(survival.ask)} /> : null}
            {old?.state === "chance" ? <p className="text-[11.5px] leading-4 text-white/45" data-testid="ark-survival-how">{words.oldAgeHow}</p> : null}
        </section>
    );
}

/** SURVIVAL-ALL: someone else's animal: the same card with numbers only, no Trial button (their practice is theirs). */
export function ArkOldAgeCard({old, words = MATCH_WORDS_EN, locale = "en"}: {old: ArkOldAge; words?: MatchWords; locale?: string}) {
    const tone = arkOldAgeStateTone(old);
    const tint = TINT[tone];
    return (
        <section
            aria-label={words.oldAgeTitle}
            className="flex flex-col gap-2.5 rounded-[18px] bg-white/[0.06] p-3.5"
            style={{boxShadow: `inset 0 0 0 1px ${tint}59`}}
            data-testid="ark-survival"
            data-tone={tone}
            data-view="old-age"
        >
            <OldAgeLines old={old} words={words} locale={locale} tint={tint} />
            {old.state === "chance" ? <p className="text-[11.5px] leading-4 text-white/45" data-testid="ark-survival-how">{words.oldAgeHowKind}</p> : null}
        </section>
    );
}

/**
 * The card for one of the person's own cards, from the Ark's shared around-me read (asked once per 30 s however many views use it), with
 * its title and a bar until the answer is in (`waits`: only where a chance is said, never for a kept animal).
 * `onTaken`: the chat took the request, so a panel that covers the chat (a phone) or the drawer steps aside.
 */
export function ArkSurvivalSection({captureId, locale, onTaken, className = "", waits = false}: {captureId: string; locale: string; onTaken?: () => void; className?: string; waits?: boolean}) {
    const {read, loading} = useArkAround(arkAroundCard(captureId), locale);
    const listening = useChatListening();
    const words = useMatchWords();
    const survival = read?.survival ?? null;
    if (!survival) return waits && loading ? <ArkChanceLoading /> : null;
    const onTrial = listening
        ? (ask: string) => {
            track(survival, "panel");
            if (emitArkChatRequest({kind: "send", captureId, text: ask})) onTaken?.();
        }
        : null;
    return (
        <div className={className} data-testid="ark-survival-section">
            <ArkSurvivalCard survival={survival} onTrial={onTrial} words={words} locale={locale} />
        </div>
    );
}

/**
 * SURVIVAL-ALL: any other animal aboard (the focus panel's first section for someone else's animal): its chance of reaching old age, numbers only,
 * from the Ark's shared around-me read of that animal. Nothing while the server sends none (a kept animal, an older server).
 */
export function ArkOldAgeSection({animalId, locale, className = ""}: {animalId: string; locale: string; className?: string}) {
    const {read} = useArkAround(arkAroundAnimal(animalId), locale);
    const words = useMatchWords();
    const old = read?.oldAge ?? null;
    if (!old) return null;
    return (
        <div className={className} data-testid="ark-old-age-section">
            <ArkOldAgeCard old={old} words={words} locale={locale} />
        </div>
    );
}

let sending = false;

/** Hands a request to the chat, and while its chat is only just opening asks again for a few seconds (once at a time). */
function sendWhenListening(captureId: string, text: string): void {
    if (sending) return;
    sending = true;
    let tries = 0;
    const attempt = () => {
        if (emitArkChatRequest({kind: "send", captureId, text}) || ++tries >= 12) {
            sending = false;
            return;
        }
        window.setTimeout(attempt, 500);
    };
    attempt();
}

/**
 * The Ark animal card's one line for its own animal: the title and the chance, with the same button under it. With a chat listening the
 * button sends; with none it opens the animal's chat (`openChat`, the page's own way) and sends once the chat is there. With no `old_age`
 * (the Ark's record could not be read) only the button is drawn; nothing while the server sends no `survival`.
 */
export function ArkSurvivalNote({captureId, locale, openChat = null}: {captureId: string; locale: string; openChat?: (() => void) | null}) {
    const {read} = useArkAround(arkAroundCard(captureId), locale);
    const listening = useChatListening();
    const words = useMatchWords();
    const survival = read?.survival ?? null;
    if (!survival) return null;
    // (IOS-PANEL: the long view says it here too: the chance of reaching old age, never the next Ark day's 99.9%.)
    const old = survival.oldAge ?? null;
    const tone: Tone = old ? arkOldAgeStateTone(old) : "good";
    const onTrial = listening || openChat
        ? () => {
            track(survival, "card");
            if (!listening) openChat?.();
            sendWhenListening(captureId, survival.ask);
        }
        : null;
    return (
        <div className="mt-2 space-y-1.5" data-testid="ark-card-survival" data-tone={tone}>
            {old ? <OldAgeNoteLine old={old} words={words} locale={locale} tone={tone} /> : null}
            {onTrial ? <TrialButton label={survival.button} onClick={onTrial} /> : null}
        </div>
    );
}

/** The Ark card's one line: "Chance of reaching old age  Around 35%" (or its other two states). */
function OldAgeNoteLine({old, words, locale, tone}: {old: ArkOldAge; words: MatchWords; locale: string; tone: Tone}) {
    return (
        <p className="flex min-w-0 items-center justify-between gap-3 text-[12.5px] font-semibold leading-tight text-ink-100">
            <span className="flex min-w-0 items-center gap-1.5">
                <span className="shrink-0" style={{color: TINT[tone]}}><Icon d={HEART} className="h-3.5 w-3.5" fill /></span>
                <span className="truncate">{words.oldAgeTitle}</span>
            </span>
            <span className="shrink-0 font-extrabold text-white" data-testid="ark-card-survival-now">{arkOldAgeStateHeadline(old, words, locale)}</span>
        </p>
    );
}

/** SURVIVAL-ALL: the same one line on the Ark animal card of someone else's animal (numbers only, no button). Nothing while the server sends none. */
export function ArkOldAgeNote({animalId, locale}: {animalId: string; locale: string}) {
    const {read} = useArkAround(arkAroundAnimal(animalId), locale);
    const words = useMatchWords();
    const old = read?.oldAge ?? null;
    if (!old) return null;
    const tone = arkOldAgeStateTone(old);
    return (
        <div className="mt-2" data-testid="ark-card-old-age" data-tone={tone}>
            <OldAgeNoteLine old={old} words={words} locale={locale} tone={tone} />
        </div>
    );
}
