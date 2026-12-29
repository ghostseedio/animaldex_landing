/**
 * What there is: every animal guide and every location guide in one list, as Markdown ("/animals.md", "/locations.md")
 * and as data ("/data/animals.json", "/data/locations.json"). Nothing about players is in any of the four.
 */
import {getLocationCoordinate} from "@/data/location-coordinates";
import {getLocationAncestors, getLocationCountry, getLocationCountryCode} from "@/data/location-family";
import {LOCATION_HUB_REGIONS, type LocationPage} from "@/data/location-types";
import {locationPages} from "@/data/locations";
import {ANIMAL_GROUP_LABELS, ANIMAL_GROUPS, countPlaceAnimals, placeAnimalsSource} from "@/data/place-animals";
import {animalCatalogue, artworkUrl, type CatalogueAnimal} from "@/lib/machine-copies/catalogue";
import {pageUrl} from "@/lib/machine-copies/links";
import {day, link, list, markdownDocument, plain, section} from "@/lib/machine-copies/markdown";
import {listedPlaceName, PLACE_TYPE_LABELS, REGION_LABELS} from "@/lib/machine-copies/place-names";
import {animalsOfPlace, placesOfAnimal} from "@/lib/machine-copies/place-records";
import {recordsSource} from "@/lib/machine-copies/species";

const count = (value: number) => value.toLocaleString("en-US");

/** "In this order: Mammals (638); Birds (701) …": a program that reads only the first part of a long list knows what follows. */
function orderLine(parts: readonly {title: string; lines: readonly string[]}[]): string {
    return `In this order: ${parts.map(({title, lines}) => `${title} (${count(lines.length)})`).join("; ")}.`;
}

/** "/animals.md": every animal by group, A to Z. */
export function animalsIndexCopy(): string {
    const animals = animalCatalogue();
    const line = (animal: CatalogueAnimal) => `${link(animal.name, pageUrl(`/animals/${animal.slug}`))}${animal.scientificName ? `: ${plain(animal.scientificName)}` : ""}`;
    const linesOf = (belongs: (animal: CatalogueAnimal) => boolean) => animals.filter(belongs).map(line);
    const parts = [
        ...ANIMAL_GROUPS.map((group) => ({title: ANIMAL_GROUP_LABELS[group].en, lines: linesOf((animal) => animal.group === group), about: null})),
        {title: "Not sorted yet", lines: linesOf((animal) => !animal.group && !animal.legendary), about: null},
        {title: "Legendary Earth Beasts", lines: linesOf((animal) => animal.legendary), about: "Rocks and places that look like an animal or are tied to a story about one. They are not living species."}
    ].filter(({lines}) => lines.length > 0);

    return markdownDocument(
        {title: "Animals on AnimalDex", url: pageUrl("/animals"), type: "index", animals: animals.length},
        "Animals on AnimalDex",
        `Every animal with a guide on AnimalDex, ${count(animals.length)} in all, by group and from A to Z: name, link, scientific name. `
        + "A guide says where the animal lives, what it eats, how to recognise it and in which places it has been recorded. "
        + `Add .md to a link for the guide as plain text. The same list as data: ${link("animals.json", pageUrl("/data/animals.json"))}. By place: ${link("locations.md", pageUrl("/locations.md"))}.`,
        orderLine(parts),
        ...parts.map(({title, lines, about}) => section(`${title} (${count(lines.length)})`, about, list(lines)))
    );
}

const byName = (a: LocationPage, b: LocationPage) => listedPlaceName(a.name).localeCompare(listedPlaceName(b.name), "en");

/** Every place under the one it is listed with: its country, or the largest place around it where that has no guide. */
function placesByHead(): Map<LocationPage | null, LocationPage[]> {
    const heads = new Map<LocationPage | null, LocationPage[]>();
    for (const page of [...locationPages].sort(byName)) {
        const head = page.regionType === "country" ? null : getLocationCountry(page.slug) ?? getLocationAncestors(page.slug).at(-1) ?? null;
        heads.set(head, [...(heads.get(head) ?? []), page]);
    }
    return heads;
}

