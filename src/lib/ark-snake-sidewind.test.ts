/**
 * Lane SURFACES (coordinator 70, 12-04, resume14 item 2.5; PC-FEEL resume8 item 5): an undulating snake hurrying on sand
 * sidewinds (`locomotion/sidewind.ts`: Tingle 2020; Rieser et al. 2021); walking there, or hurrying off the sand, it
 * undulates as before; the specialists sidewind everywhere; worms and millipedes never.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {sandUnder, sidewindNow} from "@/ark-scene/locomotion/sidewind";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover, type MoveContext} from "@/ark-control/movement";
import {newMotion, validatePose} from "@/ark-control/validate";
import {GridTerrain} from "@/lib/ark-control-fixtures";

const T0 = 1_000_000;
import {LEGLESS, leglessShape} from "@/ark-scene/locomotion/legless";

test("hurried on sand, an undulating snake sidewinds; calm, or off the sand, it undulates", () => {
    const at = (mode: "lateral" | "rectilinear" | "sidewind" | "peristaltic" | "glide", sand: boolean, hurried: boolean) => sidewindNow({mode, sand, hurried});
    assert.ok(sandUnder("desert") && sandUnder("seashore") && !sandUnder("grassland") && !sandUnder(null));
    assert.ok(at("lateral", true, true) && at("rectilinear", true, true));
    assert.ok(!at("lateral", true, false), "walking on sand");
    assert.ok(!at("lateral", false, true), "hurrying on grass");
    assert.ok(at("sidewind", false, false), "a specialist, anywhere");
    assert.ok(!at("peristaltic", true, true) && !at("glide", true, true), "worms and millipedes");
    // (The wave it takes is the specialists' own: across its way, lifted.)
    assert.ok(leglessShape("sidewind").across === LEGLESS.sidewind.across && LEGLESS.sidewind.across > 0.5 && LEGLESS.sidewind.lift > 0);
});

test("steered: Shift hurries a snake, labelled run (every viewer sees it), and the server takes it", () => {
    for (const slug of ["ball-python", "burmese-python"]) {
        const a = abilitiesOf(slug);
        // (SURFACES 12-05: at its measured hurried crawl, `snake-paces.json`; it hurried at its walk, `hurriesAtWalk`.)
        assert.ok(!a.hurries && a.run > a.walk, slug);
        const terrain = new GridTerrain();
        const c: MoveContext = {a, facts: {id: `t-${slug}`, slug, zone: "grassland", area: null, enclosure: null, pen: null}, terrain, sig: null, smooth: true};
        let s = startMover({x: -10, y: 0.5, z: 20, yaw: Math.PI / 2, mode: "ground"}, c);
        const m = newMotion(s, T0);
        const clips = new Set<string>();
        const rejected: string[] = [];
        for (let i = 1; i <= 180; i++) {
            s = stepMover(s, {...NO_INPUT, dirX: 1, amount: 1, run: i > 60}, 1 / 60, c);
            if (i > 90) clips.add(s.clip);
            assert.ok(s.speed <= a.run + 1e-6, `${slug} no faster than its hurried crawl`);
            if (i % 6 !== 0) continue;
            const now = T0 + Math.round((i / 60) * 1000);
            const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, c);
            if (v.kind === "reject") rejected.push(`${v.reason} ${s.clip}`);
        }
        assert.deepEqual(Array.from(clips), ["run"], slug);
        assert.deepEqual(rejected, [], slug);
    }
    assert.ok(!abilitiesOf("red-fox").hurries && !abilitiesOf("common-earthworm").hurries);
});
