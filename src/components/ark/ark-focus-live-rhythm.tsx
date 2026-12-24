"use client";

/**
 * Its rhythm, live (iOS ArkFocusLiveRhythm; the web-match pass, 2026-12-19): the animal's own last 24 hours over its kind's System
 * Dynamics waveform. The server says the day from the engine's own data (`ark-around-me`'s `rhythm`: asleep or awake half hour by half
 * hour by its own body clock, the engine's awake rule, and a peak wherever its record says it did something: a catch, an escape, a
 * courtship), the waveform is the species' researched shape (`/api/app/system-dynamics`, the `0 0 100 50` path the Ark card draws, dashed:
 * a shape, not a clock), and "now" is at the right. Nothing drawn is made up: no live read, no live line. Its in / slightly / out of
 * rhythm stays its kind's sample day in this animal's condition (`ark-focus-sections.tsx`), and the note says so.
 */

import {useEffect, useState} from "react";
import {arkDayEventWord} from "@/components/ark/ark-day-track";
import {FocusGlyph, FocusRow, FocusSection} from "@/components/ark/ark-focus-parts";
import {arkAroundSay, arkLiveRhythmAsleepAllDay, arkLiveRhythmGeometry, arkWaveformTransform, type ArkLiveRhythm, type ArkRhythmSync} from "@/lib/ark-around-me";
import {arkSyncDisturbed, arkSyncGeometry, arkSyncHeadline, arkSyncLevelOnly, arkSyncNotEnough, arkSyncTone, arkSyncWhy} from "@/lib/ark-panel-lines";
import type {MatchWords} from "@/lib/match-words";

const LIVE = "#7CC4FF";
const SD = "#A7F432";
const SLEEP = "#7C8CFF";
const W = 300;
const H = 96;
/** IOS-PANEL: the warning colour of the half hours that broke its rhythm, and the sync chart's height. */
const WARNING = "#FF8A5C";
const SYNC_H = 120;
const SYNC_TONE = {none: "rgba(255,255,255,0.65)", good: "#A7F432", caution: "#FFD36B", bad: "#FF6B5E"} as const;

const waveforms = new Map<string, Promise<string | null>>();

/** The species' System Dynamics waveform (`dynamics.waveform.pathD`, over `0 0 100 50`), read once per kind; null when it has none. */
export function useSdWaveform(speciesProfileId: string | null): string | null {
    const [state, setState] = useState<{id: string; path: string | null} | null>(null);
    useEffect(() => {
        if (!speciesProfileId) return undefined;
        let read = waveforms.get(speciesProfileId);
        if (!read) {
            read = fetch(`/api/app/system-dynamics?speciesProfileId=${encodeURIComponent(speciesProfileId)}`, {headers: {Accept: "application/json"}})
                .then((response) => (response.ok ? response.json() as Promise<{dynamics?: {waveform?: {pathD?: unknown}}}> : null))
                .then((payload) => (typeof payload?.dynamics?.waveform?.pathD === "string" && payload.dynamics.waveform.pathD.length < 6000 ? payload.dynamics.waveform.pathD : null), () => null);
            waveforms.set(speciesProfileId, read);
        }
        let live = true;
        void read.then((path) => {
            if (live) setState({id: speciesProfileId, path});
        });
        return () => {
            live = false;
        };
    }, [speciesProfileId]);
    return speciesProfileId && state?.id === speciesProfileId ? state.path : null;
}

function Legend({color, dashed, text}: {color: string; dashed: boolean; text: string}) {
    return (
        <span className="inline-flex items-center gap-1">
            <svg viewBox="0 0 12 2" className="h-[2px] w-3" aria-hidden="true"><line x1="0" y1="1" x2="12" y2="1" stroke={color} strokeWidth={2} strokeLinecap="round" strokeDasharray={dashed ? "3 2" : undefined} /></svg>
            {text}
        </span>
    );
}

