/**
 * PC-FEEL item 6 (the owner, 2026-12-02: "when animal gets to a hurdle like a fallen log, it auto jumps over it"): the
 * live version of practice's hurdle (`ark-practice/room.ts` hurdle). Walking or running into a log, a low rock, a fence or
 * a hay bale its kind can clear, the mover jumps without Space: the same jump Space makes (`movement.ts` input.jump, its
 * kind's own arc from `jump.ts`), so the server's check (`validate.ts`, `jumpBounds`) is the one it always was. The
 * jump is tried ahead first through the core's own step (`stepMover` on the island's cells and solids) and taken only
 * when it comes down beyond the hurdle; one it can't clear it does not try (it slides along it as before, round it), and
 * `say` tells the HUD why.
 *
 * Pure: the core's terrain and mover only (no scene, no DOM), so the page and a test run the same call.
 */

import {jumpArc, jumpOf} from "@/ark-control/jump";
import {stepMover, type ControlInput, type MoveContext, type MoverState} from "@/ark-control/movement";
import {bodyMeetsSolid, solidDistance, type Solid} from "@/ark-control/solids";

export type HurdleCall = {
    /** The input to step with: `jump` set when it jumps the hurdle now. */
    input: ControlInput;
    /** What is in its way just ahead, or null. */
    solid: Solid | null;
    /** The HUD's word on it ("Over the log", "Too high to jump: going round the log"), or null. */
    say: string | null;
};

/** The solids it goes round, never over (a wall, a trunk, a cliff). */
const ROUND: ReadonlySet<Solid["kind"]> = new Set<Solid["kind"]>(["building", "trunk", "cliff"]);
/** The longest a tried jump is stepped (s at 60 Hz: 4 s). */
const TRY_STEPS = 240;

export function hurdleName(kind: Solid["kind"]): string {
    return kind === "log" ? "log" : kind === "fence" ? "fence" : kind === "rock" ? "rock" : kind === "trunk" ? "tree" : kind === "building" ? "wall" : kind === "shrub" ? "bush" : kind === "hay" ? "hay bale" : kind === "post" ? "post" : kind === "cliff" ? "cliff" : "obstacle";
}

/**
 * The hurdle ahead of a mover on foot being steered (`input` its steering this frame, before `stepMover`), and whether
 * it jumps it now. Anything else (Space already pressed, in the air, a jump's cooldown, nothing in the way): the input
 * as it was.
 */
export function hurdleAhead(s: MoverState, input: ControlInput, ctx: MoveContext): HurdleCall {
    const none: HurdleCall = {input, solid: null, say: null};
    const solids = ctx.terrain.solids;
    if (!solids || input.jump || s.mode !== "ground" || s.leaping || input.amount < 0.3) return none;
    const len = Math.hypot(input.dirX, input.dirZ);
    if (len < 1e-6) return none;
    const ux = input.dirX / len;
    const uz = input.dirZ / len;
    const a = ctx.a;
    const r = Math.max(0.02, Math.min(a.radius, 1.5));
    const ground = ctx.terrain.height(s.x, s.z);
    const j = jumpOf(a);
    const arc = j ? jumpArc(j, s.speed, Math.max(a.run, a.walk)) : null;
    // (Near: what it is about to walk into; for a jump it looks as far as the best take-off, half its leap ahead.)
    const near = Math.max(0.12, s.speed * 0.3) + r * 0.5;
    const look = near + (arc ? arc.length * 0.5 : 0);
    const stride = Math.max(r * 0.5, 0.02);
    let hit: Solid | null = null;
    let at = 0;
    for (let t = 0; t <= look && !hit; t += stride) {
        const px = s.x + ux * t;
        const pz = s.z + uz * t;
        for (const c of solids.near(px, pz, r)) {
            // (A fence's gaps it slips through, a pond it wades: not hurdles; nor what is under its feet or over its head.)
            if (c.kind === "pond" || !bodyMeetsSolid(c, r) || solidDistance(c, px, pz) >= r || c.y1 - ground < 0.04 || c.y0 > ground + a.height) continue;
            // (What it stands in now (a bush it is in): not ahead of it.)
            if (solidDistance(c, s.x, s.z) < r) continue;
            hit = c;
            at = t;
            break;
        }
    }
    if (!hit) return none;
    const name = hurdleName(hit.kind);
    const top = hit.y1 - ground;
    const say = (text: string): HurdleCall => ({input, solid: hit, say: at > near ? null : text});
    // (A climber walks into a tree and up it, `stepMover`'s walk-in climb (owner 12-03): no word of going round.)
    if (hit.kind === "trunk" && a.canClimb) return {input, solid: hit, say: null};
    if (ROUND.has(hit.kind)) return say(`Going round the ${name}`);
    if (!arc) return say(`It can't jump: going round the ${name}`);
    if (s.t < (s.leapReady ?? 0)) return {input, solid: hit, say: null};
    // Where it is inside the hurdle the way it goes (from its middle now, m).
    let e0 = -1;
    let e1 = -1;
    for (let t = 0; t < look + r + arc.length + 1; t += Math.min(stride, 0.05)) {
        const inside = solidDistance(hit, s.x + ux * t, s.z + uz * t) < 0;
        if (inside && e0 < 0) e0 = t;
        if (inside) e1 = t;
        else if (e0 >= 0) break;
    }
    // (It passes by the side of it, only grazing it: the slide's.)
    if (e0 < 0) return {input, solid: hit, say: null};
    if (top > arc.height + a.height / 3 + 0.05) return say(`Too high to jump: going round the ${name}`);
    const tried = tryLeap(s, input, ctx, ux, uz, e1 + r);
    if (tried === "clears") return {input: {...input, jump: true}, solid: hit, say: `Over the ${name}`};
    // (Not from here: nearer it may (a jump's best take-off is close in); at it, it can't.)
    if (e0 - r > 0.08) return {input, solid: hit, say: null};
    return say(tried === "short" ? `Too wide to jump: going round the ${name}` : `Too high to jump: going round the ${name}`);
}

/**
 * The jump Space would start now, stepped ahead through the core (nothing is changed): "clears" when it comes down with
 * its middle `past` m on along (ux, uz); "short" when it comes down before that; "stopped" when the hurdle held it.
 */
export function tryLeap(from: MoverState, input: ControlInput, ctx: MoveContext, ux: number, uz: number, past: number): "clears" | "short" | "stopped" {
    let s = from;
    const dt = 1 / 60;
    for (let i = 0; i < TRY_STEPS; i++) {
        const next = stepMover(s, i === 0 ? {...input, jump: true} : input, dt, ctx);
        if (i === 0 && !next.leaping) return "stopped";
        if (next.blocked && next.leaping) return "stopped";
        s = next;
        if (!s.leaping && i > 0) break;
    }
    return (s.x - from.x) * ux + (s.z - from.z) * uz >= past ? "clears" : "short";
}
