import {strict as assert} from "node:assert";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import publishedSeoSlugs from "@/data/published-seo-slugs.json";
import {getSpeciesSpottingContent} from "@/data/species-spotting";
import {buildAnimalMeaningSections} from "@/lib/animal-meaning-sections";
import {getPublishedSpeciesForContent} from "@/lib/static-species-overlay";
import {buildSpeciesFaq} from "@/lib/species-faq";
import {
    animalInSentence,
    cardLine,
    entryForSpotting,
    habitatAndRange,
    rangeInSentence,
    titleAsSentence,
    withArticle,
    writtenText
} from "@/lib/species-page-text";
import {speciesPlacesWords} from "@/lib/species-places-words";

test("a name in a sentence keeps the words that are names", () => {
    const names: Record<string, string> = {
        "Lion": "lion",
        "Peregrine Falcon": "peregrine falcon",
        "African Elephant": "African elephant",
        "Africanized Honey Bee": "Africanized honey bee",
        "Dalmatian Pelican": "Dalmatian pelican",
        "Canada Goose": "Canada goose",
        "South American Coati": "South American coati",
        "Reeves' Turtle": "Reeves' turtle",
        "Indo-Pacific Tarpon": "Indo-Pacific tarpon",
        "Christmas Island Red Crab": "Christmas Island red crab",
        "North American River Otter": "North American river otter",
        "Desert Lark": "desert lark",
        "King Cobra": "king cobra",
        "King of Saxony Bird-of-paradise": "King of Saxony bird-of-paradise",
        "Emperor Penguin": "emperor penguin",
        "Cape Barren Goose": "Cape Barren goose",
        "Lord Howe Island Stick Insect": "Lord Howe Island stick insect",
        "Guinea Pig": "guinea pig",
        "New Guinea Singing Dog": "New Guinea singing dog",
        "Monito Del Monte": "monito del monte",
        "X-ray Tetra": "X-ray tetra",
        "Portuguese Man o' War": "Portuguese man o' war",
        "Devil's Coach Horse Beetle": "devil's coach horse beetle",
        "Darwin’s Bark Spider": "Darwin’s bark spider",
        "AlUla Sand Elephant": "AlUla sand elephant",
        "Jersey Cattle": "Jersey cattle",
        "Belgian Malinois": "Belgian Malinois",
        "Beagle": "beagle",
        "LaMancha Goat": "LaMancha goat",
        "Buff Orpington Duck": "buff Orpington duck",
        "Cavalier King Charles Spaniel": "cavalier King Charles spaniel",
        "Great Dane": "Great Dane",
        "Great White Shark": "great white shark",
        "Alpine Goat": "Alpine goat",
        "Alpine Ibex": "alpine ibex"
    };
    for (const [name, inSentence] of Object.entries(names)) assert.equal(animalInSentence(name), inSentence);
});

test("the title of a principle loses its capitals in a sentence, and a sentence stays as it is", () => {
    assert.equal(titleAsSentence("Termite-Tongue Night Feeding"), "Termite-tongue night feeding");
    assert.equal(titleAsSentence("Stop-Where-It's-Damp Rule"), "Stop-where-it's-damp rule");
    assert.equal(titleAsSentence("Ice-Breaking Arctic Song"), "Ice-breaking Arctic song");
    assert.equal(titleAsSentence("One snake can occupy the steppe from Europe to the Pacific edge."), "One snake can occupy the steppe from Europe to the Pacific edge.");
});

test("the questions about its meaning are marked up in the words the page shows", () => {
    const basis = "Aardwolves lick termites from the ground at night with a broad, sticky tongue.";
    const {symbolism, spiritAnimal, lifeAreas, biomimicry, basisQuestion, faq} = buildAnimalMeaningSections({
        animal: "aardwolf",
        principle: "Specialized Humility",
        principleExpression: titleAsSentence("Termite-Tongue Night Feeding"),
        coreLesson: "The quiet job can be the one that feeds you best.",
        motto: "Choose the quiet work.",
        biologicalBasis: basis,
        bestFor: ["Timing", "Craft"]
    });
    assert.match(symbolism.answer, /symbolizes specialized humility: termite-tongue night feeding\./);
    assert.equal(biomimicry, null);
    assert.deepEqual(faq, [
        symbolism,
        spiritAnimal,
        {question: lifeAreas.question, answer: lifeAreas.intro},
        {question: basisQuestion, answer: basis}
    ]);
    assert.equal(basisQuestion, "Why does the aardwolf represent “Specialized Humility”?");
    // The part that draws them shows the last two in the same words, and the lesson's example once, in the open.
    const guide = readFileSync("src/app/[locale]/(composited)/animals/[slug]/species-animal-power-guide.tsx", "utf8");
    assert.ok(guide.includes("<p>{meaning.lifeAreas.intro}</p>"));
    assert.equal(guide.split("text={power.example}").length - 1, 1);
    assert.ok(guide.includes("question={meaning?.basisQuestion} text={power.basis}"));
});

test("a or an goes by the sound", () => {
    for (const [noun, phrase] of Object.entries({
        lion: "a lion", owl: "an owl", "Eurasian lynx": "a Eurasian lynx", "hourglass dolphin": "an hourglass dolphin",
        uakari: "a uakari", urial: "an urial", "X-ray tetra": "an X-ray tetra", "umbrella cockatoo": "an umbrella cockatoo"
    })) assert.equal(withArticle(noun), phrase);
});

