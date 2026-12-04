/**
 * EATING gap H (owner 12-05, lane RIG-FIX): an elephant plucks with its trunk and curls it up to its mouth (`trunk-feed.ts`).
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {TRUNK_PERIOD_S, TRUNK_SHAPES, trunkBend, trunkChannel, trunkCurlAt, trunkFeeding, trunkShapeOf} from "@/ark-scene/trunk-feed";
import {CHEW_STYLES, chewChannel} from "@/ark-scene/chew";
import {mouthOf, setMouths} from "@/ark-scene/meal-mouth";

const mouths = JSON.parse(readFileSync("src/ark-scene/mouths.json", "utf8")) as {species: Record<string, number[]>};
setMouths(mouths.species);

test("the elephants aboard have their trunks; nobody else", () => {
    for (const slug of ["asian-elephant", "sri-lankan-elephant"]) assert.ok(trunkShapeOf(slug), slug);
    for (const slug of ["domestic-horse", "tapir", "bairds-tapir", "elephant-shrew", "elephant-hawk-moth"]) assert.equal(trunkShapeOf(slug), null, slug);
});

test("hanging, it is not moved; curled fully, its tip is back up at its mouth, under the chin", () => {
    for (const [slug, shape] of Object.entries(TRUNK_SHAPES)) {
        const [y0, zA, , , zCut, L] = shape;
        const tip = {x: 0, y: y0 - L, z: zA};
        const still = trunkBend(tip, shape, 0);
        assert.ok(Math.abs(still.y - tip.y) < 1e-9 && Math.abs(still.z - tip.z) < 1e-9 && still.x === 0);
        const up = trunkBend(tip, shape, 1);
        const mouth = mouthOf(slug)!;
        assert.ok(Math.abs(up.y - mouth.centre[1]) < 0.06, `${slug} tip ${up.y.toFixed(3)} at the mouth's height ${mouth.centre[1]}`);
        assert.ok(up.z < zA && Math.abs(up.z - mouth.centre[2]) < 0.06, `${slug} tip ${up.z.toFixed(3)} back at the mouth ${mouth.centre[2]}`);
        // Its root, the face, the tusks above it and the forelegs behind the cut are never moved.
        for (const p of [{x: 0, y: y0 + 0.01, z: zA}, {x: 0, y: y0 - 0.02, z: zA}, {x: 0.1, y: y0 - L * 0.9, z: zCut - 0.01}]) assert.deepEqual(trunkBend(p, shape, 1), p);
        // Bent, the trunk keeps its length (its axis's points as far apart along it).
        const a = trunkBend({x: 0, y: y0 - L * 0.5, z: zA}, shape, 0.6);
        const b = trunkBend({x: 0, y: y0 - L * 0.5 - 0.01, z: zA}, shape, 0.6);
        assert.ok(Math.abs(Math.hypot(a.y - b.y, a.z - b.z) - 0.01) < 1e-6);
    }
});

test("a trunkful every few seconds at a bite or a meal: at the food, up, at the mouth, down; never asleep", () => {
    let up = 0, down = 0, last = trunkCurlAt(0, 0.3), rises = 0;
    const dt = 0.01;
    for (let t = 0; t < 600; t += dt) {
        const c = trunkCurlAt(t, 0.3);
        assert.ok(c >= 0 && c <= 1);
        assert.ok(Math.abs(c - last) < 0.03, "no jump");
        if (c >= 0.999) up++;
        if (c <= 0.001) down++;
        if (c > 0.5 && last <= 0.5) rises++;
        last = c;
    }
    assert.equal(rises, 600 / TRUNK_PERIOD_S);
    assert.ok(down > up, "longer at the food than at the mouth");
    assert.ok(trunkFeeding({beat: "bite", doing: "graze", meal: null, asleep: false}));
    assert.ok(trunkFeeding({beat: "bite", doing: "browse", meal: null, asleep: false}));
    assert.ok(trunkFeeding({beat: null, doing: null, meal: "eating", asleep: false}));
    assert.ok(!trunkFeeding({beat: "chew", doing: "graze", meal: null, asleep: false}), "it chews between trunkfuls");
    assert.ok(!trunkFeeding({beat: "bite", doing: "graze", meal: null, asleep: true}));
});

test("the channel: past the jaw's styles, read by the shader's own branch as trunkBend", () => {
    const w = trunkChannel(0.5);
    const k = -w - 1;
    assert.equal(Math.floor(k), CHEW_STYLES.length, "the style after the jaw's six");
    assert.ok(Math.abs((k - Math.floor(k)) / 0.99 - 0.5) < 1e-9);
    assert.equal(trunkChannel(0), 0);
    for (const s of CHEW_STYLES) assert.ok(chewChannel(s, 1) > w - 1 && chewChannel(s, 1) >= -(1 + CHEW_STYLES.length));
    const src = readFileSync("src/ark-scene/animal-material.ts", "utf8");
    const jaw = src.slice(src.indexOf("const JAW_VERTEX"), src.indexOf("`;", src.indexOf("const JAW_VERTEX")));
    assert.ok(jaw.indexOf("chewStyle > 5.5") < jaw.indexOf("chewStyle > 4.5"), "the trunk's branch before the rasp's");
    assert.ok(/arkTrunkX\.z > 0\.5/.test(jaw) && /float trTh = 3\.14159265 \* chewGain;/.test(jaw));
    assert.ok(/uniform vec4 arkTrunk;/.test(src) && /uniform vec4 arkTrunkX;/.test(src));
});
