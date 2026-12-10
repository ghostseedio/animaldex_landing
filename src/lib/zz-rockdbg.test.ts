import "@/lib/ark-world-v3-first";
import test from "node:test";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover} from "@/ark-control/movement";
import {solidDistance} from "@/ark-control/solids";
test("dbg", async () => {
  const src = await openIsland("wild", {code: "test"});
  const t = new LazyTerrain(src, 1 << 20);
  const rocks = t.rocks!;
  const [x, z] = [188.15, -198.78];
  const st = standingCell(t, x, z, "ground", 1000);
  console.log("stand", st.ground, "ground", t.height(x, z), "top", rocks.top(x, z)?.y);
  for (const s of t.solids!.near(x, z, 0.5)) if (solidDistance(s, x, z) < 0.3) console.log("solid", s.id, s.kind, s.y0, s.y1, solidDistance(s, x, z), rocks.has(s.id));
  const lizard = abilitiesOf("common-wall-lizard");
  const target = rocks.places.find((p) => p.shape === "asset:boulder-a" && rocks.peak(p.id) - t.height(p.m[12], p.m[14]) > 0.8)!;
  const cx = target.m[12], cz = target.m[14], sx = cx - 3;
  const facts = {id: "a", slug: "common-wall-lizard", zone: "grassland" as never, area: null, enclosure: null};
  const ctx = {a: lizard, facts, terrain: t, sig: null, smooth: true};
  let s = startMover({x: sx, y: t.height(sx, cz), z: cz, yaw: Math.PI / 2, mode: "ground"}, ctx);
  for (let i = 0; i < 120; i++) { s = stepMover(s, {...NO_INPUT, dirX: 1, dirZ: 0, amount: 1, run: true}, 1 / 60, ctx); }
  console.log("after 2s", s.x - sx, s.y, s.mode, s.blocked, s.speed, "lizard run", lizard.run, lizard.walk);
});
