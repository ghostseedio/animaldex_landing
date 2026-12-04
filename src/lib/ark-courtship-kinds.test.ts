/**
 * COURTSHIP DISPLAYS FOR MORE KINDS (ARK-FOOD 12-04, scripts/ark-court-profiles.mts): a kind with no courtship recipe of
 * its own gets its family's cited courtship (`court.json`); its own row always wins; families whose courtship is song,
 * flight, feeding or scent keep the call.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {COURT_DISPLAY_RECIPES, courtDisplayOf, courtshipOf, COURT_PLAIN, signatureIds} from "@/ark-control/behaviours";
import {COURT_RECIPES, courtPlan, courtRecipeOf} from "@/ark-scene/live-courts";
import {TEMPLATES} from "@/ark-scene/recipe-templates";
import court from "@/ark-scene/court.json";
import profiles from "../../data/ark/court-profiles.json";

const COURT = court as Record<string, string>;

test("court.json: a known courtship template for each kind, only where its own row has none, each with its source", () => {
    assert.deepEqual([...COURT_RECIPES], [...COURT_DISPLAY_RECIPES]);
    assert.ok(Object.keys(COURT).length > 300, String(Object.keys(COURT).length));
    for (const [slug, recipe] of Object.entries(COURT)) {
        assert.ok((COURT_DISPLAY_RECIPES as readonly string[]).includes(recipe) && TEMPLATES[recipe], `${slug}: ${recipe}`);
        assert.ok(!signatureIds(slug).some((r) => (COURT_DISPLAY_RECIPES as readonly string[]).includes(r.id)), `${slug} has its own`);
    }
    for (const p of profiles.profiles) assert.ok(p.prior.length > 10 && COURT[p.slug] === p.recipe, p.slug);
});

test("courtshipOf: its own row first, then its family's; song, scent and flight courtships keep the call", () => {
    assert.equal(courtshipOf("blue-crane"), "court_dance", "a crane's own dance");
    assert.equal(courtshipOf("muscovy-duck"), "court_display", "Anatidae: Lorenz 1941");
    assert.equal(courtshipOf("common-seahorse"), "court_dance", "Syngnathidae: the greeting dance");
    assert.equal(courtshipOf("white-tailed-deer"), "court_display", "Cervidae: Walther 1984");
    assert.equal(courtshipOf("dromedary-camel"), "court_display", "the bull's dulla");
    for (const slug of ["llama", "common-frog", "red-fox"]) assert.equal(courtshipOf(slug), null, slug);
    assert.equal(courtRecipeOf("muscovy-duck", "court"), "court_display", "the wild courtship reads the same");
    assert.equal(courtDisplayOf("common-frog").id, COURT_PLAIN, "a frog calls");
});

test("a lizard's courtship: head-bob and push-ups to her, then his side shown; Court's display is his part, at most 16 s", () => {
    assert.equal(courtshipOf("western-fence-lizard"), "court_headbob");
    const shown = courtDisplayOf("western-fence-lizard");
    assert.equal(shown.id, "court_headbob");
    assert.ok(shown.seconds > 0 && shown.seconds <= 16, JSON.stringify(shown));
    const a = {x: 0, z: 0, base: 0, yaw: 0, length: 0.25};
    const b = {x: 3, z: 0, base: 0, yaw: Math.PI, length: 0.22};
    const plan = courtPlan({kind: "court", recipe: "court_headbob", accepted: true, a, b, walkA: 0.6, walkB: 0.6, runB: 2, seed: "k"});
    assert.ok(plan.phases.some((p) => p.a.state === "pushup"), "he bobs");
    assert.ok(!plan.phases.some((p) => p.b.state === "pushup"), "she watches");
});
