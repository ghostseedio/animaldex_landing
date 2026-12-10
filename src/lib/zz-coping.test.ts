import "@/lib/ark-world-v3-first";
import test from "node:test";
import {CANAL, CANAL_WIDTH} from "@/ark-scene/islands/town/plan";
import {polylineAt, polylineLength} from "@/ark-scene/islands/town/geom";
import {townHeight} from "@/ark-scene/islands/town/ground";
import {townTileHeight} from "@/ark-scene/islands/town/drawn-ground";
import {canalCopingTop, canalWallLines} from "@/ark-scene/islands/town/render/scenery";
import {bridgeAt, overCulvert} from "@/ark-scene/islands/town/canal-bridges";
test("coping census", () => {
    const L = polylineLength(CANAL);
    const rows: number[][] = [];
    let worstPath = 0, worstTile = 0, n = 0, over10 = 0, over30 = 0;
    for (let a = 1; a < L; a += 1) {
        const {point, dir} = polylineAt(CANAL, a);
        for (const side of [-1, 1]) {
            const at = (off: number) => ({x: point.x - dir.z * off * side, z: point.z + dir.x * off * side});
            const back = at(CANAL_WIDTH / 2 + 0.4);
            if (bridgeAt(back.x, back.z) || overCulvert(back.x, back.z)) continue;
            const pathIn = at(CANAL_WIDTH / 2 + 0.35);
            const bankAt = at(CANAL_WIDTH / 2 + 0.6); const pathY = townHeight(bankAt.x, bankAt.z) + 0.07; void pathIn;
            const tile = townTileHeight(back.x, back.z);
            const gapPath = canalCopingTop(back.x, back.z) - pathY;
            const gapTile = canalCopingTop(back.x, back.z) - tile;
            n++;
            if (gapPath > 0.2 || gapPath < 0) { over10++; if (over10 % 3 === 1) console.log("at", a, side, back.x.toFixed(1), back.z.toFixed(1), "bank", (pathY - 0.07).toFixed(2), "gap", gapPath.toFixed(2)); }
            if (gapPath > 0.48) over30++;
            worstPath = Math.max(worstPath, gapPath);
            worstTile = Math.max(worstTile, gapTile);
        }
    }
    console.log("samples", n, "coping over path inner edge: worst", worstPath.toFixed(2), ">0.28:", over10, ">0.48:", over30, "| coping over drawn tile at back edge: worst", worstTile.toFixed(2), "| wall runs", canalWallLines(CANAL, 1).length + canalWallLines(CANAL, -1).length);
});
