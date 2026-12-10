import "@/lib/ark-world-v3-first";
import test from "node:test";
test("o", async () => {
    const {townWorldOrigin} = await import("@/ark-scene/islands/index");
    const {launchEnclosures, zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {zooHouseFrame} = await import("@/ark-scene/islands/town/tanks");
    const o = townWorldOrigin();
    console.log("origin", o);
    for (const e of zooLayout(launchEnclosures()).enclosures) if (e.type === "primate_house" || e.type === "reptile_house") { const f = zooHouseFrame(e); console.log(e.id, (f.box.x + o.x).toFixed(1), f.floor.toFixed(2), (f.box.z + o.z).toFixed(1), "rot", f.box.rot.toFixed(2), f.box.w, f.box.d); }
});
