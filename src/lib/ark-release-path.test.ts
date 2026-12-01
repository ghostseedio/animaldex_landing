import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import test from "node:test";
import {RELEASE_HOLD_S, releaseEnds, releasePose, releaseWalk} from "@/ark-scene/positions/release-path";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";

const DIR = "src/ark-scene/positions";

test("LOCATION M5: release-path.ts is the engine's copy, byte for byte (PIN.json releasePath)", () => {
    const pin = JSON.parse(readFileSync(`${DIR}/PIN.json`, "utf8")) as {releasePath: {sha256: Record<string, string>}};
    const sha = createHash("sha256").update(readFileSync(`${DIR}/release-path.ts`)).digest("hex");
    assert.equal(sha, pin.releasePath.sha256["release-path.ts"]);
});

test("LOCATION M5: a released animal stays, then walks back, and is its life's pose exactly when back (pure: every viewer)", () => {
    const kept = {x: 10, z: 0, yaw: 1, at: 1_800_000_000, walk: releaseWalk("walk", 2)};
    const life = {x: 0, z: 0};
    assert.deepEqual(releasePose(kept, kept.at + 5, life, life), {x: 10, z: 0, yaw: 1, phase: "hold"});
    // Before its own release time (a viewer's clock behind): held, never backwards.
    assert.equal(releasePose(kept, kept.at - 3, life, life).phase, "hold");
    const ends = releaseEnds(kept, life);
    let last = 10;
    for (let t = kept.at + RELEASE_HOLD_S; t < ends; t += 0.5) {
        const at = releasePose(kept, t, life, life);
        assert.equal(at.phase, t === kept.at + RELEASE_HOLD_S ? "hold" : "walk");
        assert.ok(at.x <= last + 1e-9);
        assert.ok(last - at.x <= 0.5 * kept.walk * 1.5 + 1e-9, "never faster than 1.5 x its walk");
        last = at.x;
    }
    assert.deepEqual(releasePose(kept, ends + 1, {x: 3, z: 4}, life), {x: 3, z: 4, yaw: Math.atan2(3 - 10, 4), phase: "done"});
});

test("LOCATION M5: the read's player_rests are checked (a bad row dropped, absent = none)", () => {
    const base = {voyage: {slug: "first"}, animals: []};
    assert.equal(decodeArkSnapshot(base)!.player_rests, undefined);
    const rests = decodeArkSnapshot({
        ...base,
        player_rests: [
            {animal_id: "a", island: "town", x: 1, z: 2, yaw: 0.5, mode: "walk", released_at: 1_800_000_000.123},
            {animal_id: "b", island: "wild", x: 1, z: 2, yaw: null, mode: null, released_at: 1_800_000_001},
            {animal_id: "c", island: "moon", x: 1, z: 2, yaw: null, mode: null, released_at: 1},
            {animal_id: "d", island: "wild", x: Number.NaN, z: 2, yaw: null, mode: null, released_at: 1},
            {animal_id: "e", island: "wild", x: 1, z: 2, yaw: "north", mode: null, released_at: 1},
            {island: "wild", x: 1, z: 2, released_at: 1}
        ]
    })!.player_rests!;
    assert.deepEqual(rests.map((r) => r.animal_id), ["a", "b"]);
    assert.deepEqual(rests[1], {animal_id: "b", island: "wild", x: 1, z: 2, yaw: null, mode: null, released_at: 1_800_000_001});
    assert.deepEqual(decodeArkSnapshot({...base, player_rests: []})!.player_rests, []);
});
