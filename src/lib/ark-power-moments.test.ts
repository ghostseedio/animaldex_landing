import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import full from "../../data/ark/power-behaviours.json";
import compact from "@/ark-scene/power-behaviours.json";
import {arkKindPower, arkPowerHowPlayed, arkPowerShownBy, arkRowPower, powerItems, powerMomentOf, powerText, POWER_ENGLISH} from "@/ark-scene/live/power-moments";
import {huntActOf, LIVE_HUNT_ACTS} from "@/ark-scene/hunt-acts";
import {arkMomentHook} from "@/lib/ark-clips/moment-copy";
import type {ArkLiveText} from "@/lib/ark-live-log";
import en from "@/data/locales/en.json";

const english = (en as unknown as {ark: ArkLiveText}).ark;

/**
 * POWERS IN THE ARK (coordinator 70, 12-05): each kind's Power matched honestly to a behaviour the Ark plays, with a
 * source; said in the live log only from the server's rows; "Power moment" in steering; lazy everywhere.
 */

type Full = {slug: string; name: string; power: string; on: string[]; how: string | null; source: string};
const rows = (full as unknown as {species: Full[]}).species;
const table = (compact as unknown as {species: Record<string, [string, string, string]>}).species;
const KEY = /^(hunt|court|contest|escape|recipe:[a-z_]+|defence:[a-z_]+)$/;

test("the map: every matched kind has its Power, a behaviour the Ark plays, a short 'how' and a source; the rest none", () => {
    assert.ok(rows.length > 500, "every kind with a Power and Ark behaviours read");
    for (const row of rows) {
        assert.ok(row.source.length > 10, row.slug);
        if (!row.on.length) {
            assert.equal(table[row.slug], undefined, `${row.slug}: no match, never said`);
            assert.match(row.source, /^none/);
            continue;
        }
        for (const key of row.on) assert.match(key, KEY, row.slug);
        assert.ok(row.how && row.how.length <= 110, row.slug);
        assert.match(row.source, /^Power “/, row.slug);
        const [power, on, how] = table[row.slug];
        assert.deepEqual([power, how], [row.power, row.how]);
        // (The full row's behaviours, and the rows that show them: a courtship or contest recipe's own rows.)
        assert.deepEqual(on.split(",").filter((key) => key !== "court" || row.on.includes("court")).filter((key) => key !== "contest"), row.on);
    }
    assert.ok(rows.some((row) => !row.on.length), "kinds with no honest match get none");
});

const withOn = (key: string) => Object.entries(table).find(([, [, on]]) => on.split(",").includes(key))?.[0];

test("a server meal names its hunter's Power when its Power is its hunt; a kind without one says nothing", () => {
    const hunter = withOn("hunt")!;
    assert.ok(hunter);
    const other = {id: "b", name: "Prey", model_slug: "x"};
    const meal = (slug: string) => ({id: 7, kind: "meal", at: "2026-12-05T00:00:00Z", animal: {id: "a", name: "Hunter", model_slug: slug, species_profile_id: "p", zone: "grassland"}, other});
    const items = powerItems([meal(hunter)], 0, () => false);
    assert.equal(items.length, 1);
    assert.equal(items[0].id, "power:7");
    assert.equal(items[0].say, "power");
    assert.equal(items[0].power?.name, table[hunter][0]);
    assert.equal(powerItems([meal("no-such-kind")], 0, () => false).length, 0);
    // (A forage meal, no prey: no hunt.)
    assert.equal(powerItems([{...meal(hunter), other: null}], 0, () => false).length, 0);
    // (Said once.)
    assert.equal(powerItems([meal(hunter)], 0, (key) => key === "power:7").length, 0);
});

test("a saved signature move of the matched recipe (its variant alike) names the Power; another recipe does not", () => {
    const [slug, [, on]] = Object.entries(table).find(([, [, o]]) => o.split(",").some((k) => k.startsWith("recipe:")))!;
    const recipe = on.split(",").find((k) => k.startsWith("recipe:"))!.slice(7);
    const row = (r: string) => ({id: 9, kind: "signature", at: "2026-12-05T00:00:00Z", animal: {id: "a", name: "It", model_slug: slug}, sig: {move: "display", recipe: r}});
    assert.ok(arkRowPower(row(recipe)));
    assert.ok(arkRowPower(row(`${recipe}~two`)));
    assert.ok(arkPowerShownBy(slug, `recipe:${recipe}~two`));
    assert.equal(arkRowPower(row("not_its_power_recipe")), null);
});

