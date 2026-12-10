(async () => {
    const {zooLayout} = await import("@/ark-scene/islands/town/areas");
    const open = (await import("../../ark-control/atlas-open-town.json")).default as string[];
    const [wx, wz] = process.argv.slice(2).map(Number);
    const x = wx - 508.6, z = wz + 210.7;
    console.log("local", x.toFixed(1), z.toFixed(1));
    const lay: any = zooLayout(open);
    for (const e of lay.enclosures) {
        const b = e.slot.at;
        const dx = x - b.x, dz = z - b.z;
        const c = Math.cos(b.rot ?? 0), s = Math.sin(b.rot ?? 0);
        const u = dx * c - dz * s, v = dx * s + dz * c;
        if (Math.hypot(dx, dz) < Math.max(b.w, b.d) ) console.log(e.id, e.slot.id, e.slot.annex ?? "", JSON.stringify(b), "uv", u.toFixed(1), v.toFixed(1));
    }
})();
