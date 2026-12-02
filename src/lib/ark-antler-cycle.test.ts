import assert from "node:assert/strict";
import {test} from "node:test";
import {ANTLER_NONE, antlerOf, antlerState, antlerUniform, foldAntler, packAntler} from "@/ark-scene/antler-cycle";
import {LOOK_ALBEDO, LOOK_VERTEX, LOOK_VERTEX_DECLARATIONS} from "@/ark-scene/animal-look-shader";
import {packYoung} from "@/ark-scene/young-coat";

test("the antler cycle is only for the deer whose own row tells it", () => {
    for (const slug of ["eurasian-elk", "reindeer", "red-deer", "chital"]) assert.ok(antlerOf(slug), slug);
    for (const slug of ["fallow-deer", "white-tailed-deer", "javan-rusa-deer", "african-lion", null]) assert.equal(antlerOf(slug), null);
    assert.deepEqual(antlerUniform("african-lion").slice(3), [0]);
});

test("an elk bull's grow in velvet each summer and are gone from early winter; a cow has none", () => {
    const elk = antlerOf("eurasian-elk")!;
    const at = (m: number, sex: "male" | "female" = "male") => antlerState(elk, m, sex, "e1");
    assert.equal(at(6).phase, "velvet");
    assert.ok(at(6).code < at(8).code, "they grow over the summer");
    assert.equal(at(8).say, true);
    assert.equal(at(10).phase, "hard");
    for (const m of [12, 1, 2, 3, 4, 5]) assert.equal(at(m).code, ANTLER_NONE);
    for (let m = 1; m <= 12; m++) assert.equal(at(m, "female").phase, "bare");
});

test("reindeer: the males' are gone in winter while the females keep theirs (her sentence then)", () => {
    const r = antlerOf("reindeer")!;
    assert.equal(antlerState(r, 1, "male", "a").phase, "bare");
    const her = antlerState(r, 1, "female", "b");
    assert.equal(her.phase, "hard");
    assert.equal(her.say, true);
    assert.equal(antlerState(r, 7, "female", "b").say, false);
    assert.equal(antlerState(r, 7, "male", "a").phase, "hard");
});

test("red deer are in velvet the three months before their stored rut, hard in it", () => {
    const r = antlerOf("red-deer")!;
    assert.deepEqual(r.velvet, [6, 7, 8]);
    assert.equal(antlerState(r, 7, "male", "s").phase, "velvet");
    assert.equal(antlerState(r, 10, "male", "s").phase, "hard");
});

test("chital stags are each on their own year, so some are in hard antler every month", () => {
    const c = antlerOf("chital")!;
    const stags = Array.from({length: 24}, (_, k) => `stag-${k}`);
    for (let m = 1; m <= 12; m++) assert.ok(stags.some((id) => antlerState(c, m, "male", id).phase === "hard"), `month ${m}`);
    const phases = new Set(stags.map((id) => antlerState(c, 3, "male", id).phase));
    assert.ok(phases.size >= 2, "not in step");
    assert.deepEqual(antlerState(c, 3, "male", "stag-1"), antlerState(c, 3, "male", "stag-1"));
    assert.equal(antlerState(c, 3, "female", "hind").phase, "bare");
});

test("the code rides above the dust and the young coat, and the fold shrinks to the skull", () => {
    const y = packAntler(packYoung(0.4, 9), 15);
    assert.equal(Math.floor(y / 32), 15);
    assert.equal(Math.floor(y * 0.5) % 16, 9);
    assert.ok(Math.abs(y - 2 * Math.floor(y * 0.5) - 0.4) < 1e-9);
    assert.equal(packAntler(y, 3), y - 32 * 12);
    const cut: [number, number, number] = [0.3, -0.05, 0.32];
    assert.deepEqual(foldAntler([0.1, 0.5, 0.2], cut, 15), [0, 0.3, 0.32]);
    assert.deepEqual(foldAntler([0.1, 0.2, 0.2], cut, 15), [0.1, 0.2, 0.2]);
    assert.deepEqual(foldAntler([0.1, 0.5, 0.2], cut, 0), [0.1, 0.5, 0.2]);
    const grown = foldAntler([0.1, 0.5, 0.2], cut, 14);
    assert.ok(Math.abs(grown[1] - 0.5) < 1e-9);
    assert.match(LOOK_VERTEX_DECLARATIONS, /uniform vec4 arkAntler;/);
    assert.match(LOOK_VERTEX, /arkCoat\.y \/ 32\.0/);
    assert.match(LOOK_ALBEDO, /mod\(arkYoungAll, 16\.0\)/);
});

