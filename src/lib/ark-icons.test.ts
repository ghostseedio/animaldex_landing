import assert from "node:assert/strict";
import test from "node:test";
import {ARK_ICON_AGAIN_MS, ARK_ICON_TRIES, ARK_PLACEHOLDER_ICON, arkIconFallback, arkIconUrl, arkPlaceholderSlug, noteArkIconless} from "@/ark-scene/placeholder-icon";
import {buildArtworkIndex} from "@/data/species-artwork-resolution";
import {arkIconAlias, arkIconKeys, arkIconlessSlugs, arkNoIcon, type ArkIconProfile} from "@/lib/ark-icons";
import {arkIconAudit} from "@/lib/ark-icon-audit";

test("ark icons: the species with no <slug>.webp of their own in the bucket's listing, each once, sorted", () => {
    const artwork = buildArtworkIndex(["red-fox.webp", "bengal-tiger.webp", "lion-vs-tiger.webp", "pig.webp"]).bySlug;
    const animals = [
        {model_slug: "red-fox"},
        {model_slug: "tiger"},
        {model_slug: "domestic-pig"},
        {model_slug: "tiger"},
        {model_slug: "axolotl"},
        {model_slug: arkPlaceholderSlug("sp-1", "Mystery")}
    ];
    // A relative's file (bengal-tiger) or an alias's (pig) is not the species' own: the Ark asks for `<slug>.webp` only.
    // A placeholder asks for nothing, so it is never listed.
    assert.deepEqual(arkIconlessSlugs(animals, artwork), ["axolotl", "domestic-pig", "tiger"]);
    assert.deepEqual(arkIconlessSlugs([], artwork), []);
});

test("ark icons: a species the server said has no art is the generic figure; the rest are asked for", () => {
    const fox = arkIconUrl("red-fox");
    assert.match(fox, /\/storage\/v1\/object\/public\/animals\/red-fox\.webp$/);
    // Nothing said yet (an older server, the listing unavailable): every icon is asked for, as before.
    assert.notEqual(arkIconUrl("axolotl"), ARK_PLACEHOLDER_ICON);
    noteArkIconless(["axolotl", 7, null]);
    assert.equal(arkIconUrl("axolotl"), ARK_PLACEHOLDER_ICON);
    assert.equal(arkIconUrl("red-fox"), fox);
    // An answer without the field keeps what the last one said; the next answer replaces it (an icon uploaded since).
    noteArkIconless(undefined);
    assert.equal(arkIconUrl("axolotl"), ARK_PLACEHOLDER_ICON);
    noteArkIconless([]);
    assert.notEqual(arkIconUrl("axolotl"), ARK_PLACEHOLDER_ICON);
    assert.equal(arkIconUrl(arkPlaceholderSlug("sp-1", "Mystery")), ARK_PLACEHOLDER_ICON);
});

const manta = {landing_page_slug: "manta-ray", normalized_identity_key: "manta_ray", display_name: "Giant Oceanic Manta Ray", animal_name: "Giant Oceanic Manta Ray", refined_identity: "Giant Oceanic Manta Ray", scientific_name: "Mobula birostris"};

test("ark icons: the names a species' icon may be filed under, best first, each once", () => {
    assert.deepEqual(arkIconKeys(manta), ["manta-ray", "manta_ray", "giant-oceanic-manta-ray", "mobula-birostris"]);
    // The apostrophe is dropped or a hyphen (`pallass-cat`, `harris-s-hawk` are both in the bucket); nothing else is guessed.
    assert.deepEqual(arkIconKeys({display_name: "Harris's Hawk", scientific_name: null}), ["harriss-hawk", "harris-s-hawk"]);
    assert.deepEqual(arkIconKeys({landing_page_slug: null, display_name: 7}), []);
});

test("ark icons: a species whose art is under another of its own names is found; a relative's or a composite is not", () => {
    const artwork = buildArtworkIndex(["manta-ray.webp", "bengal-tiger.webp", "lion-vs-tiger.webp", "felis-catus.webp", "tiger-vs-mantas.webp"]);
    assert.equal(arkIconAlias([manta], artwork), "manta-ray");
    // The page slug comes first; the identity key and the names follow.
    assert.equal(arkIconAlias([{normalized_identity_key: "felis_catus"}, {scientific_name: "Felis catus"}], artwork), "felis-catus");
    assert.equal(arkIconAlias([{display_name: "Tiger"}], artwork), null, "bengal-tiger is a relative");
    assert.equal(arkIconAlias([{display_name: "Lion vs Tiger"}], artwork), null, "a matchup is not a species' art");
    assert.equal(arkIconAlias([], artwork), null);
});

test("ark icons: a species' page slug resolves as the catalog resolves it (spellings, aliases, the closest relative)", () => {
    const artwork = buildArtworkIndex(["rock-pigeon.webp", "bengal-tiger.webp", "pig.webp", "secretarybird.webp", "lion-vs-tiger.webp"]);
    // Domestic Pigeon: Ark slug `domestic-pigeon`, page `rock-pigeon` (owner report 2026-11-20).
    assert.equal(arkIconAlias([{landing_page_slug: "rock-pigeon", display_name: "Domestic Pigeon"}], artwork), "rock-pigeon");
    // `/animals/tiger` shows the Bengal tiger, so the Ark does; a name (not the page) is still matched exactly.
    assert.equal(arkIconAlias([{landing_page_slug: "tiger"}], artwork), "bengal-tiger");
    assert.equal(arkIconAlias([{landing_page_slug: "domestic-pig"}], artwork), "pig");
    assert.equal(arkIconAlias([{landing_page_slug: "secretary-bird"}], artwork), "secretarybird");
    assert.equal(arkIconAlias([{landing_page_slug: "lion"}], artwork), null, "a matchup is not a species' art");
});

