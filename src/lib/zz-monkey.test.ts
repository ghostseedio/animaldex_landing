import "@/lib/ark-world-v3-first";
import test from "node:test";
test("m", async () => {
    const {LazyTerrain, standingCell} = await import("@/ark-control/terrain");
    const {islandSource} = await import("@/ark-control/islands");
    const {abilitiesOf} = await import("@/ark-control/species");
    const {NO_INPUT, startMover, stepMover} = await import("@/ark-control/movement");
    const {launchEnclosures, zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {zooHouseFrame} = await import("@/ark-scene/islands/town/tanks");
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const {startPoseFor} = await import("@/ark-scene/control/mover");
    const {local} = await import("@/ark-scene/islands/town/geom");
    const open = [...launchEnclosures()].sort();
    const t = new LazyTerrain(await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open, code: "test"}), 1 << 21);
    for (const id of ["primate_house-1", "primate_house-2", "reptile_house-1", "nocturnal_house-1"]) {
        const e = zooLayout(open).enclosures.find((q) => q.id === id)!;
        const f = zooHouseFrame(e);
        for (const slug of ["proboscis-monkey", "green-iguana"]) {
            const a = abilitiesOf(slug);
            const facts = {id: "m", slug, zone: "rainforest" as const, area: "zoo" as const, enclosure: id, pen: null};
            const ctx = {a, facts, terrain: t, sig: null};
            const rows: string[] = [];
            for (const [u, v] of [[0, 0], [-0.3, -0.3], [0.3, 0.3], [0.35, -0.2]]) {
                const p = local(f.inner, u * f.inner.w, v * f.inner.d);
                const st = standingCell(t, p.x, p.z, "ground", 99);
                const start = startPoseFor(a, st.cell, st.ground);
                let s = startMover({x: p.x, y: st.ground, z: p.z, yaw: 0, mode: "ground"}, ctx as never);
                for (let i = 0; i < 120; i++) s = stepMover(s, {...NO_INPUT, dirX: 1, dirZ: 0.3, amount: 1}, 1 / 60, ctx as never);
                rows.push(`(${u},${v}) h ${t.height(p.x, p.z).toFixed(2)} stand ${st.ground.toFixed(2)} start ${JSON.stringify(start).slice(0, 60)} after ${s.y.toFixed(2)} ${s.mode}`);
            }
            console.log(id, slug, "floor", f.floor.toFixed(2), "\n  " + rows.join("\n  "));
        }
    }
});
