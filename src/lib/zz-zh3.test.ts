import "@/lib/ark-world-v3-first";
import test from "node:test";
test("zh3", async () => {
    const {zooLayout, launchEnclosures} = await import("@/ark-scene/islands/town/areas");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {ZOO_HOUSE_TYPES, zooHouseFrame} = await import("@/ark-scene/islands/town/tanks");
    const {townSolids} = await import("@/ark-scene/islands/town/solids");
    const OPEN = launchEnclosures();
    console.log("open", OPEN.length);
    for (const e of zooLayout(OPEN, townPlan()).enclosures) {
        if (!ZOO_HOUSE_TYPES.has(e.type)) continue;
        const f = zooHouseFrame(e);
        console.log(e.id, e.type, e.shared, "world", (f.box.x + 898).toFixed(1), (f.box.z - 372).toFixed(1), f.box.w.toFixed(1), f.box.d.toFixed(1));
    }
    const s = townSolids(OPEN).filter((s) => s.id.startsWith("zoo-house:"));
    console.log("solids", s.length, s.slice(0, 3).map((x) => x.id));
});