test("ark icons: noIcon carries [slug, file] for an aliased species and the bare slug for one with no art anywhere", () => {
    assert.deepEqual(arkNoIcon(["axolotl", "giant-oceanic-manta-ray"], new Map([["giant-oceanic-manta-ray", "manta-ray"]])), ["axolotl", ["giant-oceanic-manta-ray", "manta-ray"]]);
    assert.deepEqual(arkNoIcon([], new Map()), []);
});

test("ark icons: the page asks for an aliased species' file, never the generic figure, and a bare slug stays the figure", () => {
    noteArkIconless(["axolotl", ["giant-oceanic-manta-ray", "manta-ray"]]);
    assert.match(arkIconUrl("giant-oceanic-manta-ray"), /\/storage\/v1\/object\/public\/animals\/manta-ray\.webp$/);
    assert.equal(arkIconUrl("axolotl"), ARK_PLACEHOLDER_ICON);
    assert.match(arkIconUrl("red-fox"), /\/animals\/red-fox\.webp$/);
    assert.equal(arkIconUrl(arkPlaceholderSlug("sp-1", "Mystery")), ARK_PLACEHOLDER_ICON);
    // An empty file is no alias; the next answer replaces the last.
    noteArkIconless([["axolotl", ""]]);
    assert.equal(arkIconUrl("axolotl"), ARK_PLACEHOLDER_ICON);
    assert.match(arkIconUrl("giant-oceanic-manta-ray"), /\/animals\/giant-oceanic-manta-ray\.webp$/);
    noteArkIconless([]);
    assert.match(arkIconUrl("axolotl"), /\/animals\/axolotl\.webp$/);
});

test("ark icons: the audit counts the animals drawn as the generic figure although a file exists under one of their names", () => {
    const artwork = buildArtworkIndex(["red-fox.webp", "manta-ray.webp"]);
    const animals = [
        {model_slug: "red-fox", species_profile_id: "a"},
        {model_slug: "giant-oceanic-manta-ray", species_profile_id: "b"},
        {model_slug: "giant-oceanic-manta-ray", species_profile_id: "b"},
        {model_slug: "axolotl", species_profile_id: "c"},
        {model_slug: arkPlaceholderSlug("d", "Mystery"), species_profile_id: "d"}
    ];
    const profiles = new Map<string, ArkIconProfile>([["b", manta], ["c", {display_name: "Axolotl"}]]);
    const audit = arkIconAudit(animals, artwork, profiles);
    assert.equal(audit.animals, 5);
    assert.deepEqual([audit.placeholderAnimals, audit.placeholderSpecies], [3, 2]);
    assert.deepEqual([audit.fixableAnimals, audit.fixableSpecies], [2, 1]);
    assert.deepEqual([audit.remainingAnimals, audit.remainingSpecies], [1, 1]);
    assert.deepEqual(audit.fixed, [{slug: "giant-oceanic-manta-ray", file: "manta-ray", animals: 2}]);
    assert.deepEqual(audit.remaining, [{slug: "axolotl", animals: 1, tried: ["axolotl"]}]);
});

test("ark icons: a drawing that was turned away is asked for again, twice at most, and is the neutral sign meanwhile", (context) => {
    // @types/node here is 18, which does not yet know the test context's mock timers.
    const {timers} = (context as unknown as {mock: {timers: {enable(options: {apis: string[]}): void; tick(ms: number): void}}}).mock;
    timers.enable({apis: ["setTimeout"]});
    for (const [localName, name] of [["img", "src"], ["image", "href"]]) {
        const has = new Map([[name, "/api/species-artwork/domestic-cat?own=ark"]]);
        const node = {localName, isConnected: true, getAttribute: (key: string) => has.get(key) ?? null, setAttribute: (key: string, value: string) => void has.set(key, value)};
        const fails = () => arkIconFallback({currentTarget: node as unknown as EventTarget});
        for (let round = 1; round <= ARK_ICON_TRIES; round++) {
            fails();
            assert.equal(has.get(name), ARK_PLACEHOLDER_ICON);
            // The sign itself never counts as a drawing that failed.
            fails();
            timers.tick(ARK_ICON_AGAIN_MS);
            assert.equal(has.get(name), "/api/species-artwork/domestic-cat?own=ark", `${localName}, round ${round}`);
        }
        fails();
        timers.tick(ARK_ICON_AGAIN_MS * 3);
        assert.equal(has.get(name), ARK_PLACEHOLDER_ICON);
        // Another animal's drawing on the same element starts anew; one that is off the page is left alone.
        has.set(name, "/api/species-artwork/red-fox?own=ark");
        fails();
        node.isConnected = false;
        timers.tick(ARK_ICON_AGAIN_MS);
        assert.equal(has.get(name), ARK_PLACEHOLDER_ICON);
    }
});
