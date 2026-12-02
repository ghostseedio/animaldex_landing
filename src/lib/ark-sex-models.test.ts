/**
 * STRUGGLE (12-03): a kind whose females are drawn with a model of their own (`sex-models.ts`: the lioness). Who is female is
 * the engine's record; until the female model is in the model set she is drawn with her kind's; her behaviour keeps the kind's slug.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resetRecordedSexes, setRecordedSexes} from "@/ark-scene/behaviour-recipes";
import {drawnSlug, kindOfModel, SEX_MODELS} from "@/ark-scene/sex-models";
import {ownLyingRig} from "@/ark-scene/rig-clips";

test("STRUGGLE: a lioness is drawn with her own model once it is listed; the lion with his", () => {
    resetRecordedSexes();
    setRecordedSexes([{id: "she", sex: "f"}, {id: "he", sex: "m"}]);
    const listed = (slug: string) => slug === "african-lion-female";
    assert.equal(SEX_MODELS["african-lion"], "african-lion-female");
    assert.equal(drawnSlug("she", "african-lion", listed), "african-lion-female");
    assert.equal(drawnSlug("he", "african-lion", listed), "african-lion");
    // Not in the model set yet: her kind's model, as before.
    assert.equal(drawnSlug("she", "african-lion", () => false), "african-lion");
    // Any other kind: its own slug, whatever its sex.
    setRecordedSexes([{id: "hen", sex: "f"}]);
    assert.equal(drawnSlug("hen", "mallard", () => true), "mallard");
    // The look tables read her kind's.
    assert.equal(kindOfModel("african-lion-female"), "african-lion");
    assert.equal(kindOfModel("mallard"), "mallard");
    // Her baked rig lies in clips of its own.
    assert.ok(ownLyingRig("baked1", "african-lion-female"));
    resetRecordedSexes();
});

test("STRUGGLE: the scene draws and rigs by the drawn slug, its behaviour by the kind's", () => {
    const scene = readFileSync("src/ark-scene/index.ts", "utf8");
    assert.match(scene, /const drawn = drawSlug\(entry\);\n\s+const model = library\.get\(drawn\);/);
    assert.match(scene, /const rigFor = [^\n]+\n[^\n]+\n\s+const slug = model\.slug;/);
    assert.match(scene, /runtime\.see\(drawn, /);
    assert.ok(!scene.includes("groundedLevelBase(animal.model_slug"), "the drawn model's own base");
});
