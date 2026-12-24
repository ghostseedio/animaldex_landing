import assert from "node:assert/strict";
import {existsSync, readFileSync} from "node:fs";
import {test} from "node:test";
import {InstancedBufferAttribute, BufferGeometry} from "three";
import {meetsAsItself} from "@/ark-scene/lite/meet-look";
import {paintReady, petPaintUniforms, setPaint} from "@/ark-scene/pet-paint";
import {PAINT_BODIES} from "@/ark-scene/pet-paint-bodies";
import {PAINT_COLOUR_LIST, PAINT_PATTERNS, paintUnvary, paintVary, petLookOf} from "@/ark-scene/pet-paint-code";
import {coatDraw, coatVary} from "@/ark-scene/pet-coat-colour";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";

const look = {body: "village-dog-fawn", own: false, main: "black", second: "tan", third: null, pattern: "solid", on: "0033013100030302", length_m: 0.65};

test("a look packs into two whole numbers a float holds, and comes back the same", () => {
    let n = 0;
    for (const main of PAINT_COLOUR_LIST) for (const pattern of PAINT_PATTERNS) {
        const on = Array.from({length: 16}, (_, i) => (i * 7 + n) % 4).join("");
        const [x, y, z] = paintVary(petLookOf({look: {...look, main, second: "lilac", third: "black", pattern, on}})!);
        assert.equal(x, 0);
        assert.equal(Math.fround(y), y);
        assert.equal(Math.fround(z), z);
        assert.ok(z < 0, "as a coat, the plain variation skips it");
        assert.deepEqual(paintUnvary(y, z), {main, second: "lilac", third: "black", pattern, on});
        n++;
    }
    const all = petLookOf({look: {...look, main: "lilac", second: "lilac", third: "lilac", pattern: "patches", on: "3".repeat(16)}})!;
    assert.equal(Math.fround(paintVary(all)[2]), -(2 ** 24));
});

test("an older coat is never taken for a look: its x is never within 0.02 of a whole turn", () => {
    for (let white = 0; white <= 1.0001; white += 0.05) {
        const x = coatVary(coatDraw({base: "#33261a", second: null, white: Math.min(white, 1)}))[0];
        assert.ok(Math.abs(x - Math.round(x)) >= 0.02, `white ${white}: ${x}`);
    }
});

test("only a whole, known look is taken", () => {
    assert.ok(petLookOf({look}));
    for (const bad of [null, {}, {look: null}, {look: []}, {look: {...look, main: "pink"}}, {look: {...look, body: "red-fox"}}, {look: {...look, body: "constructor"}}]) assert.equal(petLookOf(bad), null);
    assert.equal(petLookOf({look: {...look, on: "9"}})!.on, "0".repeat(16));
    assert.equal(petLookOf({look: {...look, length_m: 40}})!.length, null);
    assert.equal(petLookOf({look: {...look, second: "pink"}})!.second, null);
});

test("the read's look gives the animal its body and size; its name and kind stay", () => {
    const row = {id: "a", name: "Domestic Dog", species_profile_id: "s", model_slug: "domestic-dog", zone: "farm_garden", arrived_at: "2026-12-24T00:00:00Z", mine: true};
    const animals = decodeArkSnapshot({voyage: {id: "v", started_at: "2026-11-01T00:00:00Z"}, animals: [{...row, coat: {base: "#262322", second: null, white: 0.2, look}}, {...row, id: "b"}]} as never)?.animals ?? [];
    assert.equal(animals.length, 2);
    assert.equal(animals[0].model_slug, "village-dog-fawn");
    assert.equal(animals[0].name, "Domestic Dog");
    assert.equal(animals[0].length_m, 0.65);
    assert.equal(animals[1].model_slug, "domestic-dog");
    assert.equal(animals[1].look, undefined);
});

test("a painted animal waits for its map; a plain one, its body's own coat or a body published again do not", () => {
    const model = PAINT_BODIES["domestic-cat"].model;
    const cat = petLookOf({look: {...look, body: "domestic-cat"}})!;
    assert.equal(paintReady("domestic-cat", null, model, "/x"), true);
    assert.equal(paintReady("domestic-cat", {...cat, own: true}, model, "/x"), true);
    assert.equal(paintReady("domestic-cat", cat, "another", "/x"), true);
    assert.equal(petPaintUniforms("red-fox", "x", "/x"), null);
});

test("an animal in its body's own coat is not turned from its photo's colours; a painted one carries its look", () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("arkVary", new InstancedBufferAttribute(new Float32Array([0.03, 0.9, 1.1, 5, 0.03, 0.9, 1.1, 5]), 4));
    const dog = petLookOf({look})!;
    setPaint(geometry, 0, "village-dog-fawn", dog);
    setPaint(geometry, 1, "village-dog-fawn", {...dog, own: true});
    const array = Array.from(geometry.getAttribute("arkVary").array);
    assert.deepEqual(array.slice(0, 3), paintVary(dog));
    assert.equal(array[3], 5, "its seed is kept");
    assert.deepEqual(array.slice(4, 8), [0, 1, 1, 5]);
});

test("every body's map is there, and the first meeting is for the animal in the photo", () => {
    for (const [slug, {map}] of Object.entries(PAINT_BODIES)) assert.ok(existsSync(`public/ark/assets/v1/paint/${slug}.${map}.webp`), slug);
    assert.equal(meetsAsItself({model_slug: "village-dog-fawn", scientific_name: "Canis familiaris"}), false);
    assert.equal(meetsAsItself({model_slug: "village-dog-fawn", scientific_name: "Canis familiaris", look: petLookOf({look})}), true);
});

test("the GLSL and the TSL paint alike: the same steps with the same numbers", () => {
    const steps = (file: string) => Array.from(readFileSync(file, "utf8").matchAll(/(?:smoothstep|less)\((\d\.\d+|\d\.?\d*), (\d\.\d+|\d)/g), (m) => `${Number(m[1])},${Number(m[2])}`).sort();
    const glsl = steps("src/ark-scene/pet-paint.ts");
    assert.ok(glsl.length > 20);
    assert.deepEqual(steps("src/ark-scene/gpu/webgpu/ports/look/pet-paint.ts"), glsl);
});
