import "@/lib/ark-world-v3-first";
import test from "node:test";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {abilitiesOf} from "@/ark-control/species";
import {pathVerdict, rockStepOnto, type AnimalFacts} from "@/ark-control/rules";
import {finPlaces, finSurfaces} from "@/lib/zz-finplaces";

const SLUGS = (process.env.SLUGS ?? "long-tailed-macaque,red-fox,common-wall-lizard").split(",");
const EVERY = Number(process.env.EVERY ?? 1);
const q = (v: number[], p: number) => { if (!v.length) return NaN; const s = v.slice().sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

test("fins probe", {timeout: 3_600_000}, async () => {
  const server = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 22);
  const fins = finSurfaces();
  const places = finPlaces().filter((_, k) => k % EVERY === 0);
  console.log("buttress trees", finPlaces().length, "probing", places.length);
  for (const slug of SLUGS) {
    const a = abilitiesOf(slug);
    const facts: AnimalFacts = {id: "p", slug, zone: "grassland" as never, area: null, enclosure: null};
    let steps = 0, inFin = 0, lines = 0, through = 0, stoppedAtFin = 0;
    const depth: number[] = [];
    for (const p of places) {
      const cx = p.m[12], cz = p.m[14];
      for (let k = 0; k < 16; k++) {
        lines++;
        const ang = (k / 16) * Math.PI * 2 + 0.11;
        const dx = Math.cos(ang), dz = Math.sin(ang);
        // (From 6 radii out, in toward the trunk.)
        const L = 6 * p.r + 1;
        let x = cx + dx * L, z = cz + dz * L;
        let y = standingCell(server, x, z, "ground", server.height(x, z)).ground;
        let crossed = false, wasIn = false;
        for (let s = 0.02; s < L; s += 0.02) {
          const nx = cx + dx * (L - s), nz = cz + dz * (L - s);
          const st = standingCell(server, nx, nz, "ground", rockStepOnto(a, server, nx, nz, y) ?? y);
          if (!st.cell || pathVerdict(a, facts, server, {x, y, z, mode: "ground"}, {x: nx, y: st.ground, z: nz, mode: "ground"})) {
            // (Stopped: at a fin, if a fin is within 15 cm ahead.)
            let near = false;
            for (let d = 0; d <= 0.15 + a.radius; d += 0.01) fins.spans(x - dx * d, z - dz * d, (_id, lo, hi) => (near ||= y < hi && y + a.height > lo));
            if (near) stoppedAtFin++;
            break;
          }
          x = nx; z = nz; y = st.ground;
          steps++;
          let deep = 0;
          fins.spans(x, z, (_id, lo, hi) => { if (y < hi - 0.02 && y + Math.max(a.height, 0.02) > lo + 0.02) deep = Math.max(deep, Math.min(hi - y, y + a.height - lo)); });
          if (deep > 0) { inFin++; depth.push(deep); if (!wasIn) crossed = true; wasIn = true; } else wasIn = false;
        }
        if (crossed) through++;
      }
    }
    console.log(`${slug.padEnd(22)} lines ${lines} | walked into a fin ${through} (${(100 * through / lines).toFixed(1)}%) | steps in a fin ${inFin}/${steps} (${(100 * inFin / Math.max(steps, 1)).toFixed(2)}%) depth p95 ${(q(depth, 0.95) * 100).toFixed(0)} cm | stopped at a fin ${stoppedAtFin}`);
  }
});
