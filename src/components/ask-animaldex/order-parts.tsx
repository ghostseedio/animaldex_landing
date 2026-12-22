import React from "react";
import {ArkIcon} from "@/components/ark/ark-card-icons";
import {fillCardWords, type ArkCardWords} from "@/lib/ark-cards/words";
import {OrderIcon} from "@/components/ask-animaldex/order-icons";
import {clock, momentStartMs} from "@/lib/ark-cards/order-text";
import type {ArkBeat, ArkMarker, ArkOrderMoment, ArkOrderResult, ArkTrackStep} from "@/lib/ark-cards/types";

/**
 * The order card's pieces (lane WEB-CARDS, FLOWS 2.1 to 2.5): the three-step track, the outcome row, the key moments and
 * the beats. Presentational and pure over props, so a unit test renders them without a page. Each state is a WORD and a
 * SHAPE (a check, a half circle, a pause), never colour alone; the pulse on the current step is `motion-safe` only.
 */

/** The accent as text/fill in either theme: neon on the dark page, the readable green on the light one. */
export const ACCENT_TEXT = "text-primary-400";
export const ACCENT_FILL = "bg-[rgb(var(--c-primary-text-400))]";
const ACCENT_BORDER = "border-[rgb(var(--c-primary-text-400))]";

/** The three steps: a dot (a check once reached, a ring and a pulse while current) and the server's word for each. */
/** `label` is the server's `track_a11y` ("Order: Going to the water. Step 2 of 3: On it."): the track reads as one picture with that sentence. */
export function OrderTrack({steps, label}: {steps: readonly ArkTrackStep[] | null; label?: string | null}) {
    if (!steps || steps.length === 0) return null;
    const current = steps.findIndex((step) => step.state === "current");
    return (
        <ol {...(label ? {role: "img", "aria-label": label} : {"aria-hidden": true})} className="m-0 flex list-none items-center gap-1.5 p-0 text-[11px] font-semibold leading-4" data-testid="order-track" data-step={current >= 0 ? current + 1 : steps.length}>
            {steps.map((step, index) => {
                const reached = step.state !== "todo";
                return (
                    <React.Fragment key={step.key}>
                        {index > 0 ? <li aria-hidden="true" className={`h-0.5 min-w-[12px] flex-1 rounded-full ${reached ? ACCENT_FILL : "bg-white/20"}`} /> : null}
                        <li aria-hidden="true" className={`flex items-center gap-1.5 ${reached ? "text-white" : "text-ink-400"}`} data-state={step.state}>
                            <span
                                className={`grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full border-2 ${reached ? `${ACCENT_BORDER} ${step.state === "done" ? ACCENT_FILL : ""}` : "border-ink-500"} ${step.state === "current" ? "motion-safe:animate-pulse" : ""}`}
                            >
                                {step.state === "done" ? <ArkIcon.done size={9} className="text-canvas-950" /> : null}
                            </span>
                            {step.label}
                        </li>
                    </React.Fragment>
                );
            })}
        </ol>
    );
}

const OUTCOME_ICON: Record<ArkOrderResult["outcome"], (props: {size?: number; className?: string}) => React.ReactElement> = {
    done: ArkIcon.done,
    partly: ArkIcon.partly,
    own_way: ArkIcon.ownWay,
    interrupted: ArkIcon.interrupted,
    refused: ArkIcon.refused,
    cannot: ArkIcon.cannot
};

/**
 * "Partly done · dizzy · 2 / 10": an icon and the words. `ratio` is the partly-done count (numbers only: the account says it in
 * words); `cannot` is a refusal of something it can't do, drawn with the "can't" shape instead of the "won't" one.
 */
export function OutcomeRow({outcome, line, ratio = null, cannot = false}: {outcome: ArkOrderResult["outcome"]; line: string; ratio?: string | null; cannot?: boolean}) {
    const Icon = cannot ? ArkIcon.cannot : OUTCOME_ICON[outcome];
    return (
        <p className="m-0 flex items-center gap-2 text-[13px] font-bold leading-[18px] text-white" data-testid="order-outcome" data-outcome={outcome}>
            <span aria-hidden="true" className={`shrink-0 ${ACCENT_TEXT}`}><Icon size={16} /></span>
            <span>{ratio ? `${line} \u00B7 ${ratio}` : line}</span>
        </p>
    );
}

const MARKER_ICON = {warning: ArkIcon.flag, escape: ArkIcon.escape, catch: ArkIcon.catch, arrived: ArkIcon.escape, hunter_left: ArkIcon.escape, friend: ArkIcon.heart, other: ArkIcon.flag} as const;

