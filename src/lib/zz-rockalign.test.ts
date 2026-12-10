import "@/lib/ark-world-v3-first";
import test from "node:test";
import {openIsland} from "@/ark-control/islands";
import {drawnRockSurfaces} from "@/ark-scene/collide/rock-surfaces";
import {worldDecor} from "@/ark-scene/decor";
import {rockAssetFor, rockAttachPoints, steepSink, rockAssetInfo, generatedShape} from "@/ark-scene/rock-assets";
import {drawnRockIds} from "@/ark-scene/collide/colliders";
test("align", async () => {
  await openIsland("wild", {code: "test"});
  const rocks = drawnRockSurfaces();
  const ids = drawnRockIds();
  let n = 0; const errs: number[] = []; let k = 0; let missing = 0;
  for (const item of worldDecor()) {
    if (item.kind !== "rock") continue;
    const id = ids[k++];
    const placed = rockAssetFor(item); if (!placed) continue;
    if (generatedShape(placed.id)) continue;
    if (steepSink(placed.x, placed.z, placed.scale, rockAssetInfo(placed.id).bounds.max[1]) > 0.01) continue;
    for (const a of rockAttachPoints(placed)) {
      if (a.normal.y < 0.5) continue;
      const hit = rocks.top(a.position.x, a.position.z, a.position.y + 0.2, -Infinity, id);
      if (!hit) { missing++; continue; }
      errs.push(Math.abs(hit.y - a.position.y)); n++;
    }
  }
  errs.sort((a, b) => a - b);
  console.log("points", n, "missing", missing, "p50", errs[Math.floor(n*0.5)], "p95", errs[Math.floor(n*0.95)], "max", errs[n-1]);
});
