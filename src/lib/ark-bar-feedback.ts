/**
 * BAR FEEDBACK (the owner via coordinator 70, 12-05: "little UI things for kills, mating, feeding, etc. whenever their
 * progress bars increase or decrease"): a small tag rising from an animal for a moment, an icon and the change ("+12"
 * on the bowl for a meal, "−8" on the heart for a wound, "+" on the bolt for rest), a drop for a kill, two hearts for a
 * mating. Driven by the bars themselves (the same values the card and the steering HUD draw), never a guess: this file
 * turns a run of bar samples into the changes worth a tag, and keeps them few.
 *
 * - Each bar's change is counted from where its run began (its trough for a rise, its crest for a drop) and told once
 *   the run is over (no change for `QUIET_S`), or at once past `CAP` points: a jump of many samples is one "+18", not
 *   eighteen "+1"s. While the bar itself says it is eating (fed) or asleep (energy), its run stays open however slowly
 *   it moves (the schedule's 80 s steps), and is told when that ends: a meal is one "+18" at its end, a rest one "+30"
 *   on waking.
 * - The slow, expected drains are never told: how fed it is and its energy fall all day (hunger and waking), its life
 *   left only ever falls. Their rises are (a meal, a rest); health both ways (a wound, healing).
 * - Below a bar's `MIN` points nothing is told (the bars' own rounding and the schedule's small steps).
 * - Pure: the scene, the practice panel and the live steering HUD each feed their own samples in.
 */

import type {ArkStatusBars} from "@/lib/ark-animal-status";

/** The bars a tag can be about, and the two moments that have no bar of their own (told with an icon only). */
export type ArkBarTagKind = "fed" | "health" | "energy" | "kill" | "mate";
/** One change: which, and by how many points (a whole number, signed; null for a moment with no bar). */
export type ArkBarTag = {kind: ArkBarTagKind; delta: number | null};

type Watched = "fed" | "health" | "energy";
/** Which way each bar's change is told: a rise only (its fall is the day's slow drain), or both. */
const TOLD: Record<Watched, {up: boolean; down: boolean}> = {
    fed: {up: true, down: false},
    energy: {up: true, down: false},
    health: {up: true, down: true}
};
/** Smaller changes than this (points of 100) are never told. */
export const ARK_BAR_TAG_MIN: Record<Watched, number> = {fed: 3, health: 3, energy: 5};
/** A run this big is told at once, and counting starts again from there. */
export const ARK_BAR_TAG_CAP = 25;
/** A run is over when its bar has not moved its way for this long (seconds). */
export const ARK_BAR_TAG_QUIET_S = 2.5;
const EPS = 0.002;

type Run = {from: number; to: number; dir: 1 | -1 | 0; movedAt: number; held: boolean};
/** The states that hold a bar's run open (its meal, its sleep). */
const HELD: Partial<Record<Watched, string>> = {fed: "eating", energy: "asleep"};

/** One animal's bars over time: `sample` each time they are worked out; what it returns is what to show now. */
export class ArkBarWatch {
    private runs = new Map<Watched, Run>();

    /** Forget everything (another animal, or its bars went away). */
    reset() {
        this.runs.clear();
    }

