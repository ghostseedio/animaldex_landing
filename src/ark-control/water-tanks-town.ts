/**
 * The town's tanks (`water-tanks.ts`), from its plan, as the page draws its kept swimmers in them (`placement.ts`): every
 * household's display tank and raised garden pond (`tanks.ts` homeSites, displayTank), and the tanks of every open
 * aquarium-type enclosure (`tanks.ts` aquariumTanks: the aquarium hall over its two plots, the river house). In the
 * town's own frame (the server's atlas and the page's terrain both: `town@0,0`). The open set is the terrain's.
 */

import {TankIndex, type WaterTank} from "@/ark-control/water-tanks";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {townHouseholds, zooLayout} from "@/ark-scene/islands/town/areas";
import {aquariumTanks, displayTank, homeSites, type Tank} from "@/ark-scene/islands/town/tanks";

function waterTank(t: Tank): WaterTank {
    return {id: t.id, x: t.x, z: t.z, rot: t.rot, hw: t.w / 2, hd: t.d / 2, floor: t.floor, top: t.top, salt: t.kind === "salt"};
}

const memo = new Map<string, TankIndex>();

/** The town's tanks for this open set (made once per set, from the plan). */
export function townTanks(open: readonly string[]): TankIndex {
    const key = [...open].sort().join(",");
    const hit = memo.get(key);
    if (hit) return hit;
    const plan = townPlan();
    const out = new Map<string, WaterTank>();
    const households = townHouseholds(plan);
    const sites = homeSites(households, plan);
    for (const h of households) {
        const site = sites.get(h.id);
        if (!site) continue;
        out.set(site.displays.tank.id, waterTank(displayTank(site.displays.tank)));
        if (site.displays.pond) out.set(site.displays.pond.id, waterTank(displayTank(site.displays.pond)));
    }
    // (The hall's tanks come once for each of its two plots: one set.)
    for (const e of zooLayout([...open], plan).enclosures) if (e.type === "aquarium" && !e.shared) for (const t of aquariumTanks(e)) out.set(t.id, waterTank(t));
    const index = new TankIndex(Array.from(out.values()));
    memo.set(key, index);
    return index;
}
