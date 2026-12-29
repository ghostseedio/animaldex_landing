/**
 * The plain-text copy of an animal guide (/animals/<slug>.md). Everything comes from the files the HTML page is built
 * from; the page's live parts (people's captures, sightings, the Ark) are not in it.
 */
import {getBlogPostsForSpecies} from "@/data/blog";
import {getChallengesForSpecies} from "@/data/challenges";
import {getLegendaryCatalogSeedByBeastSlug} from "@/data/legendary-earth-beasts-catalog-seed";
import {legendaryEarthBeastEntries} from "@/data/legendary-earth-beasts";
import {LOCATION_HUB_REGIONS, type LocationPage} from "@/data/location-types";
import {getLocationPage} from "@/data/locations";
import {ANIMAL_GROUP_LABELS, placeAnimalsSource, placesWithAnimals, type AnimalGroup} from "@/data/place-animals";
import {getRankingsForSpecies} from "@/data/rankings";
import {getRelatedSpecies, rarityLabel, type SpeciesEntry} from "@/data/species";
import {resolveSpeciesBehaviorProfileForPage} from "@/data/species-behavior-lessons";
import gbifKeys from "@/data/species-gbif.json";
import {animalGroupOf} from "@/lib/machine-copies/animal-groups";
import {artworkUrl, catalogueAnimal, isLegendary, isPublishedAnimal, sameGenus, scientificNameOf} from "@/lib/machine-copies/catalogue";
import {pageUrl, quoteLine} from "@/lib/machine-copies/links";
import {day, distinct, facts, link, list, markdownDocument, plain, section, sentence, type Piece} from "@/lib/machine-copies/markdown";
import {listedPlaceName, REGION_LABELS} from "@/lib/machine-copies/place-names";
import {placesOfAnimal} from "@/lib/machine-copies/place-records";
import {isPublishedLessonSlug} from "@/lib/published-seo-slugs";
import {originalAnimalSlug, originalLessonSlug} from "@/lib/same-animal-pages";
import {ownRarityReason} from "@/lib/species-page-text";
import {getPublishedSpeciesForContent, speciesContentModifiedAt} from "@/lib/static-species-overlay";
import {substantiveFieldText} from "@/lib/talk-landing";

/**
 * A house sparrow is recorded in almost six hundred places, and a copy stays under 12 KB: the first places of each part
 * of the world are links, the next are names (this many together), and the rest is a number.
 */
const LINKED_PLACES = 6;
const NAMED_PLACES = 170;

const ONE_OF: Record<AnimalGroup, string> = {
    mammals: "a mammal", birds: "a bird", reptiles: "a reptile", amphibians: "an amphibian", fish: "a fish",
    insects: "an invertebrate", sealife: "an invertebrate"
};

/** The six lines that thousands of guides share: good manners, but nothing about this animal. */
const SHARED_SPOTTING_LINE = new RegExp("^(?:Observe from a respectful distance and avoid|Do not block feeding, shelter|Use a live camera capture"
    + "|Keep distance and let the animal choose|Avoid blocking movement routes|Use optics, patience)");

/** Text about what the animal teaches. It is told under "Its lesson": a copy opens with facts and lists facts. */
function isAboutTheLesson(text: string, principle: string | undefined): boolean {
    return /\b(?:teach(?:es|ing)?|lessons?|symbol\w*|reminds?|principle)\b|\bshows (?:that|how)\b|^Why \w+ matters:/i.test(text)
        || Boolean(principle && text.toLowerCase().includes(principle.toLowerCase()));
}

export function speciesCopy(slug: string): string | null {
    const entry = isPublishedAnimal(slug) ? getPublishedSpeciesForContent(slug) : null;
    if (!entry) return null;
    return isLegendary(slug) ? legendaryCopy(entry) : livingAnimalCopy(entry);
}