/**
 * The key moments under a replay (a warning, an escape, a catch): each a shape and a word with its time; a tap jumps there. The
 * moment (the order story's turning point: "The moment 0:06") comes first, in the accent with a sparkle, and starts the replay a
 * little before it so the build-up is seen.
 */
export function KeyMoments({markers, words, onJump, moment = null}: {markers: readonly ArkMarker[]; words: ArkCardWords; onJump: ((ms: number) => void) | null; moment?: ArkOrderMoment | null}) {
    if (!markers.length && !moment) return null;
    const className = "inline-flex min-h-[28px] items-center gap-1 rounded-full border border-[color:var(--ask-hairline)] px-2.5 text-[11px] font-semibold leading-4 text-ink-300";
    const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";
    return (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0" data-testid="order-moments">
            {moment ? (
                <li key="moment">
                    {onJump ? (
                        <button
                            type="button"
                            aria-label={fillCardWords(words.replay.marker, {label: moment.title, time: clock(moment.tMs)})}
                            className={`inline-flex min-h-[28px] items-center gap-1 rounded-full border border-[rgb(var(--c-primary-text-400)/0.6)] px-2.5 text-[11px] font-semibold leading-4 ${ACCENT_TEXT} ${focus}`}
                            onClick={() => onJump(momentStartMs(moment))}
                            data-testid="order-moment-chip"
                        >
                            <span aria-hidden="true"><OrderIcon.sparkles size={12} /></span>
                            <span aria-hidden="true">{moment.title} {clock(moment.tMs)}</span>
                        </button>
                    ) : (
                        <span className={`${className} ${ACCENT_TEXT}`} data-testid="order-moment-chip"><OrderIcon.sparkles size={12} />{moment.title} {clock(moment.tMs)}</span>
                    )}
                </li>
            ) : null}
            {markers.map((marker) => {
                const Icon = MARKER_ICON[marker.kind];
                const label = fillCardWords(words.replay.marker, {label: marker.label, time: clock(marker.tMs)});
                const icon = <span aria-hidden="true"><Icon size={12} /></span>;
                return (
                    <li key={`${marker.tMs}-${marker.kind}`}>
                        {onJump ? (
                            <button type="button" aria-label={label} className={`${className} hover:text-white ${focus}`} onClick={() => onJump(marker.tMs)}>
                                {icon}
                                <span aria-hidden="true">{marker.label} {clock(marker.tMs)}</span>
                            </button>
                        ) : (
                            <span className={className}>{icon}{marker.label} {clock(marker.tMs)}</span>
                        )}
                    </li>
                );
            })}
        </ul>
    );
}

/** The beats as a short list (an order with no replay: "0:00 set off · 0:04 heard a crow"). */
export function BeatList({beats}: {beats: readonly ArkBeat[]}) {
    if (!beats.length) return null;
    return (
        <ol className="m-0 flex list-none flex-col gap-0.5 p-0 text-[12px] leading-[17px] text-ink-300" data-testid="order-beats">
            {beats.map((beat) => (
                <li key={`${beat.tMs}-${beat.text}`}><span className="tabular-nums text-ink-400">{clock(beat.tMs)}</span> {beat.text}</li>
            ))}
        </ol>
    );
}

/** The thin shimmer under a still while the replay is being made: a status, announced once. */
export function GettingReplay({label}: {label: string}) {
    return (
        <div role="status" aria-live="polite" className="flex flex-col gap-1.5" data-testid="order-replay-pending">
            <span aria-hidden="true" className="block h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <span className={`block h-full w-1/3 rounded-full ${ACCENT_FILL} opacity-70 motion-safe:animate-pulse`} />
            </span>
            <span className="text-[12px] font-medium leading-4 text-ink-400">{label}</span>
        </div>
    );
}

/**
 * The picture under a replay's play button: the replay's poster (or the order's still) when it has one, else the animal's species
 * art on the card's own dark green: a poster is never a blank box. Decorative (the button over it says what it is).
 */
export function PosterPicture({url, artUrl}: {url: string | null; artUrl: string | null}) {
    if (url) {
        // eslint-disable-next-line @next/next/no-img-element
        return <img src={url} alt="" loading="lazy" decoding="async" className="block h-full w-full object-cover" />;
    }
    if (artUrl) {
        // eslint-disable-next-line @next/next/no-img-element
        return <img src={artUrl} alt="" loading="lazy" decoding="async" className="block h-full w-full object-contain p-[18%] opacity-90" data-testid="order-poster-art" />;
    }
    return null;
}
