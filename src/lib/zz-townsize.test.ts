import "@/lib/ark-world-v3-first";
import test from "node:test";
import {openIsland} from "@/ark-control/islands";
test("size", async () => {
    let t0 = performance.now();
    const src = await openIsland("town", {code: "probe"});
    console.log("open town ms", Math.round(performance.now() - t0), "rocks stored bytes", JSON.stringify(src.rocks!.stored()).length, "places", src.rocks!.places.length, "solids", src.solids!.length);
});
