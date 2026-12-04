/**
 * Goats and ibex jump ledge to ledge (lane SURFACES, resume14 item 2.6; PC-FEEL resume8 item 6, owner 12-03: "they
 * auto-jump ledge to ledge up and down steep rock and cliffs that block other animals, within their real jump range";
 * item 17: wild ones too). One rule for the steered mover (here: the page's live mover and practice) and the wild
 * schedule (`ark-scene/wild-ledges.ts`), each jump its kind's own arc (`jump.ts` jumpOf), so the server's check is the
 * one every jump has (`validate.ts`, `jumpBounds`). Pure: the core's terrain and mover only.
 *
 * Who: the goats and ibex (Capra, the domestic breeds as well; Oreamnos, the mountain goat; Rupicapra, the chamois; the
 * tahrs, gorals and serows: their names) and the wild sheep that live on cliffs (their behaviour profile's roost
 * `cliff`: bighorn, Dall, Barbary sheep). They walk slopes as steep as a climber does (`species.ts` CLIMBER_SLOPE, 56°:
 * the Alpine ibex "has been observed scaling the 57-degree slopes of the Cingino Dam", en.wikipedia.org/wiki/Alpine_ibex).
 *
 * How far: its own jump (`jump.ts`: the mountain goat's measured bound, "can jump nearly 12 feet in a single bound",
 * National Geographic; the rest by the body-plan rule, no measured figure found). Up: onto ground or a rock's top its
 * arc lands on, higher than it was. Down: onto ground below a face too steep to walk back up, no further down than its
 * jump's height.
 */

import {jumpArc, jumpOf} from "@/ark-control/jump";
import {stepLimits} from "@/ark-control/rules";
import {standingCell} from "@/ark-control/terrain";
import {stepMover, type ControlInput, type MoveContext, type MoverState} from "@/ark-control/movement";
import {ledgeJumper} from "@/ark-control/ledge-kinds";

export {ledgeJumper};

/** It lands at least this much higher (or lower) than it took off (m): a ledge, not the slope it was on. */
export const LEDGE_MIN_RISE = 0.15;
/** And at least this far on along its way (m). */
const LEDGE_MIN_ALONG = 0.3;
/** The ground ahead is read every this many metres for a face. */
const FACE_READ = 0.05;
/** The longest a tried jump is stepped (s at 60 Hz: 4 s). */
const TRY_STEPS = 240;

export type LedgeCall = {input: ControlInput; say: string | null};

/**
 * A steered goat on its feet pushed at a face too steep to walk up (the mover's `steep`, or a rock it can't step onto),
 * or over one too steep to walk back up (`oneWayDrop`): the jump Space would start, stepped ahead through the core, and
 * taken when it comes down on a ledge (higher, or lower within its jump's height) on along its way. Anything else: the
 * input as it was.
 */
export function ledgeAhead(s: MoverState, input: ControlInput, ctx: MoveContext): LedgeCall {
    const none: LedgeCall = {input, say: null};
    const a = ctx.a;
    if (!ledgeJumper(a.slug) || input.jump || s.mode !== "ground" || s.leaping || input.amount < 0.3 || s.t < (s.leapReady ?? 0) || ctx.sig?.noRun) return none;
    const j = jumpOf(a);
    if (!j) return none;
    const len = Math.hypot(input.dirX, input.dirZ);
    if (len < 1e-6) return none;
    const ux = input.dirX / len;
    const uz = input.dirZ / len;
    // (Facing the way it goes: not sideways along the face.)
    if (Math.cos(Math.atan2(ux, uz) - s.yaw) < 0.7) return none;
    // A face too steep to walk up (or back up) just ahead: within the best take-off, half its leap and its body ahead.
    const arc = jumpArc(j, s.speed, Math.max(a.run, a.walk));
    const limit = stepLimits(a, ctx.facts.zone).up;
    const look = arc.length * 0.5 + Math.max(a.radius, 0.1);
    // (On its feet where it stands: the ground or a rock's top, not held on a rock's face, where a jump would start inside it.)
    if (Math.abs(s.y - standingCell(ctx.terrain, s.x, s.z, "ground", s.y).ground) > 0.15) return none;
    // (The ground ahead as it would stand on it: a rock's or a landform's top at its height, so off the edge of one is a drop.)
    const groundAt = (d: number) => standingCell(ctx.terrain, s.x + ux * d, s.z + uz * d, "ground", s.y).ground;
    let up = false;
    let down = false;
    let prev = groundAt(0);
    for (let d = FACE_READ; d <= look + 1e-9 && !up && !down; d += FACE_READ) {
        const y = groundAt(d);
        if ((y - prev) / FACE_READ > limit) up = true;
        else if ((prev - y) / FACE_READ > limit) down = true;
        prev = y;
    }
    // (Or a rock it can't step onto right in front of it: the core's step says so.)
    const dt = 1 / 60;
    if (!up && !down) up = stepMover(s, input, dt, ctx).blocked === "terrain";
    if (!up && !down) return none;
    let t = s;
    for (let i = 0; i < TRY_STEPS; i++) {
        const next = stepMover(t, i === 0 ? {...input, jump: true} : input, dt, ctx);
        if (i === 0 && !next.leaping) return none;
        // (At the foot of the face its arc runs into it at once: it needs a step back to take off.)
        if (next.blocked && next.leaping) return i === 0 && up ? {input, say: "Back off a step to jump up"} : none;
        t = next;
        if (!t.leaping && i > 0) break;
    }
    if (t.leaping || t.mode !== "ground") return none;
    const along = (t.x - s.x) * ux + (t.z - s.z) * uz;
    const rise = t.y - s.y;
    if (along < LEDGE_MIN_ALONG) return none;
    // (Onto a ledge it can stand and walk on, not part way up a face: the ground where it lands no steeper than it walks.)
    const landed = Math.abs(ctx.terrain.height(t.x + ux * 0.1, t.z + uz * 0.1) - ctx.terrain.height(t.x - ux * 0.1, t.z - uz * 0.1)) / 0.2;
    if (landed > limit) return none;
    if (up && rise >= LEDGE_MIN_RISE) return {input: {...input, jump: true}, say: "Up onto the ledge"};
    if (down && rise <= -LEDGE_MIN_RISE && -rise <= jumpArc(j, a.run, a.run).height) return {input: {...input, jump: true}, say: "Down to the ledge"};
    return none;
}
