import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT} from "@/ark-control/movement";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
import {PracticeRoom} from "@/ark-practice/room";
import {drawnTrunks} from "@/ark-scene/collide/colliders";
import {bodyShape} from "@/ark-scene/collide/bodies";
const q = (xs: number[], p: number) => { if (!xs.length) return NaN; const a = xs.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
const cm = (v: number) => (v * 100).toFixed(1);
test("bodies against trunks", async () => {
    const source = await openIsland("wild", {code: "probe"});
    const t = new LazyTerrain(source, 1 << 21);
    const s = source.sampler as any;
    const world = ControlWorld.of({wild: {terrain: t}});
    const trunks = drawnTrunks();
    const solids = (source.solids as any[]).filter((o) => o.kind === "trunk" && trunks.has(o.id.replace(/^trunk:/, "")));
    let seed = 11; const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const picked: any[] = [];
    for (let k = 0; k < 4000 && picked.length < Number(process.env.TREES ?? 30); k++) {
        const o = solids[Math.floor(rand() * solids.length)];
        const tr = trunks.get(o.id.replace(/^trunk:/, ""))!;
        const others = t.solids!.near(o.x, o.z, 3.5).filter((p: any) => p !== o && p.id !== o.id);
        const c = t.cell(o.x, o.z); if (!c || c.depth > 0 || others.length) continue;
        if (Math.abs(t.height(o.x + 3, o.z) - t.height(o.x - 3, o.z)) > 0.6 || Math.abs(t.height(o.x, o.z + 3) - t.height(o.x, o.z - 3)) > 0.6) continue;
        picked.push({o, tr});
    }
    console.log("trees", picked.length);
    let n = 0;
    for (const slug of (process.env.SLUGS ?? "red-fox,red-deer,wild-boar").split(",")) {
        const a = abilitiesOf(slug as never) as any;
        for (const side of (process.env.SIDES ?? "live,practice").split(",") as Array<"live" | "practice">) {
            const gaps: number[] = []; let corr = 0, inWood = 0, air = 0, stuck = 0;
            for (const {o, tr} of picked) for (const k of [0, 1, 2, 3]) {
                const th = (k * Math.PI) / 2 + 0.4;
                const ax0 = tr.x + tr.lx * 0.5, az0 = tr.z + tr.lz * 0.5;
                const sx = ax0 + Math.sin(th) * 3, sz = az0 + Math.cos(th) * 3, yaw = th + Math.PI;
                const dir = {dirX: -Math.sin(th), dirZ: -Math.cos(th)};
                let step: () => any, corrections: () => number;
                if (side === "live") { let clock = 0; const m = new ControlMover(world, {id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, slug, zone: t.cell(sx, sz)!.zone, area: null} as never, {x: sx, z: sz, yaw} as never, {selfCheck: true, now: () => clock}); step = () => { clock += 1000 / 60; return m.step({...NO_INPUT, ...dir, amount: 0.7}, 1 / 60); }; corrections = () => (m as any).corrections ?? 0; }
                else { let now = 0, last = 0; const room = new PracticeRoom({animal: {id: `p-${++n}`, slug, zone: t.cell(sx, sz)!.zone, area: null} as never, start: {x: sx, z: sz, yaw}, terrain: t as never, now: 0, colliders: s.colliders ?? null, waterSurface: null}); step = () => { now += 1000 / 60; (room as any).meters = {...(room as any).meters, stamina: 1, lyingUntil: 0}; const f = room.step({...NO_INPUT, ...dir, amount: 0.7}, 1 / 60, now); last = f.corrections; return f; }; corrections = () => last; }
                let p: any; for (let i = 0; i < 60 * 5; i++) p = step();
                corr += corrections();
                if (p.mode !== "ground") { stuck++; continue; }
                // The body's surface to the drawn bark, over its height span (m; negative: in the wood).
                // (Live: the control's disc round its middle; practice: its capsule, head, middle and tail at its half width, `room.ts`.)
                const shape = bodyShape(slug, a.D);
                const R = side === "live" ? a.radius : Math.max(0.02, Math.min(shape.radius, 1.5));
                const half = side === "live" ? 0 : Math.min(shape.half, 3);
                const yawNow = p.yaw ?? yaw;
                let g = Infinity;
                for (const kk of [-1, 0, 1]) for (let f = 0; f <= 1; f += 0.1) {
                    const px = p.x + Math.sin(yawNow) * half * kk, pz = p.z + Math.cos(yawNow) * half * kk;
                    const h = Math.max(0, p.y + a.height * f - tr.y); if (h > Math.max(tr.height, 0.5)) continue;
                    g = Math.min(g, Math.hypot(px - (tr.x + tr.lx * h), pz - (tr.z + tr.lz * h)) - (tr.r0 + tr.taper * h) - R);
                }
                if (!Number.isFinite(g)) continue;
                gaps.push(Math.abs(g)); if (g < -0.02) inWood++; if (g > 0.02) air++;
            }
            console.log(`${side} ${slug} (r ${cm(a.radius)} h ${cm(a.height)}): n ${gaps.length} |gap| median ${cm(q(gaps, .5))} p95 ${cm(q(gaps, .95))} max ${cm(q(gaps, 1))} cm; in the wood >2cm ${inWood}, air >2cm ${air}, not on the ground ${stuck}, corrections ${corr}`);
        }
    }
});