    /**
     * Its bars now (null: none known; nothing is told and the runs start again when they come back) at `now` seconds.
     * Returns the changes whose runs are over, in the bars' order.
     */
    sample(bars: Pick<ArkStatusBars, Watched> | null, now: number): ArkBarTag[] {
        const tags: ArkBarTag[] = [];
        for (const key of ["fed", "health", "energy"] as const) {
            const bar = bars?.[key];
            const value = bar?.value;
            if (typeof value !== "number" || !Number.isFinite(value)) {
                this.runs.delete(key);
                continue;
            }
            const held = HELD[key] !== undefined && bar?.state === HELD[key];
            const run = this.runs.get(key);
            if (!run) {
                this.runs.set(key, {from: value, to: value, dir: 0, movedAt: now, held});
                continue;
            }
            if (run.held && !held) {
                // Its meal or its sleep is over: what it came to, then a new run from here.
                if (value > run.to + EPS) run.to = value;
                const told = this.told(key, run);
                if (told) tags.push(told);
                this.runs.set(key, {from: value, to: value, dir: 0, movedAt: now, held: false});
                continue;
            }
            if (held && !run.held) {
                // A meal or a sleep begins: its run counts from here.
                this.runs.set(key, {from: run.to, to: value, dir: value > run.to + EPS ? 1 : 0, movedAt: now, held: true});
                continue;
            }
            const step = value - run.to;
            const dir: 1 | -1 | 0 = step > EPS ? 1 : step < -EPS ? -1 : 0;
            if (dir !== 0 && run.dir !== 0 && dir !== run.dir) {
                // It turned: what the run came to is told (if worth it), and a new run starts where it turned.
                const told = this.told(key, run);
                if (told) tags.push(told);
                this.runs.set(key, {from: run.to, to: value, dir, movedAt: now, held});
                continue;
            }
            if (dir !== 0) {
                run.to = value;
                run.dir = dir;
                run.movedAt = now;
            }
            const size = Math.abs(run.to - run.from) * 100;
            if (!held && run.dir !== 0 && (size >= ARK_BAR_TAG_CAP || now - run.movedAt >= ARK_BAR_TAG_QUIET_S)) {
                const told = this.told(key, run);
                if (told) tags.push(told);
                this.runs.set(key, {from: run.to, to: run.to, dir: 0, movedAt: now, held});
            }
        }
        return tags;
    }

    private told(key: Watched, run: Run): ArkBarTag | null {
        const delta = Math.round((run.to - run.from) * 100);
        if (Math.abs(delta) < ARK_BAR_TAG_MIN[key]) return null;
        if (delta > 0 ? !TOLD[key].up : !TOLD[key].down) return null;
        return {kind: key, delta};
    }
}

/** Several changes that fire together are one tag: at most one per kind, deltas of a kind added, in a fixed order. */
const ORDER: readonly ArkBarTagKind[] = ["kill", "mate", "fed", "health", "energy"];
export function arkMergeBarTags(...lists: ReadonlyArray<readonly ArkBarTag[]>): ArkBarTag[] {
    const by = new Map<ArkBarTagKind, ArkBarTag>();
    for (const list of lists)
        for (const tag of list) {
            const had = by.get(tag.kind);
            by.set(tag.kind, had ? {kind: tag.kind, delta: had.delta === null && tag.delta === null ? null : (had.delta ?? 0) + (tag.delta ?? 0)} : tag);
        }
    return ORDER.flatMap((kind) => {
        const tag = by.get(kind);
        return tag && !(tag.delta === 0) ? [tag] : [];
    });
}

/** A delta in the reader's numerals with its sign ("+12", "−8"; a true minus sign); "+" alone for a rise of no number. */
export function arkBarTagDelta(tag: ArkBarTag, locale: string): string {
    if (tag.delta === null) return "";
    let text: string;
    try {
        text = new Intl.NumberFormat(locale, {signDisplay: "always", maximumFractionDigits: 0}).format(tag.delta);
    } catch {
        text = `${tag.delta > 0 ? "+" : ""}${tag.delta}`;
    }
    return text.replace("-", "−");
}

/** Which bar a tag pulses (the card's and the HUD's row of the same name); none for a moment with no bar. */
export function arkBarTagBar(kind: ArkBarTagKind): Watched | null {
    return kind === "fed" || kind === "health" || kind === "energy" ? kind : null;
}

/** Its colour: the bar's own good / bad, so a pulse and its tag agree. */
export function arkBarTagTone(tag: ArkBarTag): "good" | "bad" | "mate" | "kill" {
    if (tag.kind === "kill") return "kill";
    if (tag.kind === "mate") return "mate";
    return (tag.delta ?? 1) < 0 ? "bad" : "good";
}

/**
 * Who may show a tag now: the selected and the steered animals always; any other only within `near` metres of the
 * camera, the nearest first, at most `max` of them showing at once (counting those already up).
 */
export const ARK_BAR_TAG_NEAR_M = 20;
export const ARK_BAR_TAG_MAX_OTHERS = 3;
export function arkBarTagAllowed(input: {id: string; selected: string | null; steered: string | null; distance: number; othersShowing: number}): boolean {
    if (input.id === input.selected || input.id === input.steered) return true;
    if (!(input.distance <= ARK_BAR_TAG_NEAR_M)) return false;
    return input.othersShowing < ARK_BAR_TAG_MAX_OTHERS;
}
