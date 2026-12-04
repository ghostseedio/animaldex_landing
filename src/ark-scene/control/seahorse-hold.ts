/**
 * SEAHORSE (the owner, 12-05): the page's "Hold on" for a steered seahorse (`seahorse.ts`). F swims it to the nearest
 * upright stem in reach (seagrass, kelp, a sea fan, a branching coral, a tube sponge, an anemone), else down onto the bed,
 * and it holds on there with its tail; left alone a couple of seconds by one, it takes hold by itself. Any push or E/Q
 * lets go (the mover's `finishSwim`). Input only: the hold itself is the mover state's `hold`, which the server sees as a
 * still swimmer (clip `perch`, speed 0), checked as any.
 */
import type {ControlInput, MoverState} from "@/ark-control/movement";
import {faceFrom, holdTrySeconds, HOLDFAST_KINDS, AUTO_HOLD_M, AUTO_HOLD_S, HOLD_WORDS, holdfastTarget, holdSteer, HOLD_LOOK_M, type Holdfast, type HoldTarget} from "@/ark-control/seahorse";

export type HoldStep = {
    /** The input to move it by this frame (the player's, or the steering onto its hold). */
    input: ControlInput;
    /** Set: it is there; the mover holds it on from here. */
    take: {x: number; y: number; z: number; on: "stem" | "bed"; face: number | null} | null;
    /** The HUD's line, or null. */
    word: string | null;
};

function pushed(i: ControlInput): boolean {
    return i.amount > 0.05 || Math.abs(i.vertical) > 0.05 || i.takeoff || i.dive || Boolean(i.jump);
}

export class SeahorseHold {
    private aim: HoldTarget | null = null;
    private aimUntil = 0;
    private idle = 0;
    private noneUntil = 0;

    constructor(
        private readonly D: number,
        /** Its holds near (x, z) within r, in the mover's frame. */
        private readonly near: (x: number, z: number, r: number) => readonly Holdfast[],
        /** The bed's height under (x, z). */
        private readonly bed: (x: number, z: number) => number
    ) {}

    /** Swimming to a hold now. */
    aiming(): HoldTarget | null {
        return this.aim;
    }

    step(s: MoverState, given: ControlInput, dt: number): HoldStep {
        if (s.mode !== "swim") {
            this.aim = null;
            this.idle = 0;
            return {input: given, take: null, word: null};
        }
        const held = Boolean(s.hold);
        if (given.climb && !held) {
            this.aim = holdfastTarget(this.near(s.x, s.z, HOLD_LOOK_M), s, this.D, this.bed(s.x, s.z));
            // (It gives up after the time the way there needs, and some: a stem it can't get to, a wall in the way.)
            if (this.aim) this.aimUntil = s.t + holdTrySeconds(s, this.aim, this.D);
            else this.noneUntil = s.t + 1.5;
        } else if (this.aim && pushed(given)) this.aim = null;
        if (this.aim && s.t > this.aimUntil) this.aim = null;
        // (Left alone off its hold, by a stem or just over the bed: it takes hold by itself.)
        this.idle = held || pushed(given) || this.aim ? 0 : this.idle + dt;
        if (!this.aim && !held && this.idle >= AUTO_HOLD_S) {
            const t = holdfastTarget(this.near(s.x, s.z, AUTO_HOLD_M + this.D), s, this.D, this.bed(s.x, s.z));
            if (t && Math.hypot(t.x - s.x, (t.y - s.y) * 1.5, t.z - s.z) <= AUTO_HOLD_M) {
                this.aim = t;
                this.aimUntil = s.t + holdTrySeconds(s, t, this.D);
            }
            this.idle = 0;
        }
        if (this.aim) {
            const steer = holdSteer(s, this.aim, this.D);
            if (!steer) {
                const take = {x: s.x, y: s.y, z: s.z, on: this.aim.on, face: faceFrom(s, this.aim)};
                this.aim = null;
                return {input: {...given, climb: false, amount: 0, vertical: 0}, take, word: HOLD_WORDS.holding};
            }
            return {input: {...given, climb: false, ...steer, run: false, sprint: false}, take: null, word: HOLD_WORDS.aim};
        }
        if (held) return {input: {...given, climb: false}, take: null, word: pushed(given) ? null : HOLD_WORDS.holding};
        return {input: {...given, climb: false}, take: null, word: s.t < this.noneUntil ? HOLD_WORDS.none : null};
    }
}

/**
 * The reef's holds by a grid (the scene's frame): the upright growth `reefGrowth()` places, each with its foot and its
 * drawn height (`REEF_HEIGHT` × scale; kelp: its variant's `KELP_HEIGHTS` × scale).
 */
export function holdfastIndex(items: readonly {kind: string; variant: number; x: number; y: number; z: number; scale: number}[], heightOf: (item: {kind: string; variant: number; scale: number}) => number, cell = 4): (x: number, z: number, r: number) => Holdfast[] {
    const grid = new Map<string, Holdfast[]>();
    const key = (i: number, j: number) => `${i},${j}`;
    for (const it of items) {
        if (!HOLDFAST_KINDS.has(it.kind)) continue;
        const h = {kind: it.kind, x: it.x, y: it.y, z: it.z, height: heightOf(it)};
        const k = key(Math.floor(it.x / cell), Math.floor(it.z / cell));
        const list = grid.get(k);
        if (list) list.push(h);
        else grid.set(k, [h]);
    }
    return (x, z, r) => {
        const out: Holdfast[] = [];
        const i0 = Math.floor((x - r) / cell), i1 = Math.floor((x + r) / cell);
        const j0 = Math.floor((z - r) / cell), j1 = Math.floor((z + r) / cell);
        for (let i = i0; i <= i1; i++)
            for (let j = j0; j <= j1; j++)
                for (const h of grid.get(key(i, j)) ?? []) if (Math.hypot(h.x - x, h.z - z) <= r) out.push(h);
        return out;
    };
}
