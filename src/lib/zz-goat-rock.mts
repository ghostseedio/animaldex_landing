// Probe (never commit): a mountain goat run at real v3 boulders 0.4-1.1 m tall; does it get up?
import "@/lib/ark-world-v3-first";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain} from "@/ark-control/terrain";
import {abilitiesOf} from "@/ark-control/species";
import {ledgeAhead} from "@/ark-control/ledge-jump";
import {NO_INPUT, startMover, stepMover, type ControlInput, type MoveContext} from "@/ark-control/movement";
import {arcVerdict, leapAllows, stepLimits} from "@/ark-control/rules";
import {standingCell} from "@/ark-control/terrain";
const t: any = new LazyTerrain(await openIsland("wild", {code: "probe"}), 1 << 22);
const slug = process.argv[2] ?? "mountain-goat";
const want = Number(process.argv[3] ?? 12);
const a = abilitiesOf(slug);
const c: MoveContext = {a, facts: {id: `p-${slug}`, slug, zone: "mountains", area: null, enclosure: null, pen: null}, terrain: t, sig: null, smooth: true} as any;
if (process.env.IDS) {
    const ids = new Map<string, number>();
    for (const p of t.rocks.places) { const k = p.id.split(":").slice(0, 2).join(":").replace(/\d+$/, ""); ids.set(k, (ids.get(k) ?? 0) + 1); }
    console.log([...ids].slice(0, 40));
    process.exit(0);
}
let tried = 0, up = 0;
const notes: Record<string, number> = {};
for (const p of t.rocks.places as any[]) {
    if (tried >= want) break;
    const cx = p.m[12], cz = p.m[14];
    if (process.argv[4] ? !p.id.startsWith(process.argv[4]) : !/^(column|landform|lf)/.test(p.id)) continue;
    const g = t.height(cx, cz);
    const top = t.rocks.top(cx, cz, g + 80, g + 0.01);
    if (!top) continue;
    const rise = top.y - g;
    // approach from 3 m out, the side whose ground is flattest
    let best: any = null;
    for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2;
        const R = Number(process.env.R ?? 12); const sx = cx + Math.sin(ang) * R, sz = cz + Math.cos(ang) * R;
        const gs = t.height(sx, sz);
        const st = t.rocks.top(sx, sz, gs + 3, gs + 0.01);
        if (st) continue;
        const flat = Math.abs(t.height(cx + Math.sin(ang) * 2.2, cz + Math.cos(ang) * 2.2) - gs);
        if (!best || flat < best.flat) best = {ang, sx, sz, gs, flat};
    }
    if (!best || best.flat > 0.3) continue;
    tried++;
    let s = startMover({x: best.sx, y: best.gs, z: best.sz, yaw: best.ang + Math.PI, mode: "ground"}, c);
    const dirX = -Math.sin(best.ang), dirZ = -Math.cos(best.ang);
    let jumped = 0, onTop = false, blocked = "", most = 0; const reasons: Record<string, number> = {};
    for (let i = 1; i <= 600; i++) {
        const steer: ControlInput = {...NO_INPUT, dirX, dirZ, amount: 1, run: true} as any;
        const call = ledgeAhead(s, steer, c);
        if (call.input.jump) jumped++;
        const prev = s;
        s = stepMover(s, call.input, 1 / 60, c);
        if (s.blocked) { const k = `${s.blocked}${prev.leaping || call.input.jump ? "(leap)" : ""}`; reasons[k] = (reasons[k] ?? 0) + 1; if (!blocked) blocked = k; }
        most = Math.max(most, s.y - t.height(s.x, s.z));
        if (s.y > t.height(s.x, s.z) + 0.3 && s.mode === "ground" && !s.leaping) onTop = true;
    }
    {
        // What is ahead of where it stopped: a top it could stand on within its jump (0.15 to 1.2 m over its feet).
        let ledge: any = null;
        for (let d = 0.1; d <= 2.5 && !ledge; d += 0.05) {
            const x = s.x + dirX * d, z = s.z + dirZ * d;
            const top = t.rocks.top(x, z, s.y + 1.2, s.y + 0.15);
            if (top) ledge = {d: +d.toFixed(2), rise: +(top.y - s.y).toFixed(2), ny: +top.ny.toFixed(2)};
        }
        // A forced jump from here: its first blocked step, and the cells' flags it crosses.
        let j = s, why = "", cells = "";
        for (let i = 0; i < 90; i++) {
            const nx = stepMover(j, {...NO_INPUT, dirX, dirZ, amount: 1, run: true, jump: i === 0} as any, 1 / 60, c);
            if (nx.blocked && !why) { why = `${nx.blocked}@${i} y ${(j.y - s.y).toFixed(2)}`; const cell = t.cell(j.x + dirX * 0.3, j.z + dirZ * 0.3); cells = `flags ${cell?.flags} blocked ${(cell?.flags ?? 0) & 4}`; }
            j = nx;
            if (!j.leaping && i > 0) break;
        }
        {
            const steer: any = {...NO_INPUT, dirX, dirZ, amount: 1, run: true};
            const call = ledgeAhead(s, steer, c);
            const stand = standingCell(t, s.x, s.z, "ground", s.y).ground;
            const yawOk = Math.cos(Math.atan2(dirX, dirZ) - s.yaw);
            const limit = stepLimits(a, "mountains").up;
            const g = (d: number) => standingCell(t, s.x + dirX * d, s.z + dirZ * d, "ground", s.y).ground;
            const prof: string[] = []; for (let d = 0; d <= 1.2; d += 0.1) prof.push((g(d) - s.y).toFixed(2));
            console.log("   ledgeAhead:", JSON.stringify(call.say), "jump", Boolean(call.input.jump), "mode", s.mode, "leaping", s.leaping, "t-ready", (s.t - (s.leapReady ?? 0)).toFixed(2), "feet-stand", (s.y - stand).toFixed(2), "facing", yawOk.toFixed(2), "limit", limit.toFixed(2), "profile", prof.join(" "));
        }
        console.log("   ahead", JSON.stringify(ledge), "forced:", why || "none", cells, `landed rise ${(j.y - s.y).toFixed(2)} along ${Math.hypot(j.x - s.x, j.z - s.z).toFixed(2)}`);
    }
    // try a forced jump from 1.6 m out and report the verdict of its first steps
    if (onTop) up++;
    const key = `${onTop ? "up" : "no"} jumped=${jumped > 0} blocked=${blocked}`;
    notes[key] = (notes[key] ?? 0) + 1;
    console.log(p.id ?? "", `rise ${rise.toFixed(2)} most ${most.toFixed(2)}`, JSON.stringify(reasons), key, `end y-g ${(s.y - t.height(s.x, s.z)).toFixed(2)} d ${Math.hypot(s.x - cx, s.z - cz).toFixed(2)}`);
}
console.log("tried", tried, "up", up, JSON.stringify(notes));
