/**
 * Tanks on the town island (PC-FEEL, coordinator 70, 2026-12-04 item 3: "give the server the tank and canal water
 * bodies, from the same plan the page draws them from, so fish start and swim inside their own tank"). The town draws a
 * kept fish swimming in a tank: a home's display tank or its raised garden pond (`tanks.ts` displayTank), the aquarium
 * hall's tanks and a zoo house's (`tanks.ts` aquariumTanks). Before, the server's cells there were a building's or a
 * garden room's, dry: every one of those fish was refused its start.
 *
 * A tank is a box of water (its inner glass) from its floor (the gravel, the sand) to its surface. A swimmer in it
 * (`terrain.ts` standingCell, in the water's modes, at a height in it) is in its water; its walls are the glass, whole:
 * a body never swims out of a tank nor into one (`rules.ts` pathVerdict), and the building, garden room or display it
 * stands in is no wall to it inside.
 *
 * Pure: no DOM, no three, no Node. The tanks are built from the town's plan (`water-tanks-town.ts`).
 */

export type WaterTank = {
    id: string;
    /** Its box: the middle, the town's turn (`geom.ts` local), half its water's width (local x) and depth (local z). */
    x: number;
    z: number;
    rot: number;
    hw: number;
    hd: number;
    /** The bed's top and the water's surface (m). */
    floor: number;
    top: number;
    salt: boolean;
};

/** A tank holds a body from this far under its bed to this far over its surface (m). */
export const TANK_BELOW = 0.3;
export const TANK_ABOVE = 0.5;

const BUCKET = 8;

export class TankIndex {
    readonly tanks: readonly WaterTank[];
    private readonly grid = new Map<number, WaterTank[]>();

    constructor(tanks: readonly WaterTank[]) {
        this.tanks = tanks;
        for (const t of tanks) {
            const reach = Math.hypot(t.hw, t.hd);
            for (let i = Math.floor((t.x - reach) / BUCKET); i <= Math.floor((t.x + reach) / BUCKET); i++) {
                for (let j = Math.floor((t.z - reach) / BUCKET); j <= Math.floor((t.z + reach) / BUCKET); j++) {
                    const k = i * 65536 + j;
                    const list = this.grid.get(k);
                    if (list) list.push(t);
                    else this.grid.set(k, [t]);
                }
            }
        }
    }

    /** A point in a tank's own frame. */
    static local(t: WaterTank, x: number, z: number): {lx: number; lz: number} {
        const dx = x - t.x;
        const dz = z - t.z;
        const c = Math.cos(t.rot);
        const s = Math.sin(t.rot);
        return {lx: dx * c + dz * s, lz: -dx * s + dz * c};
    }

    /** Whether (x, z) is inside a tank's water, `margin` in from its glass. */
    static inside(t: WaterTank, x: number, z: number, margin = 0): boolean {
        const {lx, lz} = TankIndex.local(t, x, z);
        return Math.abs(lx) <= t.hw - margin && Math.abs(lz) <= t.hd - margin;
    }

    /** The tank whose water holds (x, z) at height y (any, the lowest, where no height is given), or null. */
    tankAt(x: number, z: number, y?: number): WaterTank | null {
        const list = this.grid.get(Math.floor(x / BUCKET) * 65536 + Math.floor(z / BUCKET));
        if (!list) return null;
        let best: WaterTank | null = null;
        for (const t of list) {
            if (y !== undefined && (y < t.floor - TANK_BELOW || y > t.top + TANK_ABOVE)) continue;
            if (!TankIndex.inside(t, x, z)) continue;
            if (!best || t.floor < best.floor) best = t;
        }
        return best;
    }
}