/** "Awake 62% of the day", in the reader's digits. */
export function arkAwakeShareText(share: number, words: Pick<MatchWords, "focusAwakeShare">, locale: string): string {
    let percent: string;
    try {
        percent = new Intl.NumberFormat(locale || "en", {style: "percent", maximumFractionDigits: 0}).format(share);
    } catch {
        percent = `${Math.round(share * 100)}%`;
    }
    return arkAroundSay(words.focusAwakeShare, {share: percent});
}

export function ArkFocusLiveRhythm({rhythm, speciesProfileId, words, locale}: {rhythm: ArkLiveRhythm; speciesProfileId: string | null; words: MatchWords; locale: string}) {
    const sdPath = useSdWaveform(speciesProfileId);
    const geometry = arkLiveRhythmGeometry(rhythm, W, H);
    const allDay = arkLiveRhythmAsleepAllDay(rhythm);
    const summary = [words.focusLiveTitle, allDay ? words.focusAsleepAllDay : rhythm.awakeShare !== null ? arkAwakeShareText(rhythm.awakeShare, words, locale) : null, ...rhythm.marks.map((mark) => arkDayEventWord(mark.what, words))].filter(Boolean).join(". ");
    return (
        <div className="flex flex-col gap-2.5" data-testid="ark-focus-live-rhythm">
            <div role="img" aria-label={summary}>
                <div className="relative w-full bg-white/[0.03]" style={{height: H}}>
                    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true" focusable="false">
                        {geometry.sleep.map((rect, index) => <rect key={index} x={rect.x} y={rect.y} width={rect.width} height={rect.height} fill={SLEEP} fillOpacity={0.12} />)}
                        {[0.25, 0.5, 0.75].map((share) => <line key={share} x1={0} x2={W} y1={H * share} y2={H * share} stroke="#fff" strokeOpacity={0.06} strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
                        {sdPath ? <path d={sdPath} transform={arkWaveformTransform(W, H)} fill="none" stroke={SD} strokeOpacity={0.85} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" data-testid="ark-focus-sd-line" /> : null}
                        <polyline points={geometry.line.map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(" ")} fill="none" stroke={LIVE} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" data-testid="ark-focus-live-line" />
                        <line x1={geometry.nowX} x2={geometry.nowX} y1={0} y2={H} stroke="#fff" strokeOpacity={0.55} strokeWidth={1} vectorEffect="non-scaling-stroke" />
                    </svg>
                    {geometry.marks.map((mark) => (
                        <span key={mark.id} aria-hidden="true" data-testid="ark-focus-live-mark" className="absolute h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-black/50" style={{left: `${(mark.x / W) * 100}%`, top: `${(mark.y / H) * 100}%`, backgroundColor: LIVE}} />
                    ))}
                </div>
                <div className="mt-1.5 flex items-center gap-2.5 text-[11.5px] leading-4 text-white/45">
                    <span>{words.focusDayAgo}</span>
                    <span className="ms-auto flex flex-wrap items-center justify-center gap-x-2.5">
                        {sdPath ? <Legend color={SD} dashed text={words.focusSdLine} /> : null}
                        <Legend color={LIVE} dashed={false} text={words.focusLiveTitle} />
                    </span>
                    <span className="ms-auto">{words.dayNow}</span>
                </div>
            </div>
            {allDay ? (
                <FocusRow icon="moon" text={words.focusAsleepAllDay} tint="#9FB0FF" />
            ) : rhythm.awakeShare !== null ? (
                <p className="text-[13px] font-semibold leading-[18px] text-white">{arkAwakeShareText(rhythm.awakeShare, words, locale)}</p>
            ) : null}
            {rhythm.marks.length ? (
                <div className="flex gap-1.5 overflow-x-auto pb-0.5" data-testid="ark-focus-live-moments">
                    {rhythm.marks.map((mark) => (
                        <span key={mark.id} className="inline-flex h-[26px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[11.5px] font-semibold" style={{color: LIVE, backgroundColor: `${LIVE}1f`}}>
                            <FocusGlyph name="sparkle" className="h-3 w-3" />
                            {arkDayEventWord(mark.what, words)}
                        </span>
                    ))}
                </div>
            ) : null}
        </div>
    );
}

/**
 * IOS-PANEL (iOS `ArkFocusSyncSummary`): "Level 16 · in sync 64%", why ("Off its rhythm: Alarms: 3 · Escapes: 2") and how to improve it (a Trial: its
 * owner's own animal only). RHYTHM-HONEST: with too little recorded there is no percent ("Not enough recorded yet to tell how in sync it was", the Level
 * still said, and anything that did break its rhythm named); asleep all day (lying up, or its season): nothing to score.
 */
export function ArkFocusSyncSummary({sync, level, isMine, words, locale}: {sync: ArkRhythmSync; level: number | null; isMine: boolean; words: MatchWords; locale: string}) {
    const tone = arkSyncTone(sync.score);
    const tint = SYNC_TONE[tone];
    const notEnough = arkSyncNotEnough(sync);
    const why = sync.score !== null || notEnough ? arkSyncWhy(sync, words, locale) : null;
    const tip = isMine && arkSyncDisturbed(sync) ? <p className="text-[13px] font-semibold leading-[18px]" style={{color: SD}} data-testid="ark-focus-in-sync-tip">{words.syncTrialHelps}</p> : null;
    return (
        <div className="flex flex-col gap-1.5" data-testid="ark-focus-in-sync" data-tone={tone}>
            {sync.score !== null ? (
                <>
                    <p className="flex items-center gap-2 text-[15px] font-extrabold leading-5" style={{color: tint}}>
                        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={tone === "bad" ? "M12 4l9 16H3zM12 10v4M12 17v.5" : tone === "good" ? "M2 12h4l3-7 4 14 3-7h6" : "M2 12h5l2-4 3 8 2-4h8"} /></svg>
                        <span data-testid="ark-focus-in-sync-score">{arkSyncHeadline(sync.score, level, words, locale)}</span>
                    </p>
                    {why ? <p className="text-[13px] leading-[18px] text-white/65" data-testid="ark-focus-in-sync-why">{why}</p> : null}
                    {tip}
                </>
            ) : notEnough ? (
                <>
                    {level !== null ? (
                        <p className="flex items-center gap-2 text-[15px] font-extrabold leading-5 text-white">
                            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 text-white/65" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12h5l2-4 3 8 2-4h8" /></svg>
                            <span data-testid="ark-focus-in-sync-level">{arkSyncLevelOnly(level, words, locale)}</span>
                        </p>
                    ) : null}
                    <p className="text-[13px] font-semibold leading-[18px] text-white/65" data-testid="ark-focus-in-sync-not-enough">{words.syncNotEnough}</p>
                    {why ? <p className="text-[13px] leading-[18px] text-white/65" data-testid="ark-focus-in-sync-why">{why}</p> : null}
                    {tip}
                </>
            ) : (
                <p className="text-[13px] font-semibold leading-[18px] text-white/65" data-testid="ark-focus-in-sync-asleep">{words.focusAsleepAllDay}</p>
            )}
        </div>
    );
}

/**
 * IOS-PANEL (iOS `ArkFocusSyncChart`): its kind's cycle (dashed) and its own last 24 hours (solid) on the 1-9 scale, as steps; the half hours that
 * broke its rhythm in the warning colour, a dot at the top of each act; its sleep as a night-blue column; "now" at the right.
 */
export function ArkFocusSyncChart({rhythm, sync, words, locale}: {rhythm: ArkLiveRhythm; sync: ArkRhythmSync; words: MatchWords; locale: string}) {
    const geometry = arkSyncGeometry(sync, rhythm.asleep, W, SYNC_H);
    if (!geometry) return null;
    const summary = [
        words.focusLiveTitle, words.syncKind, sync.score !== null ? arkSyncHeadline(sync.score, null, words, locale) : arkSyncNotEnough(sync) ? words.syncNotEnough : null, arkSyncWhy(sync, words, locale)
    ].filter(Boolean).join(". ");
    return (
        <div role="img" aria-label={summary} data-testid="ark-focus-sync-chart">
            <div className="relative w-full bg-white/[0.03]" style={{height: SYNC_H}}>
                <svg viewBox={`0 0 ${W} ${SYNC_H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true" focusable="false">
                    {geometry.sleep.map((column, index) => <rect key={index} x={column.x} y={0} width={column.width} height={SYNC_H} fill={SLEEP} fillOpacity={column.opacity} />)}
                    {geometry.scale.map((line) => <line key={line.level} x1={geometry.left} x2={W} y1={line.y} y2={line.y} stroke="#fff" strokeOpacity={line.strong ? 0.1 : 0.05} strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
                    <path d={geometry.ideal} fill="none" stroke={SD} strokeOpacity={0.9} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" data-testid="ark-focus-sync-ideal" />
                    <path d={geometry.levels} fill="none" stroke={LIVE} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" data-testid="ark-focus-sync-levels" />
                    {geometry.off.map((piece) => <line key={piece.index} x1={piece.x1} x2={piece.x2} y1={piece.y} y2={piece.y} stroke={WARNING} strokeWidth={3} strokeLinecap="round" vectorEffect="non-scaling-stroke" data-testid="ark-focus-sync-off" />)}
                    <line x1={geometry.nowX} x2={geometry.nowX} y1={0} y2={SYNC_H} stroke="#fff" strokeOpacity={0.55} strokeWidth={1} vectorEffect="non-scaling-stroke" />
                </svg>
                {[1, 9].map((level) => {
                    const line = geometry.scale.find((item) => item.level === level);
                    return line ? <span key={level} aria-hidden="true" className="absolute -translate-x-1/2 -translate-y-1/2 text-[9px] font-bold leading-none text-white/45" style={{left: `${(5 / W) * 100}%`, top: `${(line.y / SYNC_H) * 100}%`}}>{level}</span> : null;
                })}
                {geometry.off.map((piece) => (
                    <span key={piece.index} aria-hidden="true" className="absolute h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{left: `${(piece.cx / W) * 100}%`, top: `${(piece.y / SYNC_H) * 100}%`, backgroundColor: WARNING}} />
                ))}
            </div>
            <div className="mt-1.5 flex items-center gap-2.5 text-[11.5px] leading-4 text-white/45">
                <span>{words.focusDayAgo}</span>
                <span className="ms-auto">{words.dayNow}</span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11.5px] leading-4 text-white/65">
                <Legend color={SD} dashed text={words.syncKind} />
                <Legend color={LIVE} dashed={false} text={words.focusLiveTitle} />
                {sync.off.length > 0 ? <Legend color={WARNING} dashed={false} text={words.syncOff} /> : null}
            </div>
        </div>
    );
}

/**
 * "Its rhythm" for a kind with a cycle: the headline, why and the chart (iOS `ArkFocusLiveRhythm` with a sync). The focus panel's block, and the
 * web card's "Its day" where the server has the cycle (PARITY-GAPS): one component, not two.
 */
export function ArkFocusSyncSection({live, sync, level, isMine, words, locale}: {live: ArkLiveRhythm; sync: ArkRhythmSync; level: number | null; isMine: boolean; words: MatchWords; locale: string}) {
    return (
        <FocusSection title={words.focusRhythm} testId="ark-focus-rhythm">
            <div className="flex flex-col gap-2.5" data-sync="1">
                <ArkFocusSyncSummary sync={sync} level={level} isMine={isMine} words={words} locale={locale} />
                <ArkFocusSyncChart rhythm={live} sync={sync} words={words} locale={locale} />
            </div>
        </FocusSection>
    );
}

export default ArkFocusLiveRhythm;
