"use client";

import {useId} from "react";
import {fillPluralWords} from "@/lib/plural-words";
import {missionAria, missionBar, missionReward, type MissionItem, type MissionKind} from "@/lib/missions-v2";
import type {ArkMissionsWords} from "@/lib/missions-words";
import type {ArkLevelsWords} from "@/lib/card-level-words";

/**
 * The Missions screen's pieces (CLIENT-SPEC 2 and 3): the action icon in a lime-tinted circle, the reward line, the thin progress
 * bar, a mission row and the Next card. Dark canvas, ONE lime accent (the Next card's Go is the only lime-filled button), rows 16
 * radius on white 6 %, 8/16/24 spacing, motion at most 0.35 s and none with Reduce Motion.
 */

export type MissionWords = {missions: ArkMissionsWords; levels: Pick<ArkLevelsWords, "xp" | "done">; locale: string};

/** Icons by action kind (CLIENT-SPEC 4): camera, book, graduation cap, two bubbles, leaf, heart, star, person plus. */
export function MissionIcon({kind, className = "h-4 w-4"}: {kind: MissionKind | null; className?: string}) {
    const common = {viewBox: "0 0 20 20", className, fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true};
    switch (kind) {
        case "capture": return <svg {...common}><path d="M3.5 6.8h2.6l1-1.7h5.8l1 1.7h2.6v8.2H3.5V6.8Z" /><circle cx="10" cy="10.6" r="2.5" /></svg>;
        case "lesson": return <svg {...common}><path d="M10 5.2C8.7 4.2 6.8 3.8 4 3.8v10.4c2.8 0 4.7.4 6 1.4 1.3-1 3.2-1.4 6-1.4V3.8c-2.8 0-4.7.4-6 1.4Z" /><path d="M10 5.2v10.4" /></svg>;
        case "training": return <svg {...common}><path d="M10 3.6 2.8 7.4 10 11.2l7.2-3.8L10 3.6Z" /><path d="M5.4 9.6v3.2c0 .9 2 2 4.6 2s4.6-1.1 4.6-2V9.6" /></svg>;
        case "chat": return <svg {...common}><path d="M3.2 4.6c0-.8.6-1.4 1.4-1.4h6c.8 0 1.4.6 1.4 1.4v4.2c0 .8-.6 1.4-1.4 1.4H7.2l-2.6 2.2v-2.2h0c-.8 0-1.4-.6-1.4-1.4V4.6Z" /><path d="M13.2 7.2h2.2c.8 0 1.4.6 1.4 1.4v4c0 .8-.6 1.4-1.4 1.4v2l-2.4-2H9.8c-.8 0-1.4-.6-1.4-1.4v-.8" /></svg>;
        case "ark": return <svg {...common}><path d="M16.4 3.6C9.4 3.4 4.2 6.4 4.2 11.6c0 2.2 1.4 3.8 3.4 3.8 3.8 0 7.2-3.4 8.8-11.8Z" /><path d="M3.6 16.4c1.6-3.2 3.8-5.4 6.6-7" /></svg>;
        case "ark_tag": return <svg {...common}><path d="M10 16.2S3.4 12.4 3.4 7.9A3.4 3.4 0 0 1 10 6.5a3.4 3.4 0 0 1 6.6 1.4c0 4.5-6.6 8.3-6.6 8.3Z" /></svg>;
        case "card": return <svg {...common}><path d="m10 3.4 1.9 4 4.4.5-3.3 3 .9 4.3-3.9-2.2-3.9 2.2.9-4.3-3.3-3 4.4-.5 1.9-4Z" /></svg>;
        case "invite": return <svg {...common}><circle cx="8" cy="7" r="2.9" /><path d="M2.8 16.4c.4-3 2.4-4.6 5.2-4.6s4.8 1.6 5.2 4.6" /><path d="M15.6 5.6v4.4M13.4 7.8h4.4" /></svg>;
        default: return <svg {...common}><path d="M5 17V3.8" /><path d="M5 4.4h9.2l-1.7 3.1 1.7 3.1H5" /></svg>;
    }
}