function livingAnimalCopy(entry: SpeciesEntry): string {
    const url = pageUrl(`/animals/${originalAnimalSlug(entry.slug)}`);
    const guide = entry.databaseSource?.fieldGuide;
    const scientificName = scientificNameOf(entry.analysis.scientificName);
    const gbifKey = (gbifKeys as Record<string, number>)[entry.slug];
    const group = animalGroupOf(entry);
    const lesson = resolveSpeciesBehaviorProfileForPage(entry.slug);
    const summary = substantiveFieldText(entry.analysis.summary);
    const range = substantiveFieldText(entry.analysis.nativeRange, 3);
    const habitat = substantiveFieldText(entry.analysis.habitat, 3);
    const opensWithSummary = summary && !isAboutTheLesson(summary, lesson?.principle);

    const marks = distinct(entry.analysis.identification.map((mark) => substantiveFieldText(mark, 3)));
    const known = new Set(marks.map((mark) => mark.toLowerCase()));
    // A record without a summary is not written yet: what stands in its traits is the motto of its lesson.
    const notes = summary ? distinct([...entry.premiumDetails.behaviorTraits, ...entry.premiumDetails.whyInteresting]
        .map((note) => substantiveFieldText(note, 3)))
        .filter((note) => !known.has(note.toLowerCase()) && !isAboutTheLesson(note, undefined)) : [];

    return markdownDocument(
        {title: entry.name, url, type: "animal guide", scientific_name: scientificName, updated: day(speciesContentModifiedAt(entry))},
        scientificName ? `${entry.name} (${scientificName})` : entry.name,
        opensWithSummary
            ? sentence(summary)
            : [group && `${plain(entry.name)} is ${ONE_OF[group]}.`, range ? `Native range: ${sentence(range)}` : firstPlaces(entry.slug)].filter(Boolean).join(" "),
        coverageNote(entry, scientificName),
        picture(entry.slug, entry.name),
        section("Facts", facts([
            ["Scientific name", scientificName && `*${plain(scientificName)}*${gbifKey ? ` (${link("taxon page at GBIF", `https://www.gbif.org/species/${gbifKey}`)})` : ""}`],
            ["Animal group", group && ANIMAL_GROUP_LABELS[group].en],
            ["Native range", range && sentence(range)],
            ["Habitat", habitat && sentence(habitat)],
            ["Diet", sentence(substantiveFieldText(guide?.dietSummary, 3))],
            ["Predators and threats", sentence(substantiveFieldText(guide?.predatorsSummary, 3))],
            ["Lifespan", sentence(substantiveFieldText(guide?.lifespanEstimate, 3))],
            ["Active and resting", sentence(substantiveFieldText(guide?.sleepPattern, 3))],
            ["Young", sentence(substantiveFieldText(guide?.femaleOffspringNotes, 3))],
            ["Males and females", sentence(substantiveFieldText(guide?.sexDifferenceNotes, 3))],
            ["How common it is", sentence(ownRarityReason(entry.analysis.rarityReason))],
            ["On AnimalDex", gameScores(entry)]
        ])),
        section("How to recognise it",
            list(marks.map(sentence)),
            ...lookalikes(entry.premiumDetails.lookalikes)),
        section("Behaviour and other facts", list(notes.map(sentence))),
        section("Watching it", list(entry.premiumDetails.respectfulSpotting
            .filter((line) => !SHARED_SPOTTING_LINE.test(line))
            .map((line) => sentence(substantiveFieldText(line, 3))))),
        recordedPlaces(entry),
        lesson && section("Its lesson",
            `AnimalDex gives every animal one lesson, taken from how it lives. This one is **${plain(lesson.principle)}**: ${sentence(lesson.coreLesson)}`,
            !opensWithSummary && sentence(summary),
            isPublishedLessonSlug(entry.slug) && link(`The lesson of the ${entry.name}`, pageUrl(`/animal-powers/${originalLessonSlug(entry.slug)}`))),
        relatedGuides(entry),
        section("Source",
            `${credit(entry.slug)}${placesOfAnimal(entry.slug).recorded.length > 0 ? ` Places: ${recordsSource()}` : ""} ${quoteLine(url)}`)
    );
}

export function picture(slug: string, name: string): string | null {
    const src = artworkUrl(slug);
    return src && `![${plain(name)}, drawn by AnimalDex](${src})`;
}

function credit(slug: string): string {
    return artworkUrl(slug) ? "Text and drawing: AnimalDex." : "Text: AnimalDex.";
}

