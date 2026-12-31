import assert from "node:assert/strict";
import test from "node:test";
import regionsFile from "@/data/animal-range-regions.json";
import {resolveNativeRangePresentation} from "@/data/native-range";
import publishedSlugs from "@/data/published-seo-slugs.json";
import {rangeMapGaps, type RangeMapGap} from "@/lib/range-map-gaps";
import {placesLeftOut, placesNamedIn, regionsNotNamed} from "@/lib/range-text-places";
import {speciesDescription} from "@/lib/species-name-lead";
import {getPublishedSpeciesForContent} from "@/lib/static-species-overlay";

const lists = Object.entries(regionsFile.ranges as Record<string, string[]>);
const published = new Set(publishedSlugs.animals);
const {mapped, leftOut, notNamed} = rangeMapGaps();
const PUT_RIGHT = "look up where the animal lives, then set its regions in src/data/animal-range-regions.json";

/** The gaps without a reason, as a failed test prints them; a reason stands only as long as there is something to explain. */
function unexplained(gaps: RangeMapGap[], reasons: Record<string, string>) {
    assert.deepEqual(gaps.filter(({reason}) => reason).map(({slug}) => slug).sort(), Object.keys(reasons).sort());
    return gaps.filter(({reason}) => !reason).map(({slug, range, places, shown}) => `${slug}: "${range}" and ${places.join(", ")}, the map shows ${shown.join(", ")}`);
}

function regionsShown(slug: string) {
    const presentation = resolveNativeRangePresentation(getPublishedSpeciesForContent(slug)!);
    return presentation.kind === "mapped" ? [...presentation.descriptor.regions].sort() : presentation.kind;
}

test("no map leaves out a part of the world that the animal's own text names", () => {
    assert.ok(mapped > 2000, `expected the animals with a map, saw ${mapped}`);
    assert.deepEqual(unexplained(leftOut, regionsFile.leftOut), [], PUT_RIGHT);
});

test("no map shows a part of the world that the animal's own text has no name for", () => {
    assert.deepEqual(unexplained(notNamed, regionsFile.notNamed), [], PUT_RIGHT);
});

test("an animal whose regions are set by hand shows exactly those", () => {
    const slugs = lists.flatMap(([, list]) => list);
    assert.equal(new Set(slugs).size, slugs.length, "an animal stands in one list");
    for (const [regions, list] of lists) {
        for (const slug of list) {
            assert.ok(published.has(slug), `${slug} is a published animal`);
            assert.deepEqual(regionsShown(slug), regions.split(", ").sort(), slug);
        }
    }
});

test("the page's description names the same part of the world as the map", () => {
    // Too long for a description, "India and Sri Lanka, and introduced across the tropics" becomes the names of its regions.
    assert.match(speciesDescription(getPublishedSpeciesForContent("yellow-banded-millipede")!, null), /Range: South Asia\./);
});

test("the brown bear's page names one range, in its card, its facts and its description", () => {
    const bear = getPublishedSpeciesForContent("brown-bear")!;
    assert.match(bear.analysis.nativeRange, /Turkey, Iran, the Himalayas, and Hokkaido$/);
    const facts = bear.premiumDetails.behaviorTraits.filter((fact) => fact.includes("widest range"));
    assert.deepEqual(facts.map((fact) => fact.split("spanning ")[1]), ["parts of North America, Europe, and Asia."]);
    // A whole sentence about the bear leaves no room for its range; where the description names one, it is this one.
    assert.doesNotMatch(speciesDescription(bear, null), /northern Asia|Range: (?!North America, Europe, and Asia\.)/);
});

test("a small place gives way to the large region around it, and stands alone without one", () => {
    // The catalogue names Scotland beside Europe for the hooded crow, and four islands beside Southeast Asia for the banteng.
    assert.deepEqual(regionsShown("hooded-crow"), ["europe", "north_africa_middle_east"]);
    assert.deepEqual(regionsShown("banteng"), ["southeast_asia"]);
    assert.deepEqual(regionsShown("tasmanian-devil"), ["tasmania"]);
    assert.deepEqual(regionsShown("bali-myna"), ["bali"]);
});