function CheckGlyph({className = "h-4 w-4"}: {className?: string}) {
    return <svg viewBox="0 0 20 20" className={className} fill="none" stroke="currentColor" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4.8 10.4 3.4 3.4 7-7.4" /></svg>;
}

/** The lime-tinted circle: 32 on a row, 44 on the Next card. Done: the check instead of the action's icon. */
export function IconCircle({kind, done = false, size = 32}: {kind: MissionKind | null; done?: boolean; size?: 32 | 44}) {
    const big = size === 44;
    return (
        <span className={`grid shrink-0 place-items-center rounded-full bg-primary-400/15 text-primary-300 ${big ? "h-11 w-11" : "h-8 w-8"}`} data-testid="mission-icon" data-done={done ? "1" : "0"}>
            {done ? <CheckGlyph className={big ? "h-6 w-6" : "h-4 w-4"} /> : <MissionIcon kind={kind} className={big ? "h-6 w-6" : "h-4 w-4"} />}
        </span>
    );
}

/** The small Credits coin the app uses next to a Credit amount. */
function CreditsCoin() {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src="/images/gifts/credits.webp" alt="" width={12} height={12} style={{width: 12, height: 12}} className="shrink-0" draggable={false} />;
}

/** "+10 XP" in lime, then, when Credits are paid too, " · +2 Credits" in white 80 % with the coin. A zero is never shown. */
export function RewardLine({item, words}: {item: Pick<MissionItem, "rewardXp" | "rewardCredits">; words: MissionWords}) {
    const reward = missionReward(item);
    if (reward.xp === null && reward.credits === null) return null;
    return (
        <span className="flex flex-wrap items-center gap-x-1.5 text-[13px] font-semibold leading-[18px]" data-testid="mission-reward">
            {reward.xp !== null ? <span className="font-bold text-primary-400">{fillPluralWords(words.levels.xp, {xp: reward.xp}, words.locale)}</span> : null}
            {reward.xp !== null && reward.credits !== null ? <span className="text-white/60" aria-hidden="true">·</span> : null}
            {reward.credits !== null ? (
                <span className="inline-flex items-center gap-1 text-white/80">
                    <CreditsCoin />
                    {fillPluralWords(words.missions.credits, {n: reward.credits}, words.locale)}
                </span>
            ) : null}
        </span>
    );
}

