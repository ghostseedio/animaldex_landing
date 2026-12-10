import test from "node:test";
import {writeFileSync} from "node:fs";
import base from "@/ark-scene/fixtures/snapshot-v2.json";
import {withArkIslandsFixture} from "@/ark-scene/fixtures/islands";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {arkIslandSnapshot} from "@/lib/ark-islands";
import {CANAL, CANAL_WIDTH} from "@/ark-scene/islands/town/plan";
import {polylineDistance} from "@/ark-scene/islands/town/geom";
import {bridgeAt} from "@/ark-scene/islands/town/canal-bridges";
test("fixture canal census", async () => {
    const {placeTownAnimals} = await import("@/ark-scene/islands/town/placement");
    const animals = arkIslandSnapshot(decodeArkSnapshot(withArkIslandsFixture(base))!, "town").animals;
    const placed = placeTownAnimals(animals);
    const out: Record<string, [number, number, number]> = {};
    let inBand = 0;
    for (const a of animals) {
        const p = placed.places.get(a.id);
        const info = placed.town.get(a.id);
        if (!p || !info) continue;
        out[a.id] = [p.x, p.z, p.ground];
        if (["canal", "millpond", "farm_pond", "pool"].includes(info.where) || info.enclosure) continue;
        if (polylineDistance(CANAL, p.x, p.z) < CANAL_WIDTH / 2 + 0.55 && !bridgeAt(p.x, p.z)) inBand++;
    }
    writeFileSync(process.env.ZZ_OUT!, JSON.stringify(out));
    console.log("animals", animals.length, "land in canal band", inBand);
});