test("New Guinea counts as Oceania, whichever country owns it", () => {
    // Decided on 31 December 2026: Southeast Asia stands beside it only for an animal that also lives on the Moluccas or further west.
    for (const slug of ["boesemans-rainbowfish", "dusky-lory", "green-tree-python", "red-bird-of-paradise", "wilsons-bird-of-paradise"]) {
        assert.deepEqual(regionsShown(slug), ["australia_oceania"], slug);
    }
    for (const slug of ["amboina-sailfin-lizard", "mangrove-monitor", "superb-fruit-dove"]) {
        assert.deepEqual(regionsShown(slug), ["australia_oceania", "southeast_asia"], slug);
    }
    assert.deepEqual(placesLeftOut("Raja Ampat Islands, Indonesia", ["southeast_asia"]), ["Raja Ampat Islands, Indonesia"]);
    assert.deepEqual(regionsNotNamed("West Papua", ["southeast_asia", "australia_oceania"]), ["southeast_asia"]);
});

test("sub-Saharan Africa is not the Sahara", () => {
    assert.deepEqual(regionsShown("hippopotamus"), ["sub_saharan_africa"]);
    assert.deepEqual(regionsShown("aardvark"), ["sub_saharan_africa"]);
});

test("the names in a range text are read as a reader would", () => {
    const names = (range: string) => placesNamedIn(range).map(({name}) => name);
    assert.deepEqual(names("Eastern and southern Africa in termite-rich open habitats."), ["Eastern Africa", "southern Africa"]);
    assert.deepEqual(names("North, Central, and South America"), ["North America", "Central America", "South America"]);
    assert.deepEqual(names("South and Southeast Asia"), ["South Asia", "Southeast Asia"]);
    assert.deepEqual(names("North America, with introduced populations in parts of Europe"), ["North America"]);
    assert.deepEqual(names("Native to Eurasia and North Africa; introduced to Australia"), ["Eurasia (Europe)", "Eurasia (Asia)", "North Africa"]);
    assert.deepEqual(names("Worldwide except Antarctica and Australia"), []);
    assert.deepEqual(names("Papua New Guinea"), ["Papua New Guinea"]);
    assert.deepEqual(names("Warm waters of the Indian Ocean"), []);
    assert.deepEqual(names("European and North American forests"), ["Europe", "North America"]);

    assert.deepEqual(placesLeftOut("Eastern and southern Africa", ["europe", "north_america"]), ["Eastern Africa", "southern Africa"]);
    assert.deepEqual(placesLeftOut("Sub-Saharan Africa", ["north_africa_middle_east"]), ["Sub-Saharan Africa"]);
    assert.deepEqual(placesLeftOut("Africa", ["north_africa_middle_east"]), ["Africa"]);
    assert.deepEqual(placesLeftOut("Southeast Asia", ["east_asia"]), ["Southeast Asia"]);
    assert.deepEqual(placesLeftOut("Borneo and Sumatra", ["sumatra"]), ["Borneo"]);
    // Hawaii is drawn with the United States.
    assert.deepEqual(placesLeftOut("Hawaii", ["australia_oceania"]), ["Hawaii"]);
    assert.deepEqual(placesLeftOut("Northern South America", ["south_america"]), []);
    // The middle of South America, or Central America: the words do not say, so either of the two will do.
    assert.deepEqual(placesLeftOut("Central and eastern South America", ["south_america"]), []);
});

test("a region that the text has no name for is found", () => {
    assert.deepEqual(regionsNotNamed("Devils Tower / Bear Lodge, Wyoming, USA", ["north_america", "europe", "central_asia"]), ["europe", "central_asia"]);
    assert.deepEqual(regionsNotNamed("Sumatra, Indonesia", ["south_asia", "southeast_asia", "east_asia"]), ["south_asia", "east_asia"]);
    // "Africa" can be all of it, "sub-Saharan Africa" cannot.
    assert.deepEqual(regionsNotNamed("Africa and southern Europe", ["europe", "north_africa_middle_east", "sub_saharan_africa"]), []);
    assert.deepEqual(regionsNotNamed("Sub-Saharan Africa", ["north_africa_middle_east", "sub_saharan_africa"]), ["north_africa_middle_east"]);
    // A place it was brought to is not named as a home.
    assert.deepEqual(regionsNotNamed("Europe, with introduced populations in North America", ["north_america", "europe"]), ["north_america"]);
    // Seas are not compared, and a text without a place says nothing about the map.
    assert.deepEqual(regionsNotNamed("Hawaii", ["north_america", "north_pacific"]), []);
    assert.deepEqual(regionsNotNamed("Forest edge, savanna, and wetlands", ["sub_saharan_africa"]), []);
});
