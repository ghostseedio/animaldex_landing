// Probe (never commit): where the mover's sea is vs the scene's, at three tides, wild live + town live.
import "@/lib/ark-world-v3-first";
import test from "node:test";
import {openIsland, islandSource} from "@/ark-control/islands";
import {LazyTerrain, standingCell, surfaceOf, type Terrain} from "@/ark-control/terrain";
import {setSeaLevelSource} from "@/ark-control/sea-level";
import {sampleGround} from "@/ark-scene/world";
import {freshFrom, freshLevelFrom} from "@/ark-scene/water-level";
import {drawnGroundHeight} from "@/ark-scene/grounding/drawn-ground";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {sampleTownGround} from "@/ark-scene/islands/town/ground";
import {townDrawnHeight} from "@/ark-scene/islands/town/drawn-ground";
import {CANAL_LEVEL} from "@/ark-scene/islands/town/plan";

const N = Number(process.env.N ?? 60000);
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

function census(name: string, terrain: Terrain, half: number, cx: number, cz: number, scene: (x: number, z: number, sea: number) => {h: number; w: number | null}) {
    // Shore points: drawn ground within ±0.6 m of the mean sea.
    seed = 7;
    const pts: [number, number][] = [];
    for (let i = 0; pts.length < N && i < N * 400; i++) {
        const x = cx + (rnd() * 2 - 1) * half, z = cz + (rnd() * 2 - 1) * half;
        const h = terrain.height(x, z);
        if (h > -0.6 && h < 0.6) pts.push([x, z]);
    }
    for (const tide of [-0.35, 0, 0.35]) {
        setSeaLevelSource(() => tide);
        let dryOnly = 0, wetOnly = 0, both = 0, deepest = 0, depthOff = 0, ex = "";
        for (const [x, z] of pts) {
            const s = scene(x, z, tide);
            const sceneWet = s.w !== null && s.w - s.h > 0.005;
            const {cell} = standingCell(terrain, x, z, "ground");
            const moverWet = !!cell && cell.depth > 0;
            if (sceneWet && !moverWet) {
                dryOnly++;
                if (s.w! - s.h > deepest) { deepest = s.w! - s.h; ex = `${x.toFixed(1)},${z.toFixed(1)} h ${s.h.toFixed(2)}`; }
            } else if (!sceneWet && moverWet) wetOnly++;
            else if (sceneWet && moverWet) {
                both++;
                depthOff = Math.max(depthOff, Math.abs((surfaceOf(cell!) - cell!.height) - (s.w! - s.h)));
            }
        }
        console.log(`${name} tide ${tide}: ${pts.length} shore pts; both wet ${both}; scene wet/mover dry ${dryOnly} (deepest ${deepest.toFixed(2)} at ${ex}); scene dry/mover wet ${wetOnly}; depth off (both wet) ${depthOff.toFixed(2)}`);
    }
    setSeaLevelSource(null);
}

test("wild", async () => {
    const island = await openIsland("wild", {code: "test"});
    const live = new LazyTerrain(island, 1 << 21);
    census("wild", live, island.half, 0, 0, (x, z, sea) => {
        const sample = sampleGround(x, z);
        const fresh = freshFrom(sample, x, z) >= 0.5 ? freshLevelFrom(sample) : null;
        const h = drawnGroundHeight(x, z);
        const level = fresh ?? sea;
        return {h, w: level > h ? level : null};
    });
});

test("town", async () => {
    const OPEN = launchEnclosures();
    const source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "test"});
    const live = new LazyTerrain(source, 1 << 21);
    census("town", live, source.half, 0, 0, (x, z, sea) => {
        const h = townDrawnHeight(x, z);
        const ground = sampleTownGround(x, z);
        const water = ground.height < sea ? sea : ground.surface === "water" ? Math.max(CANAL_LEVEL, ground.height + 0.05) : null;
        return {h, w: water !== null && water > h ? water : null};
    });
});
