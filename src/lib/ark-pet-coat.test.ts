import assert from "node:assert/strict";
import {existsSync, readFileSync} from "node:fs";
import test from "node:test";
import {BLACK_FLOOR, arkCoatOf, coatDraw, coatUnvary, coatVary, drawnColour, hexToLab, isGinger, labToRgb, recoloured} from "@/ark-scene/pet-coat-colour";
import {COAT_MAPS, petCoatUniforms} from "@/ark-scene/pet-coat";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import fixtureV2 from "@/ark-scene/fixtures/snapshot-v2.json";

// Real coat colours read from aboard pets' capture photos (lane COATS' review sheet, colours only).
const GINGER = ["#cca872", "#d7b28a", "#a47041", "#996631"];
const TABBY_AND_WHITE = "#4c453e";
const GREY_TABBY = "#5f4e4c";
const BLACK = ["#28221c", "#1f2027"];
const WHITE = "#c5c7c8";

test("the read's coat is checked: two #rrggbb colours (second may be null), white clamped 0-1", () => {
    assert.deepEqual(arkCoatOf({base: "#4C453E", second: null, white: 0.16}), {base: "#4c453e", second: null, white: 0.16});
    assert.deepEqual(arkCoatOf({base: "#1e1717", second: "#6c3d27", white: 3}), {base: "#1e1717", second: "#6c3d27", white: 1});
    assert.equal(arkCoatOf({base: "red", white: 0}), null);
    assert.equal(arkCoatOf({miss: "no_subject"}), null);
    assert.equal(arkCoatOf(null), null);
    assert.equal(arkCoatOf([1]), null);
    assert.deepEqual(arkCoatOf({base: "#202020", second: "nope", white: "x"}), {base: "#202020", second: null, white: 0});
});

test("ginger and golden coats keep the kind's own skin; no other coat does", () => {
    for (const hex of GINGER) assert.equal(isGinger(hex), true, hex);
    for (const hex of [TABBY_AND_WHITE, GREY_TABBY, WHITE, ...BLACK, "#2e1d1a", "#6c3d27"]) assert.equal(isGinger(hex), false, hex);
    assert.equal(coatDraw({base: "#a47041", second: null, white: 0.53}).keep, true);
});

test("a red dog with a darker saddle is its own warm coat, not hard patches on the kind's skin; a piebald ginger keeps them", () => {
    assert.equal(coatDraw({base: "#c67453", second: "#623222", white: 0.02}).keep, false);
    assert.equal(coatDraw({base: "#c67453", second: "#623222", white: 0.4}).keep, true);
    assert.equal(coatDraw({base: "#cca872", second: null, white: 0.16}).keep, true);
});

test("a light coat is never drawn lighter than its photo", () => {
    for (const hex of ["#8a806c", "#cdc5bc", "#7b828c", "#af9c78"]) assert.ok(hexToLab(rgbHex(drawnColour(hex)))[0] <= hexToLab(hex)[0] + 0.5, hex);
});

test("a mid-tone is lifted to a mid brown-grey; white stays as it is", () => {
    const lifted = hexToLab(rgbHex(drawnColour(TABBY_AND_WHITE)))[0];
    assert.ok(lifted > 38 && lifted < 45, `#4c453e drawn at L ${lifted}`);
    assert.ok(Math.abs(hexToLab(rgbHex(drawnColour(WHITE)))[0] - hexToLab(WHITE)[0]) < 1, WHITE);
});

test("black fur is drawn as a deep charcoal that shows its form, never a flat black blob (the owner, 2026-12-04)", () => {
    // Two live dogs read at L 6 and L 19.5, and the black cats above, and pure black.
    const blacks = ["#000000", "#121110", "#302b27", ...BLACK];
    for (const hex of blacks) {
        const l = hexToLab(rgbHex(drawnColour(hex)))[0];
        assert.ok(l >= BLACK_FLOOR - 0.5 && l <= 25.5, `${hex} drawn at L ${l}`);
    }
    // Darker stays darker (no two blacks swap), and the floor meets the lift with no step.
    const drawn = (l: number) => hexToLab(rgbHex(drawnColour(rgbHex(labToRgb([l, 0, 0])))))[0];
    let last = -1;
    for (let l = 0; l <= 34; l += 1) {
        const d = drawn(l);
        assert.ok(d >= last - 0.6, `L ${l} drawn at ${d}, under L ${l - 1}'s ${last}`);
        assert.ok(d - last < 3.5 || l === 0, `a step at L ${l}: ${last} to ${d}`);
        last = d;
    }
});

test("a near-neutral grey keeps a little warmth and is never mauve or lilac", () => {
    for (const hex of [GREY_TABBY, "#9b8c8b", "#8f7e75", "#7b828c"]) {
        const [, a, b] = hexToLab(rgbHex(drawnColour(hex)));
        const hue = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
        assert.ok(hue > 40 && hue < 75 && Math.hypot(a, b) >= 3 && Math.hypot(a, b) <= 12, `${hex}: hue ${hue}`);
    }
    // A purple-ish grey is turned warm, not left mauve.
    const [, ap, bp] = hexToLab(rgbHex(drawnColour("#5a4d5c")));
    const hp = ((Math.atan2(bp, ap) * 180) / Math.PI + 360) % 360;
    assert.ok(hp > 40 && hp < 75, `#5a4d5c: hue ${hp}`);
});

