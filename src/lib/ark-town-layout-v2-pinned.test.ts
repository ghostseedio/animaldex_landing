/**
 * WORLD-TOWN (docs/ark/world-layout/PLAN.md §3.2, stage 4): the town's new layout (the 14 × 14 square, the zoo at 4 m,
 * the aquarium hall, the gardens, the road network) is built behind the world switch (`islands/town/layout.ts`). With
 * the switch off, the town must be today's to the bit: every pure output of the plan digests as it did at 7bd25138
 * (before the stage). A change here is a change to the live town.
 *
 * Re-pinned (SURFACES, coordinator 70, 12-05), the live town changed on purpose: 858796ecc (the canal's outfall into
 * the millpond with its wing walls, the pond's shore in coves with reeds: `plan`, `ground`, `trees`) and aff9d5d60 (no
 * raised pool under a zoo hall's floor: `launch`, `all`), then 96377d7e6 (the zoo's feeding time: the keepers' posts
 * and the food at the pens, `launch`, `all`). Every other part as at 7bd25138.
 */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import test from "node:test";
import {TOWN_LAYOUT} from "@/ark-scene/islands/town/layout";
import {COAST, DOWNTOWN_LOBE, RURAL_LOBE, SAFARI_LOBE, TOWN_CHUNKS, TOWN_HALF, TOWN_SEGMENTS, coastNorm, inland, townPlan, townPlanMisses} from "@/ark-scene/islands/town/plan";
import {launchEnclosures, zooLayout} from "@/ark-scene/islands/town/areas";
import {townTrees, townZooTrees} from "@/ark-scene/islands/town/trees";
import {aquariumHall} from "@/ark-scene/islands/town/aquarium-hall";
import {clipStreets} from "@/ark-scene/islands/town/street-clip";
import {DOME, DOME_LOBBY, DOME_LOBE, DOME_PLOT, DOME_WALK} from "@/ark-scene/islands/town/dome";
import {domeBoardwalkStations} from "@/ark-scene/islands/town/dome-boardwalk";
import {SAFARI, SAFARI_AREAS} from "@/ark-scene/islands/town/safari";
import {ZOO_ANNEXES, annexBox} from "@/ark-scene/islands/town/zoo-homes";
import {sampleTownGround} from "@/ark-scene/islands/town/ground";
import {ARK_ISLANDS} from "@/ark-scene/islands/index";

const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);

/** Every enclosure the plan can draw open at once: each type's own slots, the annexes, the dome, the safari. */
function everyEnclosure(): string[] {
    const plan = townPlan();
    return [...plan.zoo.slots.map((s) => s.id), ...ZOO_ANNEXES.map((a) => a.id)];
}

function parts(): Record<string, string> {
    const plan = townPlan();
    const launch = zooLayout(launchEnclosures(), plan);
    const all = zooLayout(everyEnclosure(), plan);
    const ground: number[] = [];
    for (let x = -300; x <= 300; x += 9.7) for (let z = -300; z <= 300; z += 9.7) ground.push(Math.round(sampleTownGround(x, z).height * 1e6));
    const coast: number[] = [];
    for (let x = -360; x <= 360; x += 6.1) for (let z = -360; z <= 360; z += 6.1) coast.push(Math.round(coastNorm(x, z) * 1e9), Math.round(inland(x, z) * 1e6));
    const plots = plan.zoo.slots.filter((s) => ZOO_ANNEXES.some((a) => a.plot === s.id));
    return {
        frame: digest({TOWN_CHUNKS, TOWN_HALF, TOWN_SEGMENTS, COAST, DOWNTOWN_LOBE, SAFARI_LOBE, RURAL_LOBE, town: ARK_ISLANDS.town}),
        coast: digest(coast),
        plan: digest(plan),
        misses: digest(townPlanMisses()),
        launch: digest(launch),
        all: digest(all),
        trees: digest(townTrees(plan)),
        zooTrees: digest(townZooTrees(all, plan)),
        hall: digest(aquariumHall(plan)),
        clip: digest(clipStreets(plan.streets)),
        dome: digest({DOME, DOME_LOBBY, DOME_LOBE, DOME_PLOT, DOME_WALK, stations: domeBoardwalkStations()}),
        safari: digest({SAFARI, SAFARI_AREAS}),
        annexes: digest(ZOO_ANNEXES.map((a) => {
            const plot = plots.find((p) => p.id === a.plot);
            return plot ? annexBox(a, plot.at) : null;
        })),
        ground: digest(ground)
    };
}

test("with the switch off the town is today's: plan, zoo, trees, hall, streets, dome, safari and ground digest as at 7bd25138", () => {
    assert.equal(TOWN_LAYOUT, "v2");
    assert.deepEqual(parts(), {
        frame: "86d38f0db94f818f",
        coast: "45dcdcadbcdb2740",
        plan: "255787e570c0c235",
        misses: "4f53cda18c2baa0c",
        launch: "8806bd97a890a394",
        all: "62fa2d4b0ea6eb04",
        trees: "86c98a5bec095158",
        zooTrees: "612a0076a5a9e2cf",
        hall: "944feec5fef6fbf9",
        clip: "c00785cb73040000",
        dome: "047190e2cc0bc0d9",
        safari: "e45cf07a9b6137c4",
        annexes: "ce83efe3170ca838",
        ground: "161f46f7eeaf4d84"
    });
});
