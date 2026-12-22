/**
 * Every species the Ark shows has a row in each of the scene's per-species tables (SPECIES-ANIM-B2, 2026-11-24: 36
 * species aboard had none, so the cat breeds were not "around the house" and the swallowtail caterpillar lived with the
 * snakes). "Shown" is the stored roster's own word: `data/ark/behaviour-profiles.json` profiles with no `excluded`.
 *
 * Not here: the map's body classes (unlisted means "by its movement", by design), and (generated elsewhere, a separate step when a species is added): the positions atlas and the town's reach
 * file (byte-for-byte contracts with the server, `positions/PIN.json`) and the grounding bases (measured from the
 * model files, `scripts/ark-grounding-bases.mjs`).
 */
import assert from "node:assert/strict";
import test from "node:test";
import profiles from "../../data/ark/behaviour-profiles.json";
import behaviours from "@/ark-scene/behaviours.json";
import recipes from "@/ark-scene/recipes.json";
import sleep from "@/ark-scene/sleep.json";
import intelligence from "@/ark-scene/intelligence.json";
import stats from "@/ark-scene/species-stats.json";
import look from "@/ark-scene/animal-look.json";
import shapes from "@/ark-scene/collide/body-shapes.json";
import mapSpecies from "@/ark-scene/map/species.json";
import mapBody from "@/ark-scene/map/body.json";
import microhabitats from "@/ark-scene/microhabitats.json";

const shown = (profiles as {profiles: Array<{slug: string; excluded: string | null}>}).profiles.filter((p) => !p.excluded).map((p) => p.slug);

/**
 * The 85 species boarded 2026-12-09 (lane C34-INDEX2): their map row waits for the map lane's B1 inventory to cover them
 * (`scripts/ark-map.mts` reads it). Listed so a new gap still fails; take each off when its row is in.
 */
const BOARDED_2026_12_09 = [
    "american-flamingo", "arrau", "australian-raven", "australian-water-dragon", "banggai-cardinalfish", "black-and-white-casqued-hornbill",
    "black-collared-hawk", "black-headed-jumping-spider", "black-pacu", "blackspotted-puffer", "bladder-snail", "blue-jay", "bluefin-trevally",
    "blunt-tailed-snake", "bottle-gourd-plume-moth", "brandts-cormorant", "broad-scarlet", "brown-trout", "cackling-goose", "cape-barren-goose",
    "carpet-python", "chalk-browed-mockingbird", "changeable-hawk-eagle", "chilean-recluse-spider", "chilean-sea-urchin", "common-glow-worm",
    "common-mole", "common-moorhen", "common-pipistrelle", "common-snake-necked-turtle", "cotton-leafworm", "crimson-rosella", "cuyabana-may-beetle",
    "delicate-skink", "eastern-carpenter-bee", "eastern-gray-kangaroo", "elephant-hawk-moth", "european-bison", "fish-crow",
    "forest-semilooper-moth", "fruit-piercing-moth", "golden-algae-eater", "grass-funnel-web-spider", "green-barred-woodpecker", "gulf-fritillary",
    "hairy-shore-crab", "hooded-crane", "hooded-crow", "jack-jumper-ant", "javanese-forest-scorpion", "katydid", "khapra-beetle", "laughing-gull",
    "leopard", "longsnout-seahorse", "maple-spanworm-moth", "narrow-stingless-bee", "new-zealand-fantail", "nile-crocodile",
    "northern-palm-squirrel", "pandorus-sphinx-moth", "patagonian-blenny", "pennsylvania-leatherwing", "peruvian-anchovy",
    "philippine-tangerine-tarantula", "promethea-silkmoth", "red-handed-tamarin", "saffron-finch", "salmon-pink-bird", "sea-star",
    "short-snouted-seahorse", "somali-wild-ass", "spanish-slug", "spined-loach", "starry-pufferfish", "strawberry-leaf-beetle", "thyme-plume",
    "tiger-snake", "tropical-kingbird", "undulated-moray-eel", "vine-weevil", "waxy-monkey-leaf-frog", "western-gull", "white-breasted-nuthatch",
    "whitetip-reef-shark"
];

