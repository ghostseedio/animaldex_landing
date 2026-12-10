import "@/lib/ark-world-v3-first";
(async () => {
  const {openIsland} = await import("@/ark-control/islands");
  const {LazyTerrain} = await import("@/ark-control/terrain");
  const server = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 21);
  const r = server.rocks!;
  for (const z of [117.96, 117.9, 117.86, 117.82, 117.8, 117.78, 117.76, 117.74, 117.7, 117.66, 117.6, 117.5]) {
    const x = -264.36 + (z - 117.88) * 0.1673;
    const sp: string[] = []; r.spans(x, z, (id, lo, hi) => sp.push(`${id} ${lo.toFixed(2)}..${hi.toFixed(2)}`), server.height(x, z));
    const raw: string[] = []; r.spans(x, z, (id, lo, hi) => raw.push(`${lo.toFixed(2)}..${hi.toFixed(2)}`));
    console.log(z, "g", server.height(x, z).toFixed(3), sp.join(" | "), " raw:", raw.join(" "), "solids", (server.solids?.near(x, z, 0.2) ?? []).map((s) => s.kind + ":" + s.id).join(","));
  }
})();