test("the coat rides in arkVary exactly, a Power's whole turns added after", () => {
    const draw = coatDraw({base: "#1e1717", second: "#6c3d27", white: 0.32});
    const [x, y, z] = coatVary(draw);
    assert.ok(z < 0, "a coat says so with a negative z");
    // Float32, as the attribute stores them.
    const f = new Float32Array([x + 3, y, z]);
    const back = coatUnvary(f[0], f[1], f[2])!;
    assert.deepEqual(back.base, draw.base);
    assert.deepEqual(back.second, draw.second);
    assert.equal(back.keep, false);
    assert.ok(Math.abs(back.white - 0.32) < 0.002);
    const ginger = coatVary(coatDraw({base: "#cca872", second: null, white: 0}));
    const g = coatUnvary(ginger[0] + 1, ginger[1], ginger[2])!;
    assert.equal(g.keep, true);
    assert.equal(g.white, 0);
    assert.deepEqual(g.second, g.base, "no second colour: patches the base's own");
    assert.equal(coatUnvary(0.1, 1, 1), null, "a plain animal's variation is not a coat");
});

test("the snapshot carries a coat only when the server sent a good one", () => {
    const raw = structuredClone(fixtureV2) as {animals: Array<Record<string, unknown>>};
    raw.animals[0].coat = {base: "#4c453e", second: null, white: 0.16};
    raw.animals[1].coat = {miss: "gated", v: 1};
    const snapshot = decodeArkSnapshot(raw)!;
    const first = snapshot.animals.find((a) => a.id === raw.animals[0].id)!;
    const second = snapshot.animals.find((a) => a.id === raw.animals[1].id)!;
    assert.deepEqual(first.coat, {base: "#4c453e", second: null, white: 0.16});
    assert.equal("coat" in second, false);
});

test("a coat map is drawn on the model version it was made for only: the newest or the one before it", () => {
    for (const [slug, made] of Object.entries(COAT_MAPS)) {
        for (const {version} of made) assert.ok(existsSync(new URL(`../../public/ark/assets/v1/coats/${slug}.${version}.png`, import.meta.url)), `${slug}.${version}`);
    }
    for (const slug of ["domestic-cat", "domestic-dog"]) {
        const worn = (level: "near" | "far", version: string | null) => petCoatUniforms(slug, level, version, "/ark/assets/v1")!;
        const [now, before] = COAT_MAPS[slug];
        assert.equal(worn("near", now.version).arkCoatSkinLum.value, now.skinLum);
        assert.equal(worn("far", before.version).arkCoatSkinLum.value, before.skinLum);
        assert.notEqual(worn("near", now.version), worn("near", before.version), "a map each");
        assert.equal(worn("near", "0123456789ab"), worn("near", null), "another version: the plain form, no map");
    }
    assert.equal(petCoatUniforms("bengal-tiger", "near", COAT_MAPS["domestic-cat"][0].version, "/ark/assets/v1"), null);
});

test("a pet in a coat of its own talks in its own figure: the talking model has only its kind's colours", () => {
    const coat = (base: string, white = 0, second: string | null = null) => ({base, second, white});
    for (const slug of ["domestic-cat", "domestic-dog"]) {
        for (const worn of [coat("#28221c"), coat("#8b8d90"), coat("#c5c7c8"), coat("#28221c", 0.4)]) assert.equal(recoloured(slug, worn), true, `${slug} ${worn.base}`);
        // A ginger is its kind's skin; its white is not.
        assert.equal(recoloured(slug, coat("#a47041")), false);
        assert.equal(recoloured(slug, coat("#a47041", 0.4)), true);
        assert.equal(recoloured(slug, null), false);
        assert.equal(recoloured(slug, undefined), false);
    }
    assert.equal(recoloured("domestic-cat-black", coat("#28221c")), false, "a look of its own keeps its own colours");
    assert.equal(recoloured("bengal-tiger", coat("#28221c")), false);
    // The scene asks in one place, and nowhere puts the talking model there without asking.
    const scene = readFileSync(new URL("../ark-scene/index.ts", import.meta.url), "utf8");
    assert.match(scene, /return recoloured\(animal\.model_slug, animal\.coat\) \? null : actor;/);
    assert.match(scene, /const actor = actorFor\(animal\);\n\s+if \(actor\) \{[\s\S]{0,1200}?actor\.root\.visible = true;/);
    assert.equal(scene.split("actor.root.visible = true").length, 2);
});

test("both renderers leave the painted eyes their own colour, and shut them with lids of the coat's", () => {
    const read = (file: string) => readFileSync(new URL(`../ark-scene/${file}`, import.meta.url), "utf8");
    const webgl = read("pet-coat.ts"), webgpu = read("gpu/webgpu/ports/look/animal-look.ts");
    assert.match(webgl, /c = mix\(arkSkin, c, smoothstep\(0\.03, 0\.14, m\.a\)\);/);
    assert.match(webgpu, /c\.assign\(mix\(skin, c, smoothstep\(0\.03, 0\.14, map\.a\)\)\);/);
    assert.match(webgl, /arkCoatLid = vec4\(arkCoatShade\(arkBase, 0\.9\), 1\.0\);/);
    assert.match(webgpu, /lid\.assign\(vec4\(coatShade\(base, float\(0\.9\)\), 1\)\);/);
    assert.match(read("animal-look-shader.ts"), /#ifdef ARK_PET_COAT[^#]*arkLid = arkCoatLid\.rgb;\n#endif/);
});

function rgbHex([r, g, b]: [number, number, number]) {
    return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}
