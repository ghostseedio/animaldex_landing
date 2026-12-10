import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {pathVerdict, rockStepOnto, type AnimalFacts} from "@/ark-control/rules";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
test("p", async () => {
    const OPEN = launchEnclosures();
    const source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "test"});
    const server = new LazyTerrain(source, 1 << 20);
    const rocks = source.rocks!;
    const slug = "common-wall-lizard"; const a = abilitiesOf(slug);
    const facts: AnimalFacts = {id: "p", slug, zone: "grassland", area: null, enclosure: null};
    for (const p of rocks.places.filter((_, k) => k % 3 === 0)) {
        const cx = p.m[12], cz = p.m[14];
        if (Math.hypot(cx + 103, cz + 175.6) > 4) continue;
        const R = Math.max(Math.hypot(p.m[0], p.m[2]), Math.hypot(p.m[8], p.m[10])) + 0.5;
        for (const h of [0.0371, 1.6079]) {
            const dx = Math.sin(h), dz = Math.cos(h);
            let x = cx - dx * R, z = cz - dz * R;
            const st0 = standingCell(server, x, z, "ground", server.height(x, z));
            if (!st0.cell || st0.cell.depth > 0) continue;
            let y = st0.ground; let startIn = false;
            rocks.spans(x, z, (_id, lo, hi) => (startIn ||= y < hi - 0.02 && y + a.height > lo + 0.02), server.height(x, z));
            if (startIn) continue;
            const log: string[] = [];
            let hit = false;
            for (let s = 0.02; s <= 2 * R; s += 0.02) {
                const nx = cx - dx * R + dx * s, nz = cz - dz * R + dz * s;
                const onto = rockStepOnto(a, server, nx, nz, y);
                const st = standingCell(server, nx, nz, "ground", onto ?? y);
                const v = st.cell ? pathVerdict(a, facts, server, {x, y, z, mode: "ground"}, {x: nx, y: st.ground, z: nz, mode: "ground"}) : "nocell";
                const sp: string[] = []; rocks.spans(nx, nz, (id, lo, hi) => sp.push(`${id.slice(9)} ${lo.toFixed(2)}..${hi.toFixed(2)}`), server.height(nx, nz));
                log.push(`s ${s.toFixed(2)} ${nx.toFixed(2)},${nz.toFixed(2)} y ${y.toFixed(3)} onto ${onto?.toFixed(3)} st ${st.ground.toFixed(3)} h ${server.height(nx, nz).toFixed(3)} v ${v} | ${sp.join(" ")}`);
                if (v) break;
                x = nx; z = nz; y = st.ground;
                rocks.spans(x, z, (id, lo, hi) => { if (y < hi - 0.02 && y + a.height > lo + 0.02) hit = true; }, server.height(x, z));
                if (hit) break;
            }
            if (hit) { console.log(p.id, h, "\n" + log.slice(-12).join("\n")); }
        }
    }
});
