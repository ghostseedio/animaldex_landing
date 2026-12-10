import test from "node:test";
import {abilitiesOf} from "@/ark-control/species";
import {newMotion, validatePose} from "@/ark-control/validate";
import {NO_INPUT, startMover, stepMover, type MoveContext} from "@/ark-control/movement";
import {exitJumpOf} from "@/ark-control/jump";
import {setSeaLevelSource} from "@/ark-control/sea-level";
import {GridTerrain} from "@/lib/ark-control-fixtures";
test("fox exit trace", () => {
    setSeaLevelSource(() => Number(process.env.ZZ_SEA ?? 0.3));
    const terrain = new GridTerrain();
    const a = abilitiesOf("red-fox");
    console.log("exit jump", JSON.stringify(exitJumpOf(a)), "height", a.height, "floatSink", a.floatSink);
    const f = {id: "a", slug: "red-fox", zone: "grassland", area: null, enclosure: null};
    const mc: MoveContext = {a, facts: f as never, terrain, sig: null};
    const T0 = 1_000_000;
    const from = {x: -10, y: 0.5, z: -30, yaw: 0, pitch: 0, roll: 0, mode: "ground" as const, clip: "idle" as const, speed: 0};
    let s = startMover({x: from.x, y: from.y, z: from.z, yaw: from.yaw, mode: from.mode}, mc);
    const m = newMotion(from, T0);
    const steer = (t: number) => ({dirX: Math.sin(t * 0.4), dirZ: Math.cos(t * 0.4), amount: 1, run: t % 10 > 5, sprint: t % 20 > 18});
    let rej = 0;
    for (let i = 1; i <= 50 * 60; i++) {
        const t = i / 60;
        const prev = s;
        s = stepMover(s, {...NO_INPUT, ...steer(t)}, 1 / 60, mc);
        const show = false;
        if (show) console.log(t.toFixed(3), s.mode, s.clip, "y", s.y.toFixed(3), "x", s.x.toFixed(2), "z", s.z.toFixed(2), "vy", (s as {vy?: number}).vy?.toFixed?.(2), prev.mode !== s.mode ? `(from ${prev.mode} y ${prev.y.toFixed(3)})` : "");
        if (i % 6 === 0) {
            const now = T0 + Math.round(t * 1000);
            const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, {a, facts: f as never, terrain, sig: null});
            if (show || v.kind === "reject") console.log("  V", t.toFixed(3), v.kind, (v as {why?: string; reason?: string}).why ?? (v as {reason?: string}).reason ?? "", JSON.stringify(m.leapFrom));
            if (v.kind === "reject") rej++;
            if (v.kind === "reject") s = {...s, x: m.last.x, y: m.last.y, z: m.last.z, mode: m.last.mode, speed: 0};
        }
    }
    console.log("sea", process.env.ZZ_SEA, "rejects", rej);
});
