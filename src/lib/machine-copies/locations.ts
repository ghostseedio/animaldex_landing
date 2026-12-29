/**
 * The plain-text copy of a location guide (/locations/<slug>.md): which animals live in a place. The text is the
 * guide's own; the full list of animals comes from open sighting records (place-animals.ts). What players photographed
 * there is on the HTML page only.
 */
import {getLocationCoordinate} from "@/data/location-coordinates";
import {getLocationAncestors, getLocationChildren, getLocationCountry, getLocationNeighbours} from "@/data/location-family";
import type {WildlifePlace} from "@/data/location-places";
import type {LocationPage} from "@/data/location-types";
import {getLocationPage, getRelatedLocations} from "@/data/locations";
import {ANIMAL_GROUP_LABELS, type AnimalGroup, type PlaceAnimal, type PlaceAnimals} from "@/data/place-animals";
import {placePhraseOf} from "@/lib/location-titles";
import {animalLink} from "@/lib/machine-copies/catalogue";
import {addressRule, guideNames, ownPictureUrl, pageUrl, quoteLine} from "@/lib/machine-copies/links";
import {day, facts, link, list, markdownDocument, plain, section, sentence, type Piece} from "@/lib/machine-copies/markdown";
import {listedPlaceName, PLACE_TYPE_LABELS, REGION_LABELS} from "@/lib/machine-copies/place-names";
import {animalsOfPlace} from "@/lib/machine-copies/place-records";
import {recordsSource} from "@/lib/machine-copies/species";

/** Lines made by a template for animals nobody has written about yet (locations.ts): they say nothing, so only the name is kept. */
const TEMPLATE_LINE = /adds realistic depth to the|broadens the .* page beyond the obvious|is a strong supporting species that helps|page more ecological range/;

/** How a number of animals of one group is said in a sentence. */
const COUNTED: Record<AnimalGroup, [one: string, many: string]> = {
    mammals: ["mammal", "mammals"], birds: ["bird", "birds"], reptiles: ["reptile", "reptiles"], amphibians: ["amphibian", "amphibians"],
    fish: ["fish, shark or ray", "fish, sharks and rays"], insects: ["insect or spider", "insects and spiders"],
    sealife: ["crab, mollusc or other invertebrate", "crabs, molluscs and other invertebrates"]
};

export function locationCopy(slug: string): string | null {
    const page = getLocationPage(slug);
    if (!page) return null;

    const url = pageUrl(`/locations/${page.slug}`);
    const {recorded, addedByHand} = animalsOfPlace(page.slug);
    const written = page.animalsToSpot.filter((spot) => !TEMPLATE_LINE.test(spot.whyItFits));
    const others = page.animalsToSpot.filter((spot) => TEMPLATE_LINE.test(spot.whyItFits));
    const phrase = placePhraseOf(page);

    return markdownDocument(
        {title: `Animals ${phrase}`, url, type: "location guide", place: listedPlaceName(page.name), animals: (recorded?.total ?? 0) + addedByHand.length || undefined, animals_recorded: recorded?.total, updated: day(page.updatedAt)},
        `Animals ${phrase}`,
        plain(page.quickAnswer),
        recorded && countsInWords(recorded, addedByHand.length, phrase),
        photo(page),
        section("The place", facts([
            ["Kind of place", `${PLACE_TYPE_LABELS[page.regionType]}${page.hubRegion ? `, ${REGION_LABELS[page.hubRegion]}` : ""}`],
            ["Part of", placesAbove(page.slug).map(placeLink).join(", ")],
            ["Middle of the place", coordinates(page.slug)]
        ])),
        section(`Animals to look for ${phrase}`,
            list(written.map((spot) => `**${animalLink(spot.speciesSlug)}:** ${sentence(spot.whyItFits)}${spot.rarityHint ? ` How likely: ${sentence(spot.rarityHint)}` : ""}`)),
            others.length > 0 && `Also in the guide: ${others.map((spot) => animalLink(spot.speciesSlug)).join(", ")}.`),
        recorded && everyAnimal(recorded, addedByHand, phrase),
        section(`About the wildlife ${phrase}`, ...page.introduction.map(plain), ...page.whyItMatters.map(plain)),
        section("Best for", list(page.bestFor.map(sentence))),
        section("Tips", list(page.spottingTips.map(sentence))),
        section("Zoos and parks", wildlifePlaces(page.zoosAndParks)),
        section("Wildlife reserves", wildlifePlaces(page.wildlifeReserves)),
        section("Questions and answers", ...(page.faq ?? []).map((item) => `**${plain(item.question)}** ${sentence(item.answer)}`)),
        section("Other places", otherPlaces(page)),
        section("Source", `Text: AnimalDex.${recorded ? ` List of animals: ${recordsSource()}` : ""} ${quoteLine(url)}`)
    );
}

