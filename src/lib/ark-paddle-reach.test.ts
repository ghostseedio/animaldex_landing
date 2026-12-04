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

test("the moose swims: its row is the Eurasian elk's (the same species, Alces alces), alone as moose live", async () => {
    // (Moose swim kilometres and feed under water: crossings of up to 20 km recorded, Peterson 1955, "North American Moose";
    // the catalogue's export had no row for the "moose" card, so it fell back to a walker that could not even paddle.
    // A regenerated behaviours.json must keep it.)
    const {behaviourProfile} = await import("@/ark-scene/behaviour-profile");
    const moose = abilitiesOf("moose");
    assert.ok(moose.canSwim, "a swimmer, without limit");
    assert.equal(paddleLimit(moose), Infinity);
    assert.ok(!behaviourProfile("moose").fallback, "its own row");
    assert.equal(behaviourProfile("moose").social, "solitary");
    assert.equal(abilitiesOf("eurasian-elk").canSwim, true);
});