/** The thin bar: lime on white 12 %, 6 on the Next card, 4 on a row. It eases for 0.35 s, not with Reduce Motion. */
export function MissionBar({fraction, label, height = 4}: {fraction: number; label: string; height?: 4 | 6}) {
    return (
        <div className={`overflow-hidden rounded-full bg-white/[0.12] ${height === 6 ? "h-1.5" : "h-1"}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fraction * 100)} aria-label={label} data-testid="mission-bar">
            <div className="h-full rounded-full bg-primary-400 transition-[width] duration-[350ms] ease-out motion-reduce:transition-none" style={{width: `${Math.round(fraction * 100)}%`}} />
        </div>
    );
}

function countText(item: MissionItem, words: MissionWords): string {
    return fillPluralWords(words.missions.ofCount, {n: item.progress, total: item.target}, words.locale);
}

/**
 * One mission of Today / This week / Milestones: a full-width row, 64 high at least, 16 radius, white 6 %. Open: the whole row is
 * the button (the small `Go` capsule is its look, white 12 %, never lime); done: a dimmed title and the check, not a button.
 */
export function MissionRow({item, words, onGo}: {item: MissionItem; words: MissionWords; onGo: (item: MissionItem) => void}) {
    const detailId = useId();
    const bar = missionBar(item);
    const reward = missionReward(item);
    const count = bar.shown ? countText(item, words) : null;
    const aria = missionAria(item, {
        xp: reward.xp !== null ? fillPluralWords(words.levels.xp, {xp: reward.xp}, words.locale) : null,
        credits: reward.credits !== null ? fillPluralWords(words.missions.credits, {n: reward.credits}, words.locale) : null,
        count,
        done: words.levels.done
    });
    const body = (
        <>
            <IconCircle kind={item.action?.kind ?? null} done={item.done} />
            <span className="min-w-0 flex-1">
                <span className={`line-clamp-2 block text-[16px] font-semibold leading-5 ${item.done ? "text-white/60" : "text-white"}`}>{item.title}</span>
                {item.detail ? <span id={detailId} className="mt-0.5 block truncate text-[13px] leading-[18px] text-white/60">{item.detail}</span> : null}
                <span className={`mt-1 flex flex-col gap-1.5 ${item.done ? "opacity-60" : ""}`}>
                    <RewardLine item={item} words={words} />
                    {bar.shown ? (
                        <span className="flex items-center gap-2">
                            <span className="min-w-0 flex-1"><MissionBar fraction={bar.fraction} label={count ?? ""} /></span>
                            <span className="shrink-0 text-[13px] tabular-nums text-white/60">{count}</span>
                        </span>
                    ) : null}
                </span>
            </span>
            {item.done ? null : (
                <span className="inline-flex h-8 shrink-0 items-center rounded-full bg-white/[0.12] px-4 text-[15px] font-semibold leading-none text-white" aria-hidden="true" data-testid="mission-go-look">{words.missions.go}</span>
            )}
        </>
    );
    const look = "flex min-h-16 w-full items-center gap-3 rounded-2xl bg-white/[0.06] p-4 text-left";
    return item.done ? (
        <div role="group" aria-label={aria} className={look} data-testid="mission-row" data-slug={item.slug} data-done="1">{body}</div>
    ) : (
        <button
            type="button"
            onClick={() => onGo(item)}
            aria-label={aria}
            aria-describedby={item.detail ? detailId : undefined}
            className={`${look} transition-colors duration-200 hover:bg-white/[0.1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300 motion-reduce:transition-none`}
            data-testid="mission-row"
            data-slug={item.slug}
            data-done="0"
        >
            {body}
        </button>
    );
}

/** The ONE card on top: the first open mission, with the screen's only lime-filled button. Nothing open: the lime check and a calm line. */
export function NextCard({item, words, onGo}: {item: MissionItem | null; words: MissionWords; onGo: (item: MissionItem) => void}) {
    if (!item) {
        return (
            <div className="rounded-[20px] bg-white/[0.08] p-5" data-testid="mission-next-done">
                <div className="flex items-center gap-4">
                    <IconCircle kind={null} done size={44} />
                    <div className="min-w-0">
                        <p className="line-clamp-2 text-[20px] font-semibold leading-6 text-white">{words.missions.allDone}</p>
                        <p className="mt-1 line-clamp-3 text-[15px] leading-5 text-white/60">{words.missions.allDoneLine}</p>
                    </div>
                </div>
            </div>
        );
    }
    const bar = missionBar(item);
    const count = bar.shown ? countText(item, words) : null;
    return (
        <div className="rounded-[20px] bg-white/[0.08] p-5" data-testid="mission-next" data-slug={item.slug}>
            <div className="flex items-start gap-4">
                <IconCircle kind={item.action?.kind ?? null} size={44} />
                <div className="min-w-0 flex-1">
                    <h2 className="line-clamp-2 text-[20px] font-semibold leading-6 text-white">{item.title}</h2>
                    {item.detail ? <p className="mt-1 line-clamp-2 text-[15px] leading-5 text-white/60">{item.detail}</p> : null}
                </div>
            </div>
            <div className="mt-4 flex flex-col gap-2.5">
                <RewardLine item={item} words={words} />
                {bar.shown ? (
                    <div className="flex items-center gap-3">
                        <div className="min-w-0 flex-1"><MissionBar fraction={bar.fraction} label={count ?? ""} height={6} /></div>
                        <span className="shrink-0 text-[13px] tabular-nums text-white/60">{count}</span>
                    </div>
                ) : null}
            </div>
            <button
                type="button"
                onClick={() => onGo(item)}
                className="mt-5 flex min-h-[52px] w-full items-center justify-center rounded-[14px] bg-primary-400 px-5 text-[17px] font-black leading-none text-black transition-colors duration-200 hover:bg-primary-300 active:bg-primary-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300 motion-reduce:transition-none"
                data-testid="mission-next-go"
            >
                {words.missions.go}
            </button>
        </div>
    );
}
