import "@/lib/ark-world-v3-first";
import test from "node:test";
import {readFileSync} from "node:fs";
import type {ArkAnimal} from "@/ark-scene/types";
import {placeTownAnimals} from "@/ark-scene/islands/town/placement";
import {CANAL, CANAL_WIDTH, HARBOUR_BASIN, TOWN_LEVEL} from "@/ark-scene/islands/town/plan";
import {inBox, polylineDistance} from "@/ark-scene/islands/town/geom";
import {bridgeAt} from "@/ark-scene/islands/town/canal-bridges";
const WATER = new Set(["canal", "millpond", "farm_pond", "pool"]);
test("quay placements", () => {
    const snap = JSON.parse(readFileSync("public/ark/zz-live-voyage.json", "utf8")).snapshot;
    const animals = (snap.animals as ArkAnimal[]).filter((a) => (a as {island?: string}).island === "town");
    const placed = placeTownAnimals(animals);
    const by: Record<string, number> = {};
    const rows: string[] = [];
    let n = 0;
    for (const a of animals) {
        const p = placed.places.get(a.id);
        const info = placed.town.get(a.id);
        if (!p || !info || WATER.has(info.where) || info.enclosure) continue;
        n++;
        const d = polylineDistance(CANAL, p.x, p.z);
        let k: string | null = null;
        if (d < CANAL_WIDTH / 2 + 0.55 && !bridgeAt(p.x, p.z)) k = d < CANAL_WIDTH / 2 - 0.15 ? "canal-channel" : "canal-wall";
        else if (inBox(HARBOUR_BASIN, p.x, p.z, 0.3) && p.ground < TOWN_LEVEL - 0.3) k = "harbour";
        if (!k) continue;
        const key = `${k}:${info.where}`;
        by[key] = (by[key] ?? 0) + 1;
        if (rows.length < 12) rows.push(`${key} ${a.model_slug} ${p.x.toFixed(1)},${p.z.toFixed(1)} g${p.ground.toFixed(2)} d${d.toFixed(2)}`);
    }
    console.log("town land animals", n, JSON.stringify(by), "\n" + rows.join("\n"));
});