test("STRUGGLE: among deer only Rangifer's females carry antlers; a hind of any other antlered kind is drawn without them", async () => {
    const {antlerOf, antlerState, trainCode, antlerUniform, hindCutOf, ANTLER_NONE} = await import("@/ark-scene/antler-cycle");
    for (const slug of ["red-deer", "eurasian-elk", "chital"]) {
        const spec = antlerOf(slug)!;
        for (let month = 1; month <= 12; month++) assert.equal(antlerState(spec, month, "female", "0000c0c0-0000-4000-8000-000000000009").code, ANTLER_NONE, `${slug} ${month}`);
    }
    // (Reindeer: the cows keep theirs.)
    assert.equal(antlerState(antlerOf("reindeer")!, 1, "female", "0000c0c0-0000-4000-8000-000000000009").code, 0);
    // The antlered kinds with no cycle of their own: a hind's taken off by the same fold, the stag's as drawn.
    for (const slug of ["elk", "javan-rusa-deer", "marsh-deer", "pere-davids-deer", "white-tailed-deer", "roe-deer", "sambar-deer"]) {
        assert.ok(hindCutOf(slug), slug);
        assert.equal(trainCode(slug, "female"), ANTLER_NONE, slug);
        assert.equal(trainCode(slug, "male"), 0, slug);
        assert.equal(antlerUniform(slug)[3], 1, slug);
    }
    assert.equal(hindCutOf("reindeer"), null);
    assert.equal(hindCutOf("water-deer"), null);
});

test("STRUGGLE: mule deer hinds, the shadow's fold, and the cocks' long tails off the hens", async () => {
    const {hindCutOf, trainOf, trainCode, ANTLER_NONE} = await import("@/ark-scene/antler-cycle");
    const {ANTLER_FOLD, LOOK_VERTEX} = await import("@/ark-scene/animal-look-shader");
    assert.ok(hindCutOf("mule-deer"));
    // (The look pass and the shadow passes share one fold.)
    assert.ok(LOOK_VERTEX.includes(ANTLER_FOLD.trim()));
    const material = await import("fs").then((fs) => fs.readFileSync("src/ark-scene/animal-material.ts", "utf8"));
    assert.equal(material.split("${ANTLER_FOLD}").length - 1, 2, "the depth and the planar shadow materials");
    for (const slug of ["common-pheasant", "silver-pheasant", "red-junglefowl"]) {
        assert.ok(trainOf(slug), slug);
        assert.equal(trainCode(slug, "female"), ANTLER_NONE);
        assert.equal(trainCode(slug, "male"), 0);
    }
    assert.equal(trainOf("swinhoes-pheasant"), null);
});

test("STRUGGLE: the hens with their own maps (both levels), the folds that go with them, and no dim on top", async () => {
    const {SEX_COATS} = await import("@/ark-scene/sex-coat");
    const {trainCode, trainOf, ANTLER_NONE} = await import("@/ark-scene/antler-cycle");
    const {sexDim, sexLook} = await import("@/ark-scene/behaviour-recipes");
    const fs = await import("fs");
    for (const slug of ["mallard", "king-eider", "wood-duck", "mandarin-duck", "harlequin-duck", "common-pheasant", "golden-pheasant", "red-junglefowl", "northern-cardinal", "great-frigatebird", "superb-bird-of-paradise"]) {
        assert.ok(SEX_COATS.has(slug), slug);
        assert.equal(trainCode(slug, "female"), ANTLER_NONE, `${slug}: her map's mark`);
        assert.equal(trainCode(slug, "male"), 0, slug);
    }
    for (const slug of ["golden-pheasant", "wilsons-bird-of-paradise", "raggiana-bird-of-paradise"]) assert.ok(trainOf(slug), slug);
    for (const slug of ["twelve-wired-bird-of-paradise", "red-bird-of-paradise", "magnificent-bird-of-paradise"]) {
        assert.equal(trainOf(slug), null, slug);
        assert.ok(!SEX_COATS.has(slug), slug);
    }
    const hen = Array.from({length: 50}, (_, i) => `h${i}`).find((id) => sexLook(id, "northern-cardinal").sex === "female")!;
    assert.equal(sexDim(hen, "northern-cardinal"), 0);
    // (The far level's material takes the map too: no `level === "near"` gate on it.)
    const index = fs.readFileSync("src/ark-scene/index.ts", "utf8");
    assert.ok(index.includes(`sexCoat: !model.placeholder ? sexCoatUniforms(`));
});