/** "GBIF, … Sighting records shared under …": where the lists of places and animals come from. */
export function recordsSource(): string {
    const {name, url, licence, generatedAt} = placeAnimalsSource;
    return `${link(name, url)}. ${licence}, read ${day(generatedAt) ?? "in 2026"}.`;
}

/** Either names ("Gray fox") or sentences that say how to tell the two apart. */
function lookalikes(texts: readonly string[]): Piece[] {
    if (texts.length === 0) return [];
    return texts.some((text) => /[.!?]$/.test(text))
        ? ["Easy to mix up with:", list(texts.map(sentence))]
        : [`Easy to mix up with: ${texts.map(plain).join(", ")}.`];
}

/** For the few records without a range yet: where it has been recorded, in a few names. */
function firstPlaces(slug: string): Piece {
    const {recorded, addedByHand} = placesOfAnimal(slug);
    const names = byCountry(recorded.length > 0 ? recorded : addedByHand).slice(0, 4).map((page) => plain(listedPlaceName(page.name)));
    return names.length > 0 && `${recorded.length > 0 ? "Recorded" : "It lives"} in ${names.join(", ")}.`;
}

/** Countries answer "where does it live" best, so they come before the parks, islands and cities inside them. */
function byCountry(pages: readonly LocationPage[]): LocationPage[] {
    return [...pages.filter((page) => page.regionType === "country"), ...pages.filter((page) => page.regionType !== "country")];
}

/** Said when a guide is not about one species: a scientific name alone does not tell a reader that. */
function coverageNote(entry: SpeciesEntry, scientificName: string | null): Piece {
    const kind = entry.databaseSource?.identityKind;
    if (kind === "breed") return "This guide is about a breed kept by people, not a wild species.";
    if (kind === "cross_breed") return "This guide is about a hybrid bred by people, not a wild species.";
    if (kind === "domestic_parent") return "This guide is about the animal as people keep it.";
    const several = kind ? ["group", "family", "genus", "generic_parent"].includes(kind) : /\bspp?\.|\band\b|^\S+$/.test(scientificName ?? "");
    return several && "This guide covers a group of related animals, not a single species.";
}

/** The app's own numbers. Named as such: "speed 70" is not a speed anybody measured. */
function gameScores(entry: SpeciesEntry): Piece {
    const stats = entry.databaseSource?.canonicalGameStats;
    if (!stats || ![stats.size, stats.speed, stats.intelligence, stats.dominance, stats.rarity].every(Number.isFinite)) return null;
    return `rated ${rarityLabel(stats.rarity).toLowerCase()}. Scores in the app, from 0 to 100: size ${stats.size}, speed ${stats.speed}, `
        + `intelligence ${stats.intelligence}, dominance ${stats.dominance}, rarity ${stats.rarity}. They compare animals in the game; `
        + "they are not measurements or a conservation status.";
}

