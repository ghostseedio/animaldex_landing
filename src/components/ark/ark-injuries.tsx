"use client";

/**
 * INJURIES on the web (lane INJURIES, 2026-12-19; iOS/Android the same): an Ark animal's open injuries from `ark-around-me`'s
 * `injuries` block (docs/ark/injuries.md, "ark-around-me (contract ...)"). Every word is the server's, in the reader's language (the
 * chip "Leg · healing", its line "Heals in about 3 real days", the section's title, the life line, "Look after it" and its answer):
 * nothing here is written on the page. Nothing is drawn while the read has no `injuries` (none open, the server's switch off, an
 * older server).
 *
 *   ArkInjuryChips     the drawer's Right now: one chip a injury (a plaster, amber while it heals, red when it lasts) and its line
 *   ArkFocusInjuries   the Ark focus panel's "Injuries": each injury's chip, line and who did it; the life its lasting ones took;
 *                      "Look after it" for the reader's own card (`ark_injury_support_v1`, signed in), then the server's thanks
 */

import {useState} from "react";
import {FocusGlyph, FocusSection} from "@/components/ark/ark-focus-parts";
import {loadArkAround, useArkAround} from "@/components/ark/use-ark-around";
import {arkInjuryCanSupport, arkInjuryTone, type ArkAroundSubject, type ArkInjuries, type ArkInjury, type ArkInjuryCare} from "@/lib/ark-around-me";
import {browserCardRpc} from "@/lib/ark-cards/reads";
import {lookAfterInjury} from "@/lib/ark-injury-care";

const TONE = {healing: "#FFB454", lasting: "#FF6B5E"} as const;
const NEON = "#A7F432";

function PlasterIcon({className = "h-3.5 w-3.5"}: {className?: string}) {
    return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d="M5.6 13.4l7.8-7.8a4 4 0 0 1 5.6 5.6l-7.8 7.8a4 4 0 0 1-5.6-5.6zM9.5 9.5l5 5M11 12h.01M12 11h.01M12 13h.01M13 12h.01" />
        </svg>
    );
}

/** A cross for a lasting injury (iOS `cross.fill`: colour is never the only signal; a plaster while it heals). */
function CrossIcon({className = "h-3.5 w-3.5"}: {className?: string}) {
    return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true" focusable="false">
            <path d="M9.5 3h5v6.5H21v5h-6.5V21h-5v-6.5H3v-5h6.5z" />
        </svg>
    );
}

/** One injury's chip: its place and whether it heals, in the server's words; a plaster in amber while it heals, a cross in red when it lasts. */
export function ArkInjuryChip({injury}: {injury: ArkInjury}) {
    const tone = arkInjuryTone(injury);
    const tint = TONE[tone];
    return (
        <span className="inline-flex h-[26px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12.5px] font-extrabold" style={{color: tint, backgroundColor: `${tint}24`, boxShadow: `inset 0 0 0 1px ${tint}66`}} data-testid="ark-injury-chip" data-tone={tone} data-region={injury.region}>
            {tone === "lasting" ? <CrossIcon /> : <PlasterIcon />}
            {injury.chip}
        </span>
    );
}

/** The drawer's Right now: each open injury's chip and its line, then what the lasting ones took off its life (iOS `ArkInjuriesRightNow`). */
export function ArkInjuryChips({injuries, className = ""}: {injuries: ArkInjuries; className?: string}) {
    if (!injuries.open.length) return null;
    return (
        <div className={`flex flex-col gap-2 ${className}`} role="group" aria-label={injuries.title ?? undefined} data-testid="ark-injury-chips">
            {injuries.open.map((injury) => (
                <div key={injury.id} className="flex flex-col items-start gap-[3px]">
                    <ArkInjuryChip injury={injury} />
                    {injury.line ? <span className="pl-1 text-[13px] leading-[18px] text-white/70">{injury.line}</span> : null}
                </div>
            ))}
            {injuries.lifeLine ? <p className="text-[13px] leading-[18px]" style={{color: TONE.lasting}} data-testid="ark-injury-chips-life">{injuries.lifeLine}</p> : null}
        </div>
    );
}

/** The drawer's Right now: its own animal's injuries under the survival card (nothing for an animal with none). */
export function ArkRightNowInjuries({captureId, locale}: {captureId: string; locale: string}) {
    const {read} = useArkAround(captureId, locale);
    return read?.injuries?.open.length ? <ArkInjuryChips injuries={read.injuries} /> : null;
}

/**
 * The focus panel's Injuries section for any animal aboard (its public facts) or the reader's own card (with "Look after it"). `captureId`:
 * the reader's own card whose animal it is, else null (no button).
 */