test("the line: English says the kind's own 'how'; other languages the translated line with the Power's name", () => {
    const slug = Object.keys(table)[0];
    const power = arkKindPower(slug)!;
    const line = {animal: "Komodo Dragon", say: "power" as const, power: {name: power.name, how: power.how}};
    const en = powerText(line, english, "en")!;
    assert.ok(en.startsWith("A Komodo Dragon shows "), en);
    assert.ok(en.includes(`${power.name}: ${power.how}`), en);
    const de = powerText(line, {...english, live: {...english.live, powerShown: "{aAnimal} zeigt Tierkraft: {power}"}}, "de")!;
    assert.ok(de.endsWith(`zeigt Tierkraft: ${power.name}`), de);
    assert.equal(powerText({animal: "x", say: "signature"}, english, "en"), null);
});

test("steering: the matched behaviour is a Power moment, in the reader's words; anything else is not", () => {
    const hunter = withOn("hunt")!;
    assert.equal(powerMomentOf(hunter, "hunt"), POWER_ENGLISH.powerMoment.replace("{power}", table[hunter][0]));
    assert.equal(powerMomentOf(hunter, "hunt", {powerMoment: "Momen kekuatan: {power}"}), `Momen kekuatan: ${table[hunter][0]}`);
    assert.equal(powerMomentOf(hunter, "recipe:not_a_recipe"), null);
    assert.equal(powerMomentOf("no-such-kind", "hunt"), null);
});

test("lazy: the map is reached only through import() from the live log, steering and the card's server read", () => {
    const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
    const controller = read("src/ark-scene/live/controller.ts");
    assert.doesNotMatch(controller, /^import[^\n]*power-moments/m);
    assert.match(controller, /import\("@\/ark-scene\/live\/power-moments"\)/);
    assert.match(read("src/ark-practice/practice-panel.tsx"), /import\("@\/ark-scene\/live\/power-moments"\)/);
    assert.match(read("src/ark-scene/control/index.ts"), /import\("@\/ark-scene\/live\/power-moments"\)/);
    assert.match(read("src/data/ark-species-card.ts"), /power-behaviours\.json/);
});

test("honest lines (12-05): a hunt whose kind's own act the page does not play says the plain line; one it plays says how", () => {
    const hunters = Object.keys(table).filter((slug) => table[slug][1].split(",").includes("hunt"));
    const played = hunters.find((slug) => {
        const act = huntActOf(slug);
        return act !== null && LIVE_HUNT_ACTS.has(act);
    });
    const unplayed = hunters.find((slug) => {
        const act = huntActOf(slug);
        return !act || !LIVE_HUNT_ACTS.has(act);
    })!;
    assert.ok(played && unplayed);
    const meal = (slug: string) => ({id: 11, kind: "meal", at: "2026-12-05T00:00:00Z", animal: {id: "a", name: "Hunter", model_slug: slug}, other: {id: "b", name: "Prey", model_slug: "x"}});
    assert.equal(arkRowPower(meal(played!))!.played, true);
    assert.equal(powerItems([meal(played!)], 0, () => false)[0].power?.how, table[played!][2]);
    const plain = powerItems([meal(unplayed)], 0, () => false)[0];
    assert.equal(plain.power?.how, null);
    assert.equal(powerText(plain, english, "en"), `A Hunter shows its lesson: ${table[unplayed][0]}`);
    // (The card's "how it shows here" likewise: none for a kind whose only match is a hunt not yet played.)
    const onlyHunt = hunters.find((slug) => table[slug][1] === "hunt" && !LIVE_HUNT_ACTS.has(huntActOf(slug) ?? ("none" as never)));
    if (onlyHunt) assert.equal(arkPowerHowPlayed(onlyHunt), null);
    assert.equal(arkPowerHowPlayed(played!), table[played!][2]);
    // (A clip of such a moment: its own hook, the tease plain.)
    const replay = {cast: [], species: {name: "Common Buzzard"}, feed: {}} as unknown as Parameters<typeof arkMomentHook>[1];
    assert.equal(arkMomentHook("hunt", replay, {power: {name: "Soaring Perspective", how: null, shows: "hunt"}}).tease, "Its lesson: Soaring Perspective");
    assert.equal(arkMomentHook("power", replay, {power: {name: "Poise", how: "stands still, then strikes", shows: "hunt"}}).tease, "Stands still, then strikes");
});
