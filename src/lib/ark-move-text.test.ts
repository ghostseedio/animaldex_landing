import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import behaviours from "@/ark-scene/behaviours.json";

/**
 * PC-FEEL (coordinator 70, 2026-12-04: "hop and fly data from the behaviour text, with quotes"): a kind hops, or an
 * insect of the walking plan flies, only by its own stored words, quoted in `data/ark/behaviour-profiles.json`
 * (`scripts/ark-move-text.mts`, `scripts/ark-profile-text.mts`).
 */
type Quote = {field: string; phrase: string};
type Profile = {slug: string; plan: string; move: string; moves: string[]; src: Record<string, unknown>};
const profiles = new Map(
    fs.readFileSync(path.join(process.cwd(), "data/ark/behaviour-profiles.json"), "utf8")
        .split("\n")
        .filter((line) => line.startsWith("{\"slug\":"))
        .map((line) => JSON.parse(line.replace(/,$/, "")) as Profile)
        .map((p) => [p.slug, p])
);
const rows = (behaviours as unknown as {species: Record<string, string>}).species;
const movesOf = (slug: string) => (rows[slug]?.split("|")[1] ?? "").split(",").filter(Boolean);
const HOP_PLANS = new Set(["quadruped", "primate", "amphibian", "lizard", "insect", "arachnid", "crustacean", "walking_bird"]);

test("PC-FEEL: every hop and insect flight from the text is quoted, on the right plans, and in the scene's table", () => {
    let hop = 0;
    let fly = 0;
    for (const p of Array.from(profiles.values())) {
        for (const [key, move] of [["move.hop", "hop"], ["move.fly", "fly"]] as const) {
            const quote = p.src[key] as Quote | {rule: string} | undefined;
            if (!quote || "rule" in quote) continue;
            assert.ok(quote.field && quote.phrase.length > 3, `${p.slug} ${key}`);
            assert.ok(p.moves.includes(move), `${p.slug}: ${key} without ${move}`);
            assert.ok(movesOf(p.slug).includes(move), `${p.slug}: ${move} missing in behaviours.json`);
            assert.doesNotMatch(p.slug, /caterpillar|larva|grub|maggot|inchworm|silkworm|hornworm/, `${p.slug}: a larva ${move}s`);
            if (move === "hop") {
                hop++;
                assert.ok(HOP_PLANS.has(p.plan), `${p.slug}: hop on plan ${p.plan}`);
                assert.match(quote.phrase, /\b(hop|jump|leap|bound|spring)/i, p.slug);
            } else {
                fly++;
                assert.equal(p.plan, "insect", p.slug);
                assert.match(quote.phrase, /\b(fl(y|ies|ying|ew|own)|flights?|wing|airborne|in the air)\b/i, p.slug);
            }
        }
    }
    // (2026-12-04: 84 hop, 22 fly.)
    assert.ok(hop >= 70 && fly >= 15, `hop ${hop}, fly ${fly}`);
});

test("PC-FEEL: the text's own words decide, including where it says no", () => {
    const quoted = (slug: string, key: string) => (assert.ok(profiles.has(slug), slug), profiles.get(slug)!.src[key] as Quote | undefined)?.phrase ?? null;
    // Its own words.
    assert.match(quoted("candy-striped-leafhopper", "move.hop")!, /Jumps explosively/);
    assert.match(quoted("cat-flea", "move.hop")!, /jumps/);
    assert.match(quoted("goliath-beetle", "move.fly")!, /flying/);
    assert.match(quoted("giant-water-bug", "move.fly")!, /fly between ponds/);
    // Where the text says otherwise: "walks rather than hops", "a poor jumper", "seldom jumps", "rather than leaping".
    for (const slug of ["turtle-frog", "bontebok", "ant-mimicking-spider", "fat-tailed-dwarf-lemur", "surinam-toad"]) assert.equal(quoted(slug, "move.hop"), null, slug);
    // Another kind's flight ("when pollinators fly", "visited by flies"), a name ("Spanish fly"), a worker ant's or termite's
    // castes ("nuptial flights").
    for (const slug of ["spiny-flower-mantis", "ant-mimic-mantis", "blister-beetle", "driver-ant", "carpenter-ant"]) assert.equal(quoted(slug, "move.fly"), null, slug);
});
