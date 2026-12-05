/**
 * PC-FEEL item 5 (the owner, 2026-12-03: "if a player is in control of their animal and it loses a heart what happens in
 * their ui"). When the live room ends a session because of what happened to the animal (spec §5.4: `died`,
 * `lying_up`, `caught`, `carried`, `moved`, `dormant`), the page shows a moment, not "Control ended.":
 *
 * - a heart spent (`lying_up`, and the owner's hearts read says it is recovering): "Rusty died (old age). It used a
 *   heart and returns home tomorrow. 2 hearts left." The camera holds on the spot for a beat. Next: Watch the Ark, or
 *   Steer another animal;
 * - its last life (`died`): "Rusty has died for good." Next: Get hearts (only while the server says it can still be
 *   revived), or Capture a new Red Fox;
 * - lying up after a chase it was spared in (`lying_up` with no heart spent), caught, carried, moved, dormant: one plain
 *   line each.
 *
 * The hearts' words are `ark-hearts.ts`'s (`voyage_capture_lives_v1`, `/api/ark/hearts`). English first, like the other
 * control lines. Practice mode loses no hearts (`PRACTICE_NO_HEARTS`). Pure.
 */

import {arkHeartsEscape, type ArkHeartsRules} from "@/lib/ark-hearts-rules";
import {arkHeartsWhen, clampArkHearts, type ArkAnimalHearts, type ArkHeartsWords} from "@/lib/ark-hearts";
import {fillArkWords} from "@/lib/ark-words";

/** What the player can do next. */
export type ControlEndMove =
    | {kind: "watch"; label: string}
    | {kind: "steer_other"; label: string}
    | {kind: "get_hearts"; label: string; href: string}
    | {kind: "capture"; label: string; href: string};

export type ControlEndMoment = {
    /** What happened, in one or two sentences. */
    line: string;
    /** `loss`: a heart spent; `final`: died for good; `plain`: the rest. */
    tone: "loss" | "final" | "plain";
    moves: ControlEndMove[];
    /** The camera stays on the spot for a beat before it lets go (a death, a heart spent, a catch). */
    hold: boolean;
};

/** How long the camera holds on the spot after a death, a heart spent or a catch (ms), before it lets go. */
export const END_HOLD_MS = 2500;

/** The end reasons that are about the animal itself (the others keep their one-line toast, `controlLine`). */
export const ANIMAL_END_REASONS = new Set(["died", "lying_up", "caught", "carried", "moved", "dormant"]);

/** The words (English first; a locale's `ark.controlEnd` can replace any of them). */
export const CONTROL_END_ENGLISH = {
    heartSpent: "{name} died ({cause}). It used a heart and returns home {when}. {left}.",
    heartSpentEscape: "{name} {survived}. It used a heart and returns home {when}. {left}.",
    causeOld: "old age",
    causeStarved: "starved",
    causeSwatted: "swatted",
    causeEaten: "caught by a predator",
    causeHome: "lost its home",
    survivedEaten: "was caught but got away, wounded",
    survivedStarved: "was found weak and taken into the town's care",
    survivedSwatted: "was swatted but got away, hurt",
    survivedHome: "lost its home to logging",
    survivedOld: "grew old",
    leftOne: "1 heart left",
    leftOther: "{n} hearts left",
    leftNone: "No hearts left",
    final: "{name} has died for good.",
    lyingUp: "{name} is lying up to recover. It can be steered again once it is back.",
    caught: "{name} was caught by a predator.",
    carried: "{name} is being carried. Control ended.",
    moved: "{name} was moved to a new home. Control ended.",
    dormant: "{name} has gone dormant. Control ended.",
    watch: "Watch the Ark",
    steerOther: "Steer another animal",
    getHearts: "Get hearts",
    capture: "Capture a new {species}",
    practiceCaught: "The {hunter} caught {name} (practice: no heart is lost)"
} as const;

export type ControlEndWords = {[K in keyof typeof CONTROL_END_ENGLISH]: string};

