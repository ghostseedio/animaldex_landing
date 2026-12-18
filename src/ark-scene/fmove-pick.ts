/**
 * ANIM-PORT: which of a species' F-move clips (the Roblox game's authored attack moves, `fmove-clips.ts`) a scene beat
 * plays, and when. Pure and small (the scene imports it statically; the loader comes with its own dynamic import).
 *
 * Behind a scene switch, OFF by default: `globalThis.__arkFmoves = true` or `?fmoves=1` on the page or the harness.
 * Off, the scene never loads the overlay and every clip choice is today's.
 *
 * The beats (each clip's `kinds` in `fmove-clips.json` say which it can play, from its F-move row's own verb):
 *   strike   a strike at a catch or another: a hunt's or an ambush's strike, a bite, a bear's maul in bursts, the
 *            recipes' strike;
 *   swipe    the recipes' paw swipe (a bear fishing);
 *   contest  a fight with a rival: a court's or a recipe's fight, butt or clash;
 *   box      the recipes' box (standing, striking with the forelegs);
 *   rear     the recipes' rear;
 *   threat   warning a threat off: the reactive layer's threat display (a goose guarding its water, an elephant's
 *            charge ending in a stand), a parent's drive-off where no drive-off clip of its own plays;
 *   hold     a crocodilian's roll with its catch (the meal's drag_roll): its death roll in step with the roll.
 * A travelling beat (played by the distance covered) keeps its gait; only a strike lunges on its F-move.
 */

export type FmoveKind = "strike" | "swipe" | "contest" | "box" | "rear" | "threat" | "hold";
export const FMOVE_KINDS: readonly FmoveKind[] = ["strike", "swipe", "contest", "box", "rear", "threat", "hold"];

/** How a beat plays its clip: once from its start, again and again with a rest between, or in step with a roll. */
export type FmovePlay = "once" | "repeat" | "sync";

/** A recipe or act state's beat (the states of `ARK_RECIPE_STATES` that are an attack or a contest). */
const STATE_KINDS: Readonly<Record<string, FmoveKind>> = {
    strike: "strike",
    swipe: "swipe",
    fight: "contest",
    butt: "contest",
    clash: "contest",
    box: "box",
    rear: "rear"
};
const PLAY: Readonly<Record<FmoveKind, FmovePlay>> = {strike: "once", swipe: "once", contest: "repeat", box: "repeat", rear: "once", threat: "repeat", hold: "sync"};
/** A repeated move rests this share of its own length (its last frame, the rest pose) before it goes again. */
export const FMOVE_REST = 0.6;
/** How long a pick holds before another of the species' moves for the same beat may be chosen (s of the shared clock). */
export const FMOVE_SLOT_SECONDS = 6;
/** The hold plays while the act's roll is this far (rad) from its start and its end; nearer, the act's own roll as today. */
export const FMOVE_ROLL_EDGE = 0.3;

/**
 * The scene switch. On by default (the owner, 2026-12-19: the Roblox game's attack moves are on the web Ark; `fmove-clips.json` is
 * published); `?fmoves=0` turns it off, and `__arkFmoves` (true or false) wins over the address.
 */
export function arkFmovesOn(): boolean {
    const g = globalThis as {__arkFmoves?: boolean; location?: {search?: string}};
    if (g.__arkFmoves === true) return true;
    if (g.__arkFmoves === false) return false;
    try {
        return new URLSearchParams(g.location?.search ?? "").get("fmoves") !== "0";
    } catch {
        return true;
    }
}

export type FmoveBeatInput = {
    /** In the air: never (the F-moves are made on the ground). */
    flying: boolean;
    /** A court's, a recipe's or an act's state now (the first that is set, as the rig chooser reads them). */
    state: string | null | undefined;
    /** The reactive layer's action, when no reaction clip of its own plays. */
    reactive: string | null | undefined;
    /** The act's roll (rad) when it is a hunter holding its catch (a meal's subdue), else null. */
    holdRoll: number | null | undefined;
    /** The meal's drag_roll's whole turn count (`meal-acts.ts` DRAG_ROLL_TURNS). */
    rollTurns: number;
    /** The chooser plays its clip by the distance covered (travelling). */
    travelling: boolean;
};

/** The beat this frame (its kind and how it plays), or null: today's clip. */
export function fmoveBeat(input: FmoveBeatInput): {kind: FmoveKind; play: FmovePlay} | null {
    if (input.flying) return null;
    const roll = input.holdRoll;
    if (roll != null && Math.abs(roll) > FMOVE_ROLL_EDGE && Math.abs(roll) < input.rollTurns * 2 * Math.PI - FMOVE_ROLL_EDGE) return {kind: "hold", play: "sync"};
    const state = input.state ?? null;
    const byState = state ? STATE_KINDS[state] ?? (state.startsWith("drive_") ? "threat" : undefined) : undefined;
    const kind = byState ?? (input.reactive === "threat_display" ? "threat" : undefined);
    if (!kind) return null;
    if (input.travelling && kind !== "strike") return null;
    return {kind, play: PLAY[kind]};
}

export type FmoveUse = {name: string; seconds: number; loop: boolean; kinds: readonly FmoveKind[]};

/**
 * The move for a beat: the one playing while it still plays (its rest included), else one of the species' moves for
 * the beat by the animal's own seed and the shared clock's slot (every viewer sees the same).
 */
export function fmovePick(uses: readonly FmoveUse[], kind: FmoveKind, now: {name: string; phase: number}, seed: number, clock: number): FmoveUse | null {
    const fit = uses.filter((use) => use.kinds.includes(kind));
    if (!fit.length) return null;
    const playing = fit.find((use) => use.name === now.name);
    if (playing && (playing.loop || now.phase < 1 + FMOVE_REST)) return playing;
    const slot = Math.floor(clock / FMOVE_SLOT_SECONDS);
    const k = Math.floor(((seed % 1) + 1) % 1 * fit.length + slot) % fit.length;
    return fit[k];
}

/**
 * A death roll's phase in step with the act's roll. The clip turns the body one whole turn about its hips, its back
 * going to the animal's left (+x) first: the instance's roll (Euler YXZ, about +z) the other way round, so the phase is
 * minus the roll in turns. The scene takes the act's roll off the instance while the clip plays it.
 */
export function fmoveRollPhase(roll: number): number {
    const turns = -roll / (2 * Math.PI);
    return ((turns % 1) + 1) % 1;
}
