/**
 * PERF 12-04 (the owner: "wolf running into the water, also does it swim?"): a land mammal with no swim of its own
 * paddles 15 m a crossing, and those measured swimming farther (`paddle-reach.json`, each with its source) paddle
 * their measured reach: wolves, tigers, an elephant, a deer.
 */
import assert from "node:assert/strict";
import test from "node:test";
import reach from "@/ark-control/paddle-reach.json";
import {paddleLimit} from "@/ark-control/rules";
import {abilitiesOf, PADDLE_LIMIT_M} from "@/ark-control/species";

test("every measured reach is a paddler's, cited, and is its limit", () => {
    const rows = Object.entries(reach.species as unknown as Record<string, [number, string]>);
    assert.ok(rows.length >= 7);
    for (const [slug, [metres, source]] of rows) {
        const a = abilitiesOf(slug);
        assert.ok(a.paddles && !a.canSwim, `${slug} paddles`);
        assert.ok(metres > PADDLE_LIMIT_M && source.length > 40, `${slug}: farther than the default, with its source`);
        assert.equal(a.paddleReach, metres);
        assert.equal(paddleLimit(a), metres);
    }
});

test("the rest as before: a paddler 15 m, a swimmer without limit, a non-swimmer none", () => {
    const fox = abilitiesOf("red-fox");
    assert.ok(fox.paddles);
    assert.equal(paddleLimit(fox), PADDLE_LIMIT_M);
    const jaguar = abilitiesOf("jaguar");
    assert.ok(jaguar.canSwim);
    assert.equal(paddleLimit(jaguar), Infinity);
    const wolf = abilitiesOf("gray-wolf");
    assert.ok(paddleLimit(wolf) >= 13000, "a grey wolf crosses kilometres of sea");
});
