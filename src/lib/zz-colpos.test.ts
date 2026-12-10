import "@/lib/ark-world-v3-first";
import test from "node:test";
import {landformPieces} from "@/ark-scene/islands/wild/art/landforms";
test("pos", () => { landformPieces().forEach((p, n) => { if (p.asset === "butte-a" || p.asset === "mesa-arch-a") console.log(p.asset, n, p.x.toFixed(1), p.y.toFixed(1), p.z.toFixed(1), "s", p.scale.toFixed(2), "st", p.stretch.toFixed(2), "h", p.height.toFixed(1), "r", p.radius.toFixed(1)); }); });