/** "/locations.md": every place by part of the world; the places inside a country stand under it. */
export function locationsIndexCopy(): string {
    const line = (page: LocationPage) => {
        const animals = countPlaceAnimals(page.slug);
        return `${link(listedPlaceName(page.name), pageUrl(`/locations/${page.slug}`))}: ${PLACE_TYPE_LABELS[page.regionType].toLowerCase()}`
            + (animals > 0 ? `, ${animals} ${animals === 1 ? "animal" : "animals"}` : "");
    };
    const heads = placesByHead();
    const linesOf = (page: LocationPage) => [`- ${line(page)}`, ...(heads.get(page) ?? []).map((place) => `  - ${line(place)}`)];
    const parts = LOCATION_HUB_REGIONS.map((region) => ({
        title: REGION_LABELS[region],
        lines: (heads.get(null) ?? []).filter((page) => page.hubRegion === region).flatMap(linesOf)
    })).filter(({lines}) => lines.length > 0);

    return markdownDocument(
        {title: "Places on AnimalDex", url: pageUrl("/locations"), type: "index", places: locationPages.length},
        "Places on AnimalDex",
        `Every place with a guide on AnimalDex, ${count(locationPages.length)} in all, by part of the world. A guide answers "which animals live in this `
        + "place\": the ones to look for, when and how likely, and every AnimalDex animal that lives there. "
        + `Add .md to a link for the guide as plain text. The same list as data: ${link("locations.json", pageUrl("/data/locations.json"))}. By animal: ${link("animals.md", pageUrl("/animals.md"))}.`,
        `The numbers count the animals with an AnimalDex guide that live there: from open sighting records, and a few added by hand where no open record shows them. ${recordsSource()}`,
        orderLine(parts),
        ...parts.map(({title, lines}) => section(`${title} (${count(lines.length)})`, lines.join("\n")))
    );
}

const recordsRead = day(placeAnimalsSource.generatedAt);
const source = {name: placeAnimalsSource.name, url: placeAnimalsSource.url, licence: placeAnimalsSource.licence, read: recordsRead};

/** "/data/animals.json". Fields are only ever added: scripts rely on the names. */
export function animalsData() {
    const animals = animalCatalogue().map((animal) => ({
        slug: animal.slug,
        name: animal.name,
        scientificName: animal.scientificName,
        // The rock formations are no group of living animals; whoever wants only species leaves this word out.
        group: animal.legendary ? "legendary-earth-beast" : animal.group,
        url: pageUrl(`/animals/${animal.slug}`),
        markdown: pageUrl(`/animals/${animal.slug}.md`),
        image: artworkUrl(animal.slug),
        places: placesOfAnimal(animal.slug).recorded.length
    }));
    return {
        about: "Every animal with a guide on AnimalDex. places is the number of AnimalDex location guides the animal has been recorded in, from open "
            + "sighting records; the Markdown copy also names the few places where it lives without such a record. image is a drawing by AnimalDex, or null. "
            + "The entries of the group legendary-earth-beast are rocks and places, not species.",
        terms: "You may quote the guides with a link to the page.",
        records: source,
        count: animals.length,
        animals
    };
}

/** "/data/locations.json". */
export function locationsData() {
    const locations = locationPages.map((page) => {
        const spot = getLocationCoordinate(page.slug);
        const {recorded} = animalsOfPlace(page.slug);
        return {
            slug: page.slug,
            name: listedPlaceName(page.name),
            type: page.regionType,
            region: page.hubRegion ?? null,
            countryCode: getLocationCountryCode(page.slug) ?? null,
            lat: spot ? round(spot.lat) : null,
            lng: spot ? round(spot.lng) : null,
            url: pageUrl(`/locations/${page.slug}`),
            markdown: pageUrl(`/locations/${page.slug}.md`),
            animals: countPlaceAnimals(page.slug),
            animalsRecorded: recorded?.total ?? 0,
            firstAnimals: (recorded?.animals ?? []).slice(0, 12).map((animal) => animal.slug)
        };
    }).sort((a, b) => a.slug.localeCompare(b.slug, "en"));
    return {
        about: "Every place with a guide on AnimalDex. lat and lng are the middle of the place. animals counts the animals with an AnimalDex guide that live there; "
            + "animalsRecorded counts those of them in open sighting records; firstAnimals are the twelve recorded most often, by the slug used in animals.json. The Markdown copy lists them all, "
            + "and names the few that live there without an open record.",
        terms: "You may quote the guides with a link to the page.",
        records: source,
        count: locations.length,
        locations
    };
}

/** Two decimals, about a kilometre: the middle of a country or a city needs no more. */
function round(value: number): number {
    return Math.round(value * 100) / 100;
}
