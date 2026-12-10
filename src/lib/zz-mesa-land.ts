// Probe (never commit): a steered buzzard asked to land on a butte's top.
import "@/lib/ark-world-v3-first";
(async () => {
    const {LazyTerrain, standingCell} = await import("@/ark-control/terrain");
    const {openIsland} = await import("@/ark-control/islands");
    const {abilitiesOf} = await import("@/ark-control/species");
    const {NO_INPUT, startMover, stepMover} = await import("@/ark-control/movement");
    const {cellAllows, canSwitch, flightFloorY, restingY} = await import("@/ark-control/rules");
    const {colPlaces} = await import("@/lib/zz-colplaces");
    const {columnModel, topHeightOf} = await import("@/ark-scene/islands/wild/art/sandstone");
    const {landformPieces, columnVariantOf} = await import("@/ark-scene/islands/wild/art/landforms");
    const {Matrix4, Vector3} = await import("three");
    const server = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 21);
    const slug = process.env.SLUG ?? "common-buzzard";
    const a = abilitiesOf(slug);
    const facts = {id: "a", slug, zone: "desert" as const, area: null, enclosure: null};
    const ctx = {a, facts, terrain: server, sig: null, smooth: true};
    const kind = process.env.KIND ?? "butte";
    let n = 0, landed = 0;
    for (const p of colPlaces()) {
        if (p.kind !== kind) continue;
        const cx = p.m[12], cz = p.m[14];
        const piece = landformPieces()[Number(p.id.split(":")[2])];
        const model = columnModel(kind as "butte", columnVariantOf(piece));
        const inv = new Matrix4().fromArray(p.m).invert();
        for (const [ox, oz] of [[0, 0], [0.3, 0], [0, -0.3]]) {
            const x = cx + ox * p.r, z = cz + oz * p.r;
            const local = new Vector3(x, 0, z).applyMatrix4(inv);
            const topW = new Vector3(local.x, topHeightOf(model, local.x, local.z), local.z).applyMatrix4(new Matrix4().fromArray(p.m)).y;
            const cell = server.cell(x, z)!;
            const ground = server.height(x, z);
            const floor = flightFloorY(cell, ground);
            const st = standingCell(server, x, z, "ground", topW + 1);
            let s = startMover({x, y: topW + 6, z, yaw: 0, mode: "air"}, ctx);
            let blocked: string | null = null;
            for (let i = 0; i < 60 * 12 && s.mode === "air"; i++) { s = stepMover(s, {...NO_INPUT, land: true}, 1 / 60, ctx); if (s.blocked) blocked = s.blocked; }
            n++;
            if (s.mode !== "air") landed++;
            if (process.env.V || s.mode === "air" || Math.abs(s.y - topW) > 0.3) {
                const allow = st.cell ? cellAllows(a, facts, "ground", st.cell, restingY(a, "ground", st.cell, st.ground, st.ground), st.ground) : null;
                const sw = st.cell ? canSwitch(a, "air", "ground", st.cell, floor + 0.01, st.ground) : null;
                console.log(p.id, `(${x.toFixed(1)},${z.toFixed(1)})`, "top", topW.toFixed(2), "ground", ground.toFixed(1), "floor", floor.toFixed(1), "stand", st.ground?.toFixed?.(1), "cellflags", JSON.stringify({kind: cell.kind, depth: cell.depth, zone: cell.zone, rock: (cell as any).rock}), "allows", JSON.stringify(allow), "switch", sw, "->", s.mode, "y", s.y.toFixed(2), "blocked", blocked);
            }
        }
    }
    console.log(kind, "landed", landed, "of", n);
})();