function recordedPlaces(entry: SpeciesEntry): string | null {
    const {recorded, addedByHand} = placesOfAnimal(entry.slug);
    const linkTo = (page: LocationPage) => link(listedPlaceName(page.name), pageUrl(`/locations/${page.slug}`));
    const byHand = addedByHand.length > 0
        && `It ${recorded.length > 0 ? "also lives" : "lives"} here (added by hand, because no open record shows it): ${byCountry(addedByHand).map(linkTo).join(", ")}.`;
    if (recorded.length === 0) return section("Where it lives", byHand);

    const guides = placesWithAnimals.filter((slug) => getLocationPage(slug)).length;
    const regions = LOCATION_HUB_REGIONS
        .map((region) => ({region, here: byCountry(recorded.filter((page) => page.hubRegion === region))}))
        .filter(({here}) => here.length > 0)
        .sort((a, b) => b.here.length - a.here.length);
    const namedHere = Math.floor(NAMED_PLACES / regions.length);

    return section("Where it has been recorded",
        `Recorded in ${recorded.length} of the ${guides} places that have an AnimalDex guide with an animal list, counted from open sighting `
        + "records. Countries come first, then the places where it is most typical. A place that is not named here can still have the animal.",
        list(regions.map(({region, here}) => {
            const linked = here.slice(0, LINKED_PLACES).map(linkTo);
            const named = here.slice(LINKED_PLACES, LINKED_PLACES + namedHere).map((page) => plain(listedPlaceName(page.name)));
            const more = here.length - linked.length - named.length;
            return `**${REGION_LABELS[region]} (${here.length}):** ${[...linked, ...named].join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
        })),
        byHand);
}

function relatedGuides(entry: SpeciesEntry): string | null {
    const relatives = sameGenus(entry.slug, 8);
    const shown = new Set([originalAnimalSlug(entry.slug), ...(relatives?.animals ?? []).map((animal) => animal.slug)]);
    const animalLink = (slug: string, name: string) => link(name, pageUrl(`/animals/${slug}`));
    const related = getRelatedSpecies(entry.slug, 6).flatMap(({slug, name}) => {
        const original = originalAnimalSlug(slug);
        if (!isPublishedAnimal(slug) || shown.has(original)) return [];
        shown.add(original);
        return [{slug: original, name}];
    }).slice(0, 4);
    const comparisons = getChallengesForSpecies(entry.slug, 4);
    const rankings = getRankingsForSpecies(entry.slug, 3);
    // Posts are tagged with every animal they mention: only the ones that name this one in their title are about it.
    const word = entry.name.split(" ").pop()?.toLowerCase() ?? entry.slug;
    const posts = getBlogPostsForSpecies(entry.slug, 50).filter((post) => post.title.toLowerCase().includes(word)).slice(0, 3);
    return section("Related guides", facts([
        [`Same genus (${relatives?.genus})`, relatives?.animals.map((animal) => animalLink(animal.slug, animal.name)).join(", ")],
        ["Related animals", related.map((animal) => animalLink(animal.slug, animal.name)).join(", ")],
        ["Compared with", comparisons.map((comparison) => {
            const other = comparison.animalASlug === entry.slug ? comparison.animalBSlug : comparison.animalASlug;
            const name = catalogueAnimal(other)?.name;
            return name && link(name, pageUrl(`/comparisons/${comparison.slug}`));
        }).filter(Boolean).join(", ")],
        ["Rankings it is in", rankings.map((ranking) => link(ranking.title, pageUrl(`/tier-list/${ranking.slug}`))).join(", ")],
        ["Articles", posts.map((post) => link(post.title, pageUrl(`/blog/${post.slug}`))).join(", ")]
    ]));
}

/**
 * A Legendary Earth Beast is a rock or place that looks like an animal, with the biology of a real one behind it. Its
 * record carries that animal's diet and lifespan; here they would read as facts about a rock, so the copy says what it
 * is, where it stands and which real animal to read about.
 */
function legendaryCopy(entry: SpeciesEntry): string {
    const url = pageUrl(`/animals/${entry.slug}`);
    const beast = legendaryEarthBeastEntries.find((item) => item.slug === entry.slug);
    const lesson = getLegendaryCatalogSeedByBeastSlug(entry.slug);
    const animal = beast?.speciesSlug ? catalogueAnimal(beast.speciesSlug) : null;
    const animalName = animal ? link(animal.name, pageUrl(`/animals/${animal.slug}`)) : plain(beast?.displayName);

    return markdownDocument(
        {title: entry.name, url, type: "legendary earth beast", updated: day(entry.updatedAt)},
        entry.name,
        `${plain(entry.name)} is a Legendary Earth Beast: a real place that looks like an animal or is tied to a story about one. `
        + `It is not a living species. The real animal behind it is the ${animalName}${beast ? ` (*${plain(beast.scientificName)}*)` : ""}.`,
        picture(entry.slug, entry.name),
        beast && section("The place", facts([["Where", sentence(beast.captureSite)]]), ...beast.placeStory.map(sentence)),
        lesson && section("Its lesson", `**${plain(lesson.principleName)}**: ${sentence(lesson.coreLesson)}`),
        section("Visiting", sentence(beast?.respectfulCaptureNote)),
        beast && section("Sources", list(beast.sources.map((source) => link(source.label, source.href)))),
        section("Source", `${credit(entry.slug)} ${quoteLine(url)}`)
    );
}
