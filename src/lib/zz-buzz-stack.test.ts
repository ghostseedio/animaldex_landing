import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover} from "@/ark-control/movement";
import {drawnColumnPlaces} from "@/ark-scene/collide/rock-surfaces";
test("buzz", async () => {
  const island = await openIsland("wild", {code: "test"}); const server = new LazyTerrain(island, 1 << 21);
  const rocks = server.rocks!; const buzzard = abilitiesOf("common-buzzard");
  const bf: any = {id: "a", slug: "common-buzzard", zone: "desert", area: null, enclosure: null};
  const only = process.env.ONLY ?? "sea-stack";
  for (const smooth of [true, false]) for (const p of drawnColumnPlaces().filter((p) => !p.shape.startsWith("talus:") && p.id.includes(only)).slice(0, Number(process.env.N ?? 4))) {
    const x = p.m[12], z = p.m[14] - 1.5; const top = rocks.top(x, z); if (!top || top.y < server.height(x, z) + 1) continue;
    const ctx: any = {a: buzzard, facts: bf, terrain: server, sig: null, smooth};
    let s = startMover({x, y: top.y + 1.5, z, yaw: 0, mode: "air"}, ctx); const trace: string[] = [];
    for (let i = 1; i <= 360 && s.mode === "air"; i++) { s = stepMover(s, {...NO_INPUT, land: true}, 1 / 60, ctx); if (i % 30 === 0 || i < 4) trace.push(`${i}:${s.y.toFixed(2)}/${s.speed.toFixed(2)}/${s.clip}/${(s as any).landing ?? ""}/${s.blocked}`); }
    console.log(p.id, smooth ? "steered" : "live", s.mode, "top", top.y.toFixed(2), "ground", server.height(x, z).toFixed(2), trace.join(" "));
  }
});
