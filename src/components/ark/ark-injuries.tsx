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
import {arkInjuryCanSupport, arkInjuryTone, decodeArkInjurySupport, type ArkAroundSubject, type ArkInjuries, type ArkInjury} from "@/lib/ark-around-me";
import {browserCardRpc} from "@/lib/ark-cards/reads";

const TONE = {healing: "#FFB454", lasting: "#FF6B5E"} as const;
const NEON = "#A7F432";

function PlasterIcon({className = "h-3.5 w-3.5"}: {className?: string}) {
    return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d="M5.6 13.4l7.8-7.8a4 4 0 0 1 5.6 5.6l-7.8 7.8a4 4 0 0 1-5.6-5.6zM9.5 9.5l5 5M11 12h.01M12 11h.01M12 13h.01M13 12h.01" />
        </svg>
    );
}

/** One injury's chip: its place and whether it heals, in the server's words, with a plaster; amber healing, red lasting. */
export function ArkInjuryChip({injury}: {injury: ArkInjury}) {
    const tone = arkInjuryTone(injury);
    const tint = TONE[tone];
    return (
        <span className="inline-flex h-[26px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12.5px] font-extrabold" style={{color: tint, backgroundColor: `${tint}24`}} data-testid="ark-injury-chip" data-tone={tone} data-region={injury.region}>
            <PlasterIcon />
            {injury.chip}
        </span>
    );
}

/** The drawer's Right now: each open injury's chip and its line. */
export function ArkInjuryChips({injuries, className = ""}: {injuries: ArkInjuries; className?: string}) {
    if (!injuries.open.length) return null;
    return (
        <div className={`flex flex-col gap-2 ${className}`} role="group" aria-label={injuries.title ?? undefined} data-testid="ark-injury-chips">
            {injuries.open.map((injury) => (
                <div key={injury.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <ArkInjuryChip injury={injury} />
                    {injury.line ? <span className="text-[13px] leading-[18px] text-white/70">{injury.line}</span> : null}
                </div>
            ))}
        </div>
    );
}

/**
 * The focus panel's Injuries section for any animal aboard (its public facts) or the reader's own card (with "Look after it"). `captureId`:
 * the reader's own card whose animal it is, else null (no button).
 */
export function ArkFocusInjuries({subject, captureId, locale}: {subject: ArkAroundSubject; captureId: string | null; locale: string}) {
    const {read} = useArkAround(subject, locale);
    const [state, setState] = useState<{key: string; status: "sending" | "done" | "failed"} | null>(null);
    const injuries = read?.injuries ?? null;
    if (!injuries || !injuries.title || (!injuries.open.length && !injuries.lifeLine)) return null;
    const key = `${subject.kind}:${subject.id}`;
    const status = state?.key === key ? state.status : null;
    const done = injuries.support?.done === true || status === "done";
    const offer = Boolean(captureId) && arkInjuryCanSupport(injuries) && status !== "done";
    const lookAfter = async () => {
        if (!captureId || status === "sending") return;
        setState({key, status: "sending"});
        let ok = false;
        try {
            const rpc = await browserCardRpc();
            if (rpc) {
                const {data, error} = await rpc("ark_injury_support_v1", {p_capture: captureId.toLowerCase()});
                ok = !error && decodeArkInjurySupport(data).ok;
            }
        } catch {
            ok = false;
        }
        setState({key, status: ok ? "done" : "failed"});
        // The read again (its care day shows as done; a refusal hides the button).
        void loadArkAround(subject, locale, true);
    };
    return (
        <FocusSection title={injuries.title} testId="ark-focus-injuries">
            <div className="flex flex-col gap-3">
                {injuries.open.map((injury) => (
                    <div key={injury.id} className="flex flex-col items-start gap-1" data-testid="ark-focus-injury">
                        <ArkInjuryChip injury={injury} />
                        {injury.line || injury.byName ? (
                            <p className="text-[13px] leading-[18px] text-white/70">{[injury.line, injury.byName].filter((part): part is string => Boolean(part)).join(" \u00b7 ")}</p>
                        ) : null}
                    </div>
                ))}
                {injuries.lifeLine ? (
                    <div className="flex items-start gap-3" data-testid="ark-focus-injury-life">
                        <span className="mt-0.5 grid h-[22px] w-[22px] shrink-0 place-items-center" style={{color: TONE.lasting}}><FocusGlyph name="hourglass" /></span>
                        <p className="min-w-0 text-[15px] font-semibold leading-5 text-white">{injuries.lifeLine}</p>
                    </div>
                ) : null}
                {captureId && done && injuries.support?.doneText ? (
                    <div className="flex items-start gap-3" role="status" data-testid="ark-focus-injury-done">
                        <span className="mt-0.5 grid h-[22px] w-[22px] shrink-0 place-items-center" style={{color: NEON}}><FocusGlyph name="check" /></span>
                        <p className="min-w-0 text-[15px] font-semibold leading-5 text-white">{injuries.support.doneText}</p>
                    </div>
                ) : offer && injuries.support?.button ? (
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
                            {injuries.support.button}
                        </button>
                        {injuries.support.note ? <p className="text-[12.5px] leading-[18px] text-white/55">{injuries.support.note}</p> : null}
                    </div>
                ) : null}
            </div>
        </FocusSection>
    );
}

export default ArkFocusInjuries;