function placeLink(page: LocationPage): string {
    return link(listedPlaceName(page.name), pageUrl(`/locations/${page.slug}`));
}

/** "139 animals on AnimalDex live in Laos. Open sighting records show 131 of them: 40 mammals, 60 birds …" The first number is the one in the page's title. */
function countsInWords(recorded: PlaceAnimals, addedByHand: number, phrase: string): string {
    const counts = recorded.groups.map(({group, animals}) => `${animals.length} ${COUNTED[group][animals.length === 1 ? 0 : 1]}`);
    const most = recorded.animals.slice(0, 10).map((animal) => plain(animal.name));
    const total = recorded.total + addedByHand;
    const shown = addedByHand > 0 ? `Open sighting records show ${recorded.total} of them` : "Open sighting records show them";
    const more = addedByHand > 0 ? ` ${addedByHand === 1 ? "The other one has" : `The other ${addedByHand} have`} no open record and ${addedByHand === 1 ? "was" : "were"} added by hand.` : "";
    return `${total} ${total === 1 ? "animal" : "animals"} on AnimalDex ${total === 1 ? "lives" : "live"} ${phrase}. ${shown}: ${counts.join("; ")}.${more} Recorded most often: ${most.join(", ")}.`;
}

/** The guide's photo with the credit its licence asks for; no credit, no picture. */
function photo(page: LocationPage): Piece {
    const src = ownPictureUrl(page.featuredImage.src);
    const credit = page.featuredImage.caption?.match(/\bPhoto: .+$/)?.[0];
    return src && credit && `![${plain(page.featuredImage.alt)}](${src})\n\n${sentence(credit)}`;
}

/** Two decimals are about a kilometre: enough for a place, and it is the middle of the place, not of a sighting. */
function coordinates(slug: string): Piece {
    const spot = getLocationCoordinate(slug);
    return spot && `latitude ${spot.lat.toFixed(2)}, longitude ${spot.lng.toFixed(2)}`;
}

/** The places this one lies in, the nearest first, up to its country. */
function placesAbove(slug: string): LocationPage[] {
    const country = getLocationCountry(slug);
    const above = getLocationAncestors(slug);
    return country && !above.includes(country) ? [...above, country] : above;
}

/** The guides inside this place, next to it, and the ones its page suggests; each place once. */
function otherPlaces(page: LocationPage): string | null {
    const named = new Set([page, ...placesAbove(page.slug)]);
    const links = (places: readonly LocationPage[]) => {
        const fresh = places.filter((place) => !named.has(place));
        fresh.forEach((place) => named.add(place));
        return fresh.map(placeLink).join(", ");
    };
    const inside = [...getLocationChildren(page.slug)].sort((a, b) => listedPlaceName(a.name).localeCompare(listedPlaceName(b.name), "en"));
    return facts([
        [`Inside ${listedPlaceName(page.name)}`, links(inside)],
        ["Nearest guides", links(getLocationNeighbours(page.slug))],
        ["Read next", links(getRelatedLocations(page.slug, 6))]
    ]);
}

function everyAnimal(recorded: PlaceAnimals, addedByHand: readonly PlaceAnimal[], phrase: string): string | null {
    const intro = "From open sighting records, the most often recorded first in each group. It lists animals with an AnimalDex guide, so it is not every species that lives there.";
    return section(`Every animal recorded ${phrase} (${recorded.total})`,
        [intro, addressRule("/animals", recorded.animals)].filter(Boolean).join(" "),
        ...recorded.groups.map(({group, animals}) => `**${ANIMAL_GROUP_LABELS[group].en} (${animals.length}):** ${guideNames("/animals", animals)}`),
        addedByHand.length > 0 && `**Added by hand (${addedByHand.length}):** ${guideNames("/animals", addedByHand)}. ${addedByHand.length === 1 ? "It lives" : "They live"} `
            + `${phrase} too, but no open record shows it. Sightings of threatened animals are often kept secret.`);
}

function wildlifePlaces(places: readonly WildlifePlace[] | undefined): string | null {
    return list((places ?? []).map((place) => `**${plain(place.name)}**, ${plain(place.locationName)}: ${sentence(place.shortDescription)}`));
}
