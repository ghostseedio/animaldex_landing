/**
 * WORLD-TOWN v3 (the coordinator: "Tripo town assets where they lift the look most ... then the landmark buildings"):
 * the town's landmarks as Tripo meshes (`tripo-assets.json`), instanced with the town's trees (`render/assets.ts`):
 * the lighthouse on the breakwater (red and white bands, its gallery and lantern) and the square's fountain (a carved
 * basin, a pedestal and an upper bowl). Their procedural bodies are not drawn on v3 (`buildings.ts` harbourBuilding,
 * `scenery.ts` square); the plan's boxes, colliders, perches and the fountain's water are unchanged.
 */

import {TOWN_V3} from "@/ark-scene/islands/town/layout";
import {townHeight} from "@/ark-scene/islands/town/ground";
import type {TownPlan} from "@/ark-scene/islands/town/plan";
import type {TownAssetPlacement} from "@/ark-scene/islands/town/render/assets";
import {buildingFrame} from "@/ark-scene/islands/town/render/buildings";

/** The lighthouse's foot below the building's floor (m): its plinth sits into the breakwater's stone. */
const LIGHTHOUSE_SINK = 0.4;
/** The fountain's scale: its basin 2.9 m across the middle (the water's 2.6 m inside its rim). */
const FOUNTAIN_SCALE = 1.1;

export function townLandmarks(plan: TownPlan): TownAssetPlacement[] {
    if (!TOWN_V3) return [];
    const out: TownAssetPlacement[] = [];
    const lighthouse = plan.buildings.find((b) => b.kind === "lighthouse");
    if (lighthouse) {
        const f = buildingFrame(lighthouse.at);
        out.push({asset: "town-lighthouse", x: f.x, y: f.y - LIGHTHOUSE_SINK, z: f.z, rotation: lighthouse.at.rot, scale: 1, shade: 1});
    }
    const s = plan.square;
    // (The Tripo limestone's colours are dark in the scene's light, as the rocks' are: lifted to the setts' pale stone.)
    out.push({asset: "town-fountain", x: s.x, y: townHeight(s.x, s.z) + 0.12, z: s.z, rotation: s.rot, scale: FOUNTAIN_SCALE, shade: 1, tint: [2.3, 2.2, 2.05]});
    return out;
}
