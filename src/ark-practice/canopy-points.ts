import type {CanopyPoint} from "@/ark-practice/canopy-walk";
import {treeHostOf} from "@/ark-scene/tree-climb";
import {drawnTrunkOf} from "@/ark-scene/collide/colliders";
import {arkWildWorld} from "@/ark-scene/world";
import {inTrunkWood} from "@/ark-control/trees";
import type {ArkWorldSampler} from "@/ark-scene/world-sampler";

/** The tree places a bug walks (`canopy-walk.ts`): leaves, branches and the bark. */
const TAGS = ["leaf", "branch", "bark"] as const;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** The drawn trees' places near (x, z) as walkable patches (trees only: a place on a tree host). */
export function canopyPointsOf(sampler: Pick<ArkWorldSampler, "attachPoints"> & {treeTrunk?: ArkWorldSampler["treeTrunk"]}, x: number, z: number, r: number): CanopyPoint[] {
    const out: CanopyPoint[] = [];
    // (Never a place inside its own trunk's wood, as the island's places have it: `trees.ts` inTrunkWood.)
    const trunkOf = drawnTrunkOf(sampler, arkWildWorld() && !sampler.treeTrunk);
    for (const tag of TAGS) {
        for (const p of sampler.attachPoints(tag, {x, z, r})) {
            const host = treeHostOf(p.id);
            if (!host) continue;
            const trunk = tag === "bark" ? null : trunkOf(host);
            if (trunk && inTrunkWood(trunk, p.x, p.y, p.z)) continue;
            // (A leaf's patch about its size, with an underside; wood round its point along the limb; bark a hand's reach.)
            const reach = tag === "leaf" ? clamp(p.size[1], 0.05, 0.15) : tag === "bark" ? 0.2 : clamp(Math.max(p.radius ?? 0, p.size[1]), 0.06, 0.25);
            out.push({id: p.id, host, x: p.x, y: p.y, z: p.z, nx: p.nx, ny: p.ny, nz: p.nz, r: reach, blade: tag === "leaf", tag});
        }
    }
    return out;
}
