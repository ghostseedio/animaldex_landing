import assert from "node:assert/strict";
import test from "node:test";

import {drainKind, freshMeters, restClip, signals, stepMeters} from "@/ark-control/meters";
import {abilitiesOf} from "@/ark-control/species";

// PC-FEEL (coordinator 70): a harbor seal paddling at the surface ran out of stamina in about 27 s and lay down in the
// water. Swimmers cruise cheaply; a non-swimmer's paddle stays costly; a tired one in the water rests, never lies.

const paddleFor = (slug: string, speed: number, seconds: number, s = 0.6) => {
    const a = abilitiesOf(slug);
    let m = freshMeters();
    for (let t = 0; t < seconds; t += 0.5) m = stepMeters(m, {kind: drainKind("paddle", "paddle", speed, a), s, dt: 0.5, nowS: t});
    return m;
};

test("a seal, an otter, a penguin and a duck cruise at the surface for well over ten minutes", () => {
    for (const [slug, speed] of [["harbor-seal", 1.2], ["sea-otter", 0.9], ["african-penguin", 1.5], ["mallard", 0.8]] as const) {
        assert.equal(drainKind("paddle", "paddle", speed, abilitiesOf(slug)), "cruise", slug);
        assert.equal(drainKind("swim", "swim", speed, abilitiesOf(slug)), "cruise", slug);
        const m = paddleFor(slug, speed, 600);
        assert.ok(m.stamina > 0.75, `${slug} after 10 min at ${speed} m/s: ${m.stamina.toFixed(2)}`);
        assert.equal(m.lyingUntil, 0, slug);
    }
});

test("a swimmer's burst is swimming hard; a dog or a deer paddling still tires in under a minute or two", () => {
    assert.equal(drainKind("swim", "swim", 2.5, abilitiesOf("harbor-seal")), "swim");
    assert.equal(drainKind("paddle", "paddle", 0.6, abilitiesOf("domestic-dog")), "paddle");
    assert.equal(drainKind("paddle", "paddle", 1.2, abilitiesOf("red-deer")), "paddle");
    const dog = paddleFor("domestic-dog", 0.6, 120);
    assert.ok(dog.stamina < 0.1, `dog after 2 min paddling: ${dog.stamina.toFixed(2)}`);
});

test("worn out in the water it rests where it floats; on land it lies down", () => {
    assert.equal(restClip("paddle"), "rest");
    assert.equal(restClip("swim"), "rest");
    assert.equal(restClip("ground"), "lie");
    assert.equal(restClip("wade"), "lie");
    // (E = 0 still holds it for its rest, in the water as on land.)
    const m = stepMeters({stamina: 0.0001, exposure: 0, lyingUntil: 0}, {kind: "swim", s: 0.6, dt: 0.5, nowS: 100});
    assert.ok(signals(m, 100).lying);
});
