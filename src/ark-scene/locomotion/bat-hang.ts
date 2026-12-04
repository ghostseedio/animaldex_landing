/**
 * PC-FEEL signature movement 13 (owner 12-03: "bats hang upside down where they land"), steered. A steered bat that
 * lands on a branch (F near one, or coming down onto it: lane SURFACES' perch) hangs under it by its feet, head down,
 * as a wild bat at its roost does: the same pose (`grounding/hang.ts` hangPose: pivot at its feet under the wood, the
 * body a length below, the slow swing), the same 1.2 s turn over and back (HANG_EASE). Pushed or Fly, it lets go and
 * flies (a hanging bat drops into flight: it never walks the top of a branch).
 *
 * Who: a bat by its kind's flight data (`locomotion/styles.ts`, flight code `t`: Chiroptera's flapping), never a list.
 * Wild bats already hang at their roosts (`behaviour-recipes.ts` hangsAtRoost, the schedule's stays): this is the
 * steered one, practice and live alike. The server sees what it always saw (a climb hold on the branch); the hang is
 * drawn from that pose.
 *
 * Pure: no DOM, no three.
 */

import {locoStyle} from "@/ark-scene/locomotion/styles";
import {hangPose, HANG_EASE} from "@/ark-scene/grounding/hang";

/** Its feet grip this far under the branch's top (m): a twig's thickness (the wild roost's top-point rule, a diameter). */
export const HANG_GRIP_M = 0.04;

/** A bat by its kind's flight data (it hangs where it lands). */
export function hangsWhereItLands(slug: string, canFly: boolean): boolean {
    return canFly && locoStyle(slug).flight?.kind === "bat";
}

const ease = (u: number) => {
    const c = Math.min(Math.max(u, 0), 1);
    return c * c * (3 - 2 * c);
};

/** The turn over to hang and back, eased over `HANG_EASE` each way; 0 (on its feet) … 1 (hanging). */
export class HangTurn {
    private from: number | null = null;
    private off: number | null = null;

    /** Now (s): whether it is held still on a branch; its share of the hang. */
    step(held: boolean, nowS: number): number {
        if (held) {
            if (this.from === null) this.from = nowS;
            else if (this.off !== null) {
                // (Back to hanging part way through letting go: from where it had got to.)
                const k = this.share(nowS);
                this.from = nowS - HANG_EASE * k;
            }
            this.off = null;
        } else if (this.from !== null && this.off === null) this.off = nowS;
        const k = this.share(nowS);
        if (this.off !== null && nowS - this.off >= HANG_EASE) this.from = this.off = null;
        return k;
    }

    private share(nowS: number): number {
        if (this.from === null) return 0;
        const on = ease((nowS - this.from) / HANG_EASE);
        return this.off === null ? on : on * (1 - ease((nowS - this.off) / HANG_EASE));
    }
}

/** A puppet pose turned to hang (share `k`) from its feet under the branch it stands on (`base`: its hold's height). */
export function hangFromBranch<P extends {x: number; z: number; yaw: number; base?: number; pitch?: number; roll?: number}>(at: P, k: number, length: number, nowS: number, seed: number): P {
    if (k <= 0 || at.base === undefined) return at;
    const hung = hangPose({x: at.x, y: at.base - HANG_GRIP_M, z: at.z}, at.yaw, length, k, nowS, seed);
    return {...at, x: hung.x, z: hung.z, base: hung.base, pitch: hung.pitch, roll: hung.roll, surface: null};
}

/** A steady per-animal number 0–1 from its id (its swing's own period and phase, as the wild one's seed). */
export function hangSeed(id: string): number {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    return (h >>> 0) / 4294967296;
}