export function ArkFocusInjuries({subject, captureId, locale}: {subject: ArkAroundSubject; captureId: string | null; locale: string}) {
    const {read} = useArkAround(subject, locale);
    const [state, setState] = useState<{key: string; status: "sending" | "done" | "failed"; result?: ArkInjuryCare} | null>(null);
    const injuries = read?.injuries ?? null;
    if (!injuries || !injuries.title || (!injuries.open.length && !injuries.lifeLine)) return null;
    const key = `${subject.kind}:${subject.id}`;
    const status = state?.key === key ? state.status : null;
    const result = state?.key === key && status === "done" ? state.result ?? null : null;
    const done = injuries.support?.done === true || status === "done";
    const offer = Boolean(captureId) && arkInjuryCanSupport(injuries) && status !== "done";
    const lookAfter = async () => {
        if (!captureId || status === "sending") return;
        setState({key, status: "sending"});
        let answer: ArkInjuryCare | null = null;
        try {
            const rpc = await browserCardRpc();
            answer = await lookAfterInjury(captureId, {
                care: (id) => fetch("/api/ark/injury-care", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({capture_id: id}), cache: "no-store"}),
                plain: async (id) => (rpc ? rpc("ark_injury_support_v1", {p_capture: id}) : {data: null, error: new Error("no client")})
            });
        } catch {
            answer = null;
        }
        setState(answer?.ok ? {key, status: "done", result: answer} : {key, status: "failed"});
        // The read again (its care day shows as done; a refusal hides the button).
        void loadArkAround(subject, locale, true);
    };
    // What it did: "Heals in about 9 hours → about 5 hours" (this tap), else "Now heals in about 5 hours"; "It's lying down to rest"; the counts.
    const support = injuries.support;
    const effectLine = result?.effect ?? result?.healsNow ?? support?.healsNow ?? null;
    const counts = captureId ? [result?.careLine ?? support?.careLine, result?.restLine ?? support?.restLine].filter((line): line is string => Boolean(line)) : [];
    const note = captureId ? [support?.note, support?.trialNote].filter(Boolean).join(" ") : "";
    return (
        <FocusSection title={injuries.title} testId="ark-focus-injuries">
            <div className="flex flex-col gap-3">
                {injuries.open.map((injury) => (
                    <div key={injury.id} className="flex flex-col items-start gap-1" data-testid="ark-focus-injury">
                        {/* "Leg · healing — Golden Eagle": the server's chip, then the other animal's kind when known; its line below (iOS). */}
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <ArkInjuryChip injury={injury} />
                            {injury.byName ? <span className="text-[15px] font-semibold leading-5 text-white">{`\u2014 ${injury.byName}`}</span> : null}
                        </div>
                        {injury.line ? <p className="pl-1 text-[13px] leading-[18px] text-white/70">{injury.line}</p> : null}
                    </div>
                ))}
                {injuries.lifeLine ? (
                    <div className="flex items-start gap-3" data-testid="ark-focus-injury-life">
                        <span className="mt-0.5 grid h-[22px] w-[22px] shrink-0 place-items-center" style={{color: TONE.lasting}}><FocusGlyph name="hourglass" /></span>
                        <p className="min-w-0 text-[15px] font-semibold leading-5 text-white">{injuries.lifeLine}</p>
                    </div>
                ) : null}
                {captureId && done && support?.doneText ? (
                    <div className="flex flex-col gap-2">
                        <div className="flex items-start gap-3" role="status" data-testid="ark-focus-injury-done">
                            <span className="mt-0.5 grid h-[22px] w-[22px] shrink-0 place-items-center" style={{color: NEON}}><FocusGlyph name="check" /></span>
                            <p className="min-w-0 text-[15px] font-semibold leading-5 text-white">{support.doneText}</p>
                        </div>
                        {effectLine ? <CareEffect icon="hourglass" text={effectLine} testId="ark-focus-injury-effect" /> : null}
                        {result?.restingText ? <CareEffect icon="moon" text={result.restingText} testId="ark-focus-injury-resting" /> : null}
                    </div>
                ) : offer && support?.button ? (
                    <div className="flex flex-col items-start gap-1">
                        <button
                            type="button"
                            onClick={() => void lookAfter()}
                            disabled={status === "sending"}
                            aria-busy={status === "sending"}
                            className="inline-flex min-h-11 items-center gap-2 text-[15px] font-extrabold focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-300 disabled:opacity-60"
                            style={{color: NEON}}
                            data-testid="ark-focus-injury-support"
                        >
                            <PlasterIcon className="h-4 w-4" />
                            {support.button}
                        </button>
                        {/* Before the tap: what one more care day does, from the engine's own care rule. */}
                        {support.effect ? <CareEffect icon="hourglass" text={support.effect} testId="ark-focus-injury-care-effect" /> : null}
                    </div>
                ) : null}
                {/* "Cared for 1 of 2 days · Rested 0 of 3 times". */}
                {counts.length ? <p className="text-[12.5px] font-semibold leading-[18px] text-white/65" data-testid="ark-focus-injury-counts">{counts.join(" \u00b7 ")}</p> : null}
                {/* (The server's note stays under it after the care is done, as on iOS; a Trial that counted adds its line.) */}
                {note ? <p className="text-[12.5px] leading-[18px] text-white/55">{note}</p> : null}
            </div>
        </FocusSection>
    );
}

/** One line of what a care day did: "Heals in about 9 hours → about 5 hours", "It's lying down to rest" (iOS `careEffectLine`). */
function CareEffect({icon, text, testId}: {icon: "hourglass" | "moon"; text: string; testId: string}) {
    return (
        <div className="flex items-start gap-3" data-testid={testId}>
            <span className="mt-0.5 grid h-[22px] w-[22px] shrink-0 place-items-center text-white/60"><FocusGlyph name={icon} /></span>
            <p className="min-w-0 text-[15px] font-semibold leading-5 text-white">{text}</p>
        </div>
    );
}

export default ArkFocusInjuries;