test("a line that only says that nothing is written yet is not shown", () => {
    assert.equal(writtenText("White Trevally habitat data is maintained in the live AnimalDex field guide."), null);
    assert.equal(writtenText("Savannah and open woodland."), "Savannah and open woodland.");
    assert.deepEqual(habitatAndRange({habitat: "Rock arch, Utah", nativeRange: "Rock arch, Utah"}), {habitat: "Rock arch, Utah", range: null});
    assert.deepEqual(habitatAndRange({habitat: "Europe, Central Asia", nativeRange: "Europe, Central Asia"}), {habitat: null, range: "Europe, Central Asia"});
});

test("short forms end between two words", () => {
    assert.equal(cardLine("One two three", 8), "One two…");
    assert.equal(cardLine("One two", 8), "One two");
});

test("only a list of places goes into a sentence about the range", () => {
    assert.equal(rangeInSentence("Europe, Central Asia."), "its native range (Europe, Central Asia)");
    assert.equal(rangeInSentence("Most wild lions remain in sub-Saharan Africa."), "its native range");
    assert.equal(rangeInSentence(null), "its native range");
});

test("the spotting advice reads as sentences", () => {
    const summaryOf = (slug: string) => {
        const entry = getPublishedSpeciesForContent(slug);
        assert.ok(entry, slug);
        return getSpeciesSpottingContent(entryForSpotting(entry)).summary;
    };
    assert.match(summaryOf("lion"), /^To find a lion in the wild, .* inside its native range than by covering/);
    assert.match(summaryOf("norwegian-forest-cat"), /^A truly wild Norwegian forest cat is uncommon\./);
    assert.match(summaryOf("alula-sand-elephant"), /^To find AlUla Sand Elephant in the wild/);
    assert.doesNotMatch(summaryOf("white-trevally"), /data is maintained/);
    // An animal that lives with people, in a tank or on its host is not looked for "in the wild".
    assert.match(summaryOf("domestic-dog"), /^Most people meet a domestic dog in a town, on a farm or at home, not in the wild\./);
    assert.match(summaryOf("koi"), /^You are most likely to see a koi in a garden pond/);
    assert.match(summaryOf("blood-parrot-cichlid"), /^You are most likely to see a blood parrot cichlid in an aquarium or a fish shop\. This hybrid has no natural home/);
    assert.match(summaryOf("head-louse"), /^A head louse is found on its host/);
    for (const slug of publishedSeoSlugs.animals) {
        const entry = getPublishedSpeciesForContent(slug);
        if (!entry || !/^(?:domesticated worldwide|no wild)/i.test(`${entry.analysis.nativeRange} ${entry.analysis.habitat}`)) continue;
        const content = getSpeciesSpottingContent(entryForSpotting(entry));
        assert.ok(content.kept, slug);
        assert.doesNotMatch(content.locations.join(" "), /protected habitat|perch sites|its native range/, slug);
    }
});

test("fish, crabs and shells of the sea are looked for at the sea, those of rivers and gardens are not", () => {
    const spots = (slug: string) => {
        const entry = getPublishedSpeciesForContent(slug);
        assert.ok(entry, slug);
        return getSpeciesSpottingContent(entryForSpotting(entry)).locations.join(" ");
    };
    for (const slug of ["pot-bellied-seahorse", "giant-mud-crab", "harlequin-filefish", "white-trevally"]) assert.match(spots(slug), /reef edges, island colonies/, slug);
    for (const slug of ["neon-tetra", "vampire-crab", "grovesnail", "pointed-snail"]) assert.doesNotMatch(spots(slug), /reef edges, island colonies/, slug);
});

test("the questions are answered from the page, and only when the page has the answer", () => {
    const words = speciesPlacesWords("en");
    const empty = {animal: "lion", words, places: null, facts: null, meaning: [], dream: null};
    assert.deepEqual(buildSpeciesFaq(empty), []);

    const faq = buildSpeciesFaq({
        ...empty,
        places: {total: 3, byHand: 1, first: ["Kenya", "India"]},
        facts: {habitat: "savannah", range: "Sub-Saharan Africa", diet: "Meat.", lifespan: null},
        meaning: [{question: "What does the lion symbolize?", answer: "Courage."}],
        dream: {question: "What does it mean to dream about a lion?", answer: "Strength."}
    });
    assert.deepEqual(faq, [
        {question: "Where can you see the lion in the wild?", answer: "Open sighting records (GBIF) show the lion in 2 places that have an AnimalDex guide. Among them: Kenya and India."},
        {question: "Where does the lion live?", answer: "Savannah. Native range: Sub-Saharan Africa."},
        {question: "What does the lion eat?", answer: "Meat."},
        {question: "What does the lion symbolize?", answer: "Courage."},
        {question: "What does it mean to dream about a lion?", answer: "Strength."}
    ]);
    // Places that were only added by hand are not records.
    assert.deepEqual(buildSpeciesFaq({...empty, places: {total: 1, byHand: 1, first: []}}), []);
});
