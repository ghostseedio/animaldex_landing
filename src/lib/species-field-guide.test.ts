import assert from "node:assert/strict";
import test from "node:test";
import publishedSeoSlugs from "@/data/published-seo-slugs.json";
import {buildSpeciesAtAGlance, rangeAtAGlance, readableTraits, speciesHasSubstantiveFieldGuide} from "@/lib/species-field-guide";
import {getPublishedSpeciesForContent} from "@/lib/static-species-overlay";

const orangutanKnowledge = {
    name: "Orangutan",
    summary: "Orangutans are large arboreal apes famous for deliberate movement, long learning periods, and strong dependence on complex tropical forest canopies.",
    habitat: "Lowland rainforest, peat swamp forest, hill forest, and mixed tropical canopy systems.",
    nativeRange: "Restricted to Borneo and Sumatra, with different species and isolated populations across remaining forests.",
    identification: [
        "Long reddish fur with very long arms and grasping hands",
        "Slow controlled climbing in the upper forest canopy",
        "Large adult males may show broad cheek pads and throat sacs"
    ],
    behaviorTraits: [
        "Builds fresh night nests in trees from bent branches and leaves",
        "Learns food routes, seasonal fruit timing, and travel structure over years"
    ],
    interestingFacts: [
        "Orangutans reveal how intelligence can be shaped by long-term forest memory rather than social crowding."
    ]
};

test("authored species pages have enough server-rendered knowledge to be indexable", () => {
    assert.equal(speciesHasSubstantiveFieldGuide(orangutanKnowledge), true);
});

test("thin catalog placeholders are not enough for indexability, and Ask answers cannot count", () => {
    assert.equal(speciesHasSubstantiveFieldGuide({
        name: "Unknown Skink",
        summary: "Unknown Skink is an indexed AnimalDex species with a field profile connected to live captures, canonical stats, and collection progress.",
        habitat: "Unknown Skink habitat data is maintained in the live AnimalDex field guide.",
        nativeRange: "Unknown Skink habitat data is maintained in the live AnimalDex field guide.",
        identification: ["Recognized in AnimalDex as Unknown Skink", "Indexed profile #1204"],
        behaviorTraits: ["Unknown Skink is an indexed AnimalDex species with a field profile connected to live captures."]
    }), false);
});

test("a short but whole answer counts: a range of one word, three short traits", () => {
    const guide = {...orangutanKnowledge, nativeRange: "Asia"};
    assert.equal(speciesHasSubstantiveFieldGuide(guide), true);
    const short = {...guide, identification: ["White fur", "Yellow nose", "Leaf tents"], behaviorTraits: []};
    assert.equal(speciesHasSubstantiveFieldGuide(short), true);
    assert.equal(speciesHasSubstantiveFieldGuide({...short, identification: ["White fur", "Yellow nose"]}), false);
    // The range standing in for a missing habitat is not a habitat.
    assert.equal(speciesHasSubstantiveFieldGuide({...guide, nativeRange: "Australia & Oceania", habitat: "Australia & Oceania"}), false);
});

test("traits cut from one sentence read as lines of a list", () => {
    assert.deepEqual(readableTraits(["white coat", "Curling horns", " and steep escape terrain", "android-green shell", ""]),
        ["White coat", "Curling horns", "Steep escape terrain", "Android-green shell"]);
});

test("the range at a glance names every place, not only the first one of the list", () => {
    assert.equal(rangeAtAGlance("Parts of North America, Europe, the Middle East, and Asia in surviving wild populations."),
        "Parts of North America, Europe, the Middle East, and Asia in surviving wild populations");
    assert.equal(rangeAtAGlance("Europe, Asia, Africa, North America, and introduced regions"), "Europe, Asia, Africa, North America");
    assert.equal(rangeAtAGlance("Indo-Pacific, with invasive populations across the western Atlantic and Caribbean."), "Indo-Pacific");
    assert.equal(rangeAtAGlance("Found on every continent except Antarctica, with regional subspecies."), "every continent except Antarctica");
    assert.equal(rangeAtAGlance("Endemic to Bali, Indonesia."), "Bali, Indonesia");
    const land = "Australia & Oceania, Central Asia, East Asia, Europe, North Africa & Middle East, North America, South America, South Asia, Southeast Asia, Sub-Saharan Africa";
    assert.equal(rangeAtAGlance(land), "Every continent except Antarctica");
    assert.equal(rangeAtAGlance(`${land}, Red Sea`), "Worldwide");
    assert.equal(rangeAtAGlance("North Atlantic, South Atlantic, North Pacific, South Pacific, Indian Ocean, Mediterranean"), "Oceans worldwide");
    // No page's line stops in the middle of a word or of a list without saying so.
    for (const slug of publishedSeoSlugs.animals) {
        const range = getPublishedSpeciesForContent(slug)?.analysis.nativeRange;
        const line = range ? rangeAtAGlance(range) : "";
        assert.ok(line.length <= 140, `${slug}: ${line}`);
        assert.doesNotMatch(line, /…$|,$|\b(?:and|the|of|in|across)$/, slug);
    }
});

test("at-a-glance is a compact semantic summary, not IUCN invention", () => {
    const glance = buildSpeciesAtAGlance({
        category: "Mammal",
        habitat: "Lowland rainforest, peat swamp forest, hill forest",
        nativeRange: "Restricted to Borneo and Sumatra, with different species and isolated populations",
        rarityLabel: "Very rare",
        identification: orangutanKnowledge.identification,
        behaviorTraits: ["Mostly solitary adults in the forest canopy"],
        principleName: "Deliberate Intelligence"
    });

    assert.ok(glance.facts.some((fact) => /mammal/i.test(fact)));
    assert.ok(glance.facts.some((fact) => /borneo and sumatra/i.test(fact)));
    assert.equal(glance.facts.some((fact) => /with different/i.test(fact)), false);
    assert.ok(glance.facts.some((fact) => /solitary/i.test(fact)));
    assert.ok(glance.facts.some((fact) => /very rare/i.test(fact)));
    assert.equal(glance.facts.some((fact) => /critically endangered/i.test(fact)), false);
    assert.equal(glance.principleName, "Deliberate Intelligence");
    assert.ok(glance.knownFor.length >= 2);
});