/**
 * The 25 models ATLAS-FEED held (published 2026-12-09, no scene rows until lane ATLAS-25, 2026-12-19): the same map gap as
 * the 85 above, until the B1 inventory covers them.
 */
const HELD_2026_12_19 = [
    "asian-painted-frog", "austral-blackbird", "austral-thrush", "australian-lungfish", "blue-crab", "blue-skimmer-dragonfly", "checkered-swallowtail",
    "chimney-swift", "common-bottlenose-dolphin", "coromandel-marsh-dart", "dark-winged-fungus-gnat", "dunlin", "false-wolf-spider",
    "green-and-golden-bell-frog", "green-tortoise-beetle", "grey-dagger-moth", "hickory-tussock-moth", "monk-parakeet", "north-american-porcupine",
    "rough-legged-buzzard", "sabertooth-longhorn-beetle", "spotted-lady-beetle", "star-barnacle", "white-throated-magpie", "yucatan-jay"
];

/**
 * Shown species the map has no row for yet, from before the 36 (the polar zone's arrivals and the head louse,
 * `scripts/ark-map.mts` reads the B1 inventory, which they postdate): listed so a new gap still fails.
 */
const MAP_GAPS = new Set(["adelie-penguin", "antarctic-petrel", "blood-parrot-cichlid", "crocodile-icefish", "emperor-penguin", "flowerhorn-cichlid", "gentoo-penguin", "head-louse", "king-penguin", "leopard-seal", "macaroni-penguin", "snow-petrel", "snowy-sheathbill", "southern-rockhopper-penguin", "weddell-seal", ...BOARDED_2026_12_09, ...HELD_2026_12_19]);

const TABLES: Array<[string, (slug: string) => boolean, Set<string>?]> = [
    ["behaviours.json", (s) => s in (behaviours as {species: Record<string, unknown>}).species],
    ["recipes.json", (s) => s in (recipes as {species: Record<string, unknown>}).species],
    ["sleep.json", (s) => s in (sleep as {species: Record<string, unknown>}).species],
    ["intelligence.json", (s) => s in (intelligence as {species: Record<string, unknown>}).species],
    ["species-stats.json", (s) => s in (stats as {species: Record<string, unknown>}).species],
    ["animal-look.json", (s) => s in (look as {species: Record<string, unknown>}).species],
    ["collide/body-shapes.json", (s) => s in (shapes as {shapes: Record<string, unknown>}).shapes],
    ["map/species.json", (s) => s in (mapSpecies as {species: Record<string, unknown>}).species, MAP_GAPS]
];

test("every shown species has a row in each per-species table", () => {
    assert.ok(shown.length > 2500, `${shown.length} shown species`);
    for (const [name, has, gaps] of TABLES) {
        const missing = shown.filter((slug) => !has(slug) && !gaps?.has(slug));
        assert.deepEqual(missing, [], `${name}: no row for ${missing.length}`);
    }
});

test("the gap lists hold only species still missing (fill one, take it off)", () => {
    for (const [name, has, gaps] of TABLES) for (const slug of Array.from(gaps ?? [])) assert.ok(!has(slug), `${name}: ${slug} has a row now`);
});

test("the 36 added 2026-11-24: breeds are their kind's, the caterpillar is a caterpillar", () => {
    const micro = (behaviours as {species: Record<string, string>}).species;
    // A cat breed is around the house like the domestic cat; the caterpillar eats leaves and is an invertebrate.
    assert.equal(micro["eastern-tiger-swallowtail-caterpillar"].split("|")[6], "browser");
    const body = mapBody as unknown as Record<string, string[]>;
    assert.ok(body.i.includes("eastern-tiger-swallowtail-caterpillar"));
    assert.ok(body.m.includes("abyssinian-cat") && body.b.includes("pied-cockatiel") && body.r.includes("albino-ball-python"));
    const map = (mapSpecies as {species: Record<string, unknown[]>}).species;
    assert.ok(String(map["abyssinian-cat"][7]).includes("b"), "a breed, as its kind");
    const spots = (microhabitats as unknown as {species: Record<string, unknown[]>}).species;
    for (const cat of ["abyssinian-cat", "siberian-cat", "domestic-cat-calico"]) assert.equal(spots[cat]?.[0], "house", cat);
});
