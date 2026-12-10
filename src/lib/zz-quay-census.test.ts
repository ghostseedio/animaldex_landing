import "@/lib/ark-world-v3-first";
import test from "node:test";
import {townAreas} from "@/ark-scene/islands/town/areas";
import {CANAL, CANAL_LEVEL, HARBOUR_BASIN, TOWN_LEVEL} from "@/ark-scene/islands/town/plan";
import {inBox, polylineDistance} from "@/ark-scene/islands/town/geom";
import {CANAL_WALL_FACE, CANAL_COPING_TOP} from "@/ark-scene/islands/town/render/scenery";
test("quay census", () => {
    const by: Record<string, number> = {};
    const rows: string[] = [];
    for (const s of townAreas().spots) {
        const d = polylineDistance(CANAL, s.x, s.z);
        let k: string | null = null;
        if (d < CANAL_WALL_FACE && s.y < CANAL_COPING_TOP - 0.3 && s.where !== "canal") k = "canal-channel";
        else if (d >= CANAL_WALL_FACE - 0.05 && d < CANAL_WALL_FACE + 0.6 && s.y < CANAL_COPING_TOP - 0.05) k = "canal-wall";
        else if (inBox(HARBOUR_BASIN, s.x, s.z, 0) && s.y < TOWN_LEVEL - 0.3) k = "harbour";
        else if (inBox(HARBOUR_BASIN, s.x, s.z, 1.2) && !inBox(HARBOUR_BASIN, s.x, s.z, 0) && s.y < TOWN_LEVEL - 0.05) k = "harbour-wall";
        if (!k) continue;
        const key = `${k}:${s.where}`;
        by[key] = (by[key] ?? 0) + 1;
        if (rows.length < 12) rows.push(`${key} ${s.x.toFixed(1)},${s.z.toFixed(1)} y${s.y.toFixed(2)} d${d.toFixed(2)}`);
    }
    console.log(JSON.stringify(by), "canal level", CANAL_LEVEL, "\n" + rows.join("\n"));
});