/** Where "Capture a new …" and "Get hearts" go (the app's own pages). */
export const CAPTURE_HREF = "/app/capture";
export const HEARTS_HREF = "/app/credits";

/** Practice's line when a predator reaches the steered animal: nothing is lost (practice records nothing). */
export function practiceCaughtLine(hunter: string, name: string, words: ControlEndWords = CONTROL_END_ENGLISH): string {
    return fillArkWords(words.practiceCaught, {hunter, name});
}

export type ControlEndFacts = {
    /** The animal's own name ("Rusty"), else its species' ("Red Fox"). */
    name: string;
    species: string;
    /** The owner's hearts read for it after the end (re-read at once), or null (hearts off, not read, gone from it). */
    hearts: ArkAnimalHearts | null;
    rules?: ArkHeartsRules | null;
    /** Its hearts' words (`arkHeartsWords`): the return time's. */
    heartsWords: ArkHeartsWords;
    now: number;
    locale?: string;
    /** The server says a final death can still be undone with hearts (no such path today: false unless it says so). */
    revivable?: boolean;
    words?: ControlEndWords;
};

function heartsLeft(n: number, w: ControlEndWords, locale: string): string {
    const left = clampArkHearts(n);
    if (left <= 0) return w.leftNone;
    if (left === 1) return w.leftOne;
    return fillArkWords(w.leftOther, {n: left.toLocaleString(locale)});
}

/**
 * The moment for an ended session, or null when the reason is not about the animal (the page keeps `controlLine`'s
 * toast: time up, a dropped connection, the page hidden).
 */
export function controlEndMoment(reason: string | null | undefined, f: ControlEndFacts): ControlEndMoment | null {
    if (!reason || !ANIMAL_END_REASONS.has(reason)) return null;
    const w = f.words ?? CONTROL_END_ENGLISH;
    const locale = f.locale ?? "en";
    const name = f.name;
    const after: ControlEndMove[] = [
        {kind: "watch", label: w.watch},
        {kind: "steer_other", label: w.steerOther}
    ];
    const plain = (line: string, hold = false): ControlEndMoment => ({line: fillArkWords(line, {name}), tone: "plain", moves: after, hold});
    const recovering = f.hearts?.status === "recovering" ? f.hearts : null;
    // A heart spent: it died (or, with hearts as survived attacks, it survived) and is away till it returns.
    if (recovering && (reason === "lying_up" || reason === "died" || reason === "caught")) {
        const when = recovering.returnsAt ? arkHeartsWhen(recovering.returnsAt, f.now, f.heartsWords, locale) : f.heartsWords.whenTomorrow;
        const left = heartsLeft(recovering.hearts, w, locale);
        const cause = recovering.cause;
        const line = arkHeartsEscape(f.rules ?? null)
            ? fillArkWords(w.heartSpentEscape, {name, when, left, survived: cause === "starved" ? w.survivedStarved : cause === "swatted" ? w.survivedSwatted : cause === "deforested" ? w.survivedHome : cause === "died_old" ? w.survivedOld : w.survivedEaten})
            : fillArkWords(w.heartSpent, {name, when, left, cause: cause === "died_old" ? w.causeOld : cause === "starved" ? w.causeStarved : cause === "swatted" ? w.causeSwatted : cause === "deforested" ? w.causeHome : w.causeEaten});
        return {line, tone: "loss", moves: after, hold: true};
    }
    if (reason === "died") {
        const moves: ControlEndMove[] = [];
        if (f.revivable) moves.push({kind: "get_hearts", label: w.getHearts, href: HEARTS_HREF});
        moves.push({kind: "capture", label: fillArkWords(w.capture, {species: f.species}), href: CAPTURE_HREF});
        return {line: fillArkWords(w.final, {name}), tone: "final", moves, hold: true};
    }
    if (reason === "lying_up") return plain(w.lyingUp, true);
    if (reason === "caught") return plain(w.caught, true);
    if (reason === "carried") return plain(w.carried);
    if (reason === "moved") return plain(w.moved);
    return plain(w.dormant);
}
