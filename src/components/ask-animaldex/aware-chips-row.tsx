"use client";

/**
 * ARK-AWARE's chips (the apps' lane ARK-AWARE, SPEC section 1 and 2): under the animal's own line, or under a reply to what the person
 * pointed at ("which one?", "I'll lead you closer", a counter-offer). One quiet row of small pills, drawn as the next-chip and the
 * mention choices are: the newest finished message only, gone once one is used. The words are the server's (the person's language).
 */

import {useEffect, useState} from "react";
import {awareWindowLeft, type AwareChip, type AwareWindow} from "@/lib/ark-aware";

export type AwareSeenChoice = {id: string; label: string; tappedAnimalId: string};

function PawIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-[11px] w-[11px] shrink-0 text-primary-300" fill="currentColor" aria-hidden="true">
            <ellipse cx="6.5" cy="10" rx="2" ry="2.6" />
            <ellipse cx="10.5" cy="5.8" rx="2" ry="2.6" />
            <ellipse cx="15.5" cy="5.8" rx="2" ry="2.6" />
            <ellipse cx="19" cy="10" rx="2" ry="2.6" />
            <path d="M12.8 11c3 0 5.6 3.3 5.6 5.8 0 2-1.6 3-3.4 3-1 0-1.7-.5-2.2-.5s-1.2.5-2.2.5c-1.8 0-3.4-1-3.4-3 0-2.5 2.6-5.8 5.6-5.8Z" />
        </svg>
    );
}

function EyeIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-[11px] w-[11px] shrink-0 text-primary-300" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" />
            <circle cx="12" cy="12" r="2.8" />
        </svg>
    );
}

const PILL = "inline-flex min-h-8 max-w-full items-center gap-[5px] rounded-full border border-white/10 bg-white/[0.06] px-[11px] text-left text-[11px] font-semibold leading-4 text-white transition-colors hover:border-primary-300/40 hover:bg-white/10 active:bg-white/[0.14] disabled:opacity-50";

/** AWARE-FIX: the live countdown of an open peril's window ("5:42 · hide"); gone once it has passed (the animal then says what it chose). */
function WindowPill({window: w}: {window: AwareWindow}) {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = globalThis.setInterval(() => setNow(Date.now()), 1000);
        return () => globalThis.clearInterval(timer);
    }, []);
    const left = awareWindowLeft(w, now);
    if (!left) return null;
    return (
        <span className="inline-flex min-h-8 items-center gap-[5px] rounded-full border border-amber-300/40 bg-amber-300/10 px-[11px] text-[11px] font-semibold tabular-nums leading-4 text-white" data-testid="aware-window" role="timer">
            <svg viewBox="0 0 24 24" className="h-[11px] w-[11px] shrink-0 text-amber-300" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="13" r="8" />
                <path d="M12 9v4l2.5 2.5M9.5 2.5h5" />
            </svg>
            {left} · {w.label}
        </span>
    );
}

export default function AwareChipsRow({chips, seenChoices = [], onChip, onSeen, disabled = false, window: w = null}: {
    chips: readonly AwareChip[];
    seenChoices?: readonly AwareSeenChoice[];
    onChip: (chip: AwareChip) => void;
    onSeen?: (choice: AwareSeenChoice) => void;
    disabled?: boolean;
    /** AWARE-FIX: an open peril's window under a danger line. */
    window?: AwareWindow | null;
}) {
    if (chips.length === 0 && seenChoices.length === 0) return null;
    return (
        <div className="flex w-full flex-wrap gap-2" data-testid="aware-chips">
            {w ? <WindowPill window={w} /> : null}
            {seenChoices.map((choice) => (
                <button key={`seen-${choice.id}`} type="button" disabled={disabled} onClick={() => onSeen?.(choice)} className={PILL} data-testid={`aware-seen-${choice.id}`}>
                    <EyeIcon />
                    <span className="min-w-0 break-words">{choice.label}</span>
                </button>
            ))}
            {chips.map((chip) => (
                <button key={chip.id} type="button" disabled={disabled} onClick={() => onChip(chip)} className={chip.kind === "skip" ? `${PILL} !border-transparent !bg-transparent !text-ink-300` : PILL} data-testid={`aware-chip-${chip.id}`}>
                    {chip.kind === "skip" ? null : <PawIcon />}
                    <span className="min-w-0 break-words">{chip.label}</span>
                </button>
            ))}
        </div>
    );
}
