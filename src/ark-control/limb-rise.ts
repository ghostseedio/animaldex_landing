/**
 * A limb's rise per metre out from its trunk, read at a place on its top: its surface's normal leans back toward the
 * trunk where the limb rises outward; the normal's outward part over its up part is the rise (a level limb: 0), never
 * falling outward, at most 1.2. The wild's climbs go in along a limb to where it leaves the trunk by it
 * (`tree-climb.ts` junction), and so does a steered climber's way back along its branch (`crown-descent.ts`). On the v3
 * wild island's 6,117 drawn branch places over a metre out from their trunk, it is 0.54 m per metre (median; p90 1.16);
 * where a chain of the tree's own places runs back to the bark (947 of them), it ends within 0.02 m of the line this
 * draws (median). Pure.
 *
 * `n`: the place's normal; (ox, oz): the way out from the trunk's axis there (unit).
 */
export function limbRise(n: {nx: number; ny: number; nz: number}, ox: number, oz: number): number {
    const lean = n.ny > 0.2 ? -(n.nx * ox + n.nz * oz) / n.ny : 0;
    return Math.min(Math.max(lean, 0), 1.2);
}
