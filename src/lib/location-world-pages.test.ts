import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import englishOnlySlugs from "@/data/english-only-location-slugs.json";
import {getLocationAncestors, getLocationChildren, getLocationCountry, getLocationNeighbours} from "@/data/location-family";
import {animalsNamedMost, buildLocationDirectory, locationTypes, placeGuides, regionPhotos} from "@/data/location-hub";
import {LOCATION_HUB_REGIONS} from "@/data/location-types";
import {getRelatedLocations, locationPages} from "@/data/locations";
import {countPlaceAnimals, getPlaceAnimals, placesWithAnimals} from "@/data/place-animals";
import {getPlaceSightings, placesWithSightings} from "@/data/place-sightings";
import {buildContentMetadata} from "@/lib/content-metadata";
import {animalLinksHtml, packAnimals, unpackAnimals} from "@/lib/location-animal-list";
import {allNames, closestName, countPlaces, filterPlaces, hasType, HUB_TYPES, isCalled, packPlaces, unpackPlaces, type DirectoryPlace} from "@/lib/location-directory";
import {LOCATION_GUIDE_WORDS} from "@/lib/location-guide-words";
import {besideLongitude, spreadPins} from "@/lib/location-map-pins";
import {animalItemListSchema, animalsForItemList, guideSchemas, locationPhotoSchema, photoCredit, placeNodeId, placeSchemaType, schemaScript} from "@/lib/location-structured-data";
import {LOCATION_TITLE_MAX, locationTitle, placePhraseOf} from "@/lib/location-titles";
import {buildLocationTree} from "@/lib/location-tree";
import {animalsOfPlace} from "@/lib/machine-copies/place-records";
import {isPublishedAnimalSlug} from "@/lib/published-seo-slugs";

const slugs = new Set(locationPages.map((page) => page.slug));
const worldPages = locationPages.filter((page) => page.englishOnly);
const bytes = (text: string) => Buffer.byteLength(text);

test("a title names the place and the recorded animals, and fits a search result", () => {
    assert.equal(locationTitle("in Zambia", 162), "Animals in Zambia: 162 Species You Can Spot");
    // A long name loses words; the place and the number stay.
    assert.equal(locationTitle("in the Democratic Republic of the Congo", 117), "Animals in the Democratic Republic of the Congo: 117 Species");
    // No list, or next to none: no number, rather than one that says little about the place.
    assert.equal(locationTitle("at London Zoo", 0), "Animals at London Zoo: What You Can Spot");

    for (const page of worldPages) {
        assert.equal(page.title, locationTitle(page.placePhrase as string, countPlaceAnimals(page.slug)), page.slug);
        assert.ok(page.title.length <= LOCATION_TITLE_MAX, `${page.title} is ${page.title.length} characters`);
        assert.equal(page.publishedAt, "2026-12-29", page.slug);
    }
    const titles = locationPages.map((page) => page.title);
    assert.deepEqual(titles.filter((title, index) => titles.indexOf(title) !== index), [], "two guides with one title");
});

test("every guide brings its place after the right preposition", () => {
    assert.equal(placePhraseOf({name: "French Riviera", placePhrase: "on the French Riviera and in Provence"}), "on the French Riviera and in Provence");
    assert.equal(placePhraseOf({name: "Peru"}), "in Peru");
    for (const page of locationPages) assert.match(page.placePhrase ?? "", /^(in|on|at|along) \S/, page.slug);
});

test("a guide in English only has one address, and the middleware's list names exactly these guides", () => {
    assert.ok(worldPages.length > 400);
    assert.deepEqual(worldPages.map((page) => page.slug).sort(), [...(englishOnlySlugs as string[])].sort());

    const page = readFileSync("src/app/[locale]/(composited)/locations/[slug]/page.tsx", "utf8");
    assert.match(page, /locationPages\.flatMap\(\(page\) => \(page\.englishOnly \? \["en"\] : \["en", "id"\]\)/);

    const metadata = (slug: string) => {
        const guide = locationPages.find((entry) => entry.slug === slug);
        assert.ok(guide, slug);
        return buildContentMetadata({locale: "en", pathname: `/locations/${slug}`, title: guide.title, description: guide.description, featuredImage: guide.featuredImage}).alternates;
    };
    assert.deepEqual(metadata("zambia")?.languages, {"x-default": "/locations/zambia", en: "/locations/zambia"});
    assert.equal(metadata("zambia")?.canonical, "/locations/zambia");
    assert.equal((metadata("bali")?.languages as Record<string, string>).id, "/id/locations/bali", "older guides keep their Indonesian page");
});

test("the full list of a place: every animal once, every link to a page that exists, about 60 bytes each", () => {
    const missing = new Set<string>();
    for (const place of placesWithAnimals) {
        assert.ok(slugs.has(place), `${place} has a list but no guide`);
        const list = getPlaceAnimals(place);
        assert.ok(list, place);
        assert.equal(list.total, countPlaceAnimals(place), place);
        assert.equal(list.groups.reduce((sum, group) => sum + group.animals.length, 0), list.total, `${place}: groups`);
        assert.equal(new Set(list.animals.map((animal) => animal.slug)).size, list.total, `${place}: an animal twice`);
        for (const {slug} of list.animals) if (!isPublishedAnimalSlug(slug)) missing.add(slug);
    }
    assert.deepEqual(Array.from(missing), [], "these animals have no page to link to");

    const biggest = getPlaceAnimals("united-states");
    assert.ok(biggest && biggest.total > 700);
    const packed = packAnimals(biggest.animals);
    assert.deepEqual(unpackAnimals(packed), biggest.animals.map(({slug, name}) => ({slug, name})));
    const html = animalLinksHtml(packed);
    assert.equal(html.match(/<a href="\/animals\//g)?.length, biggest.total);
    assert.doesNotMatch(html, /class=|\/id\//);
    assert.ok(bytes(html) / biggest.total < 62, `${Math.round(bytes(html) / biggest.total)} bytes an animal in the page`);
    assert.ok(bytes(packed) / biggest.total < 24, `${Math.round(bytes(packed) / biggest.total)} bytes an animal in its data`);
});

test("names with quotes and accents survive the packing, and cannot break out of the page", () => {
    const animals = [{slug: "lion", name: "Lion"}, {slug: "pallass-cat", name: "Pallas's Cat"}, {slug: "x", name: "<b>A|B=C</b>"}];
    assert.equal(packAnimals(animals.slice(0, 2)), "lion|pallass-cat=Pallas's Cat");
    assert.deepEqual(unpackAnimals(""), []);
    assert.equal(animalLinksHtml(packAnimals(animals.slice(2))), "<a href=\"/animals/x\">&lt;b&gt;A B C&lt;/b&gt;</a>");
});

test("recorded sightings: rounded positions on the globe, one pin an animal, animals that have a page", () => {
    assert.ok(placesWithSightings.length > 0);
    for (const place of placesWithSightings) {
        assert.ok(slugs.has(place), `${place} has sightings but no guide`);
        const sightings = getPlaceSightings(place);
        assert.ok(sightings.length > 0 && sightings.length <= 24, `${place}: ${sightings.length} pins`);
        assert.equal(new Set(sightings.map(({slug}) => slug)).size, sightings.length, `${place}: an animal twice`);
        for (const {slug, lat, lng} of sightings) {
            assert.ok(isPublishedAnimalSlug(slug), `${place}: ${slug} has no page`);
            assert.ok(Number(lat.toFixed(2)) === lat && Number(lng.toFixed(2)) === lng, `${place}: ${slug} is not rounded`);
        }
    }
    assert.deepEqual(getPlaceSightings("no-such-place"), []);
});

test("picture pins stand clear of each other and of the place dots, near where the animal was recorded", () => {
    const crowd = Array.from({length: 18}, (_, index) => ({x: 200 + (index % 3) * 4, y: 150 + (index % 5) * 3}));
    const dots = [{x: 202, y: 152}, {x: 320, y: 40}];
    const pins = spreadPins(crowd, 34, dots, 28);
    assert.deepEqual(pins, spreadPins(crowd, 34, dots, 28), "the same map every time");
    for (const [index, pin] of pins.entries()) {
        for (const other of pins.slice(index + 1)) assert.ok(Math.hypot(pin.x - other.x, pin.y - other.y) > 34 * 0.8, "two pictures cover each other");
        assert.ok(Math.hypot(pin.x - crowd[index].x, pin.y - crowd[index].y) < 160, "a picture far from its record");
    }
    // Alone on the map a pin stays on its spot.
    assert.deepEqual(spreadPins([{x: 10, y: 10}, {x: 400, y: 300}], 34), [{x: 10, y: 10}, {x: 400, y: 300}]);
    // Fiji: a record east of the date line is drawn beside the ones west of it.
    assert.equal(besideLongitude(-179.5, 178), 180.5);
    assert.equal(besideLongitude(177, 178), 177);
});

test("no guide is an orphan: parents exist, and every guide is linked from at least two others", () => {
    const linkedFrom = new Map<string, Set<string>>();
    for (const page of locationPages) {
        if (page.parentSlug) assert.ok(slugs.has(page.parentSlug), `${page.slug}: parent ${page.parentSlug} has no guide`);
        for (const slug of page.relatedLocationSlugs ?? []) assert.ok(slugs.has(slug), `${page.slug}: related ${slug} has no guide`);
        const links = [
            ...getLocationAncestors(page.slug), ...getLocationChildren(page.slug), ...getLocationNeighbours(page.slug), getLocationCountry(page.slug)
        ].flatMap((other) => other?.slug ?? []);
        assert.ok(!links.includes(page.slug), `${page.slug} links to itself`);
        for (const slug of links) linkedFrom.set(slug, (linkedFrom.get(slug) ?? new Set<string>()).add(page.slug));
    }
    assert.deepEqual(locationPages.filter((page) => (linkedFrom.get(page.slug)?.size ?? 0) < 2).map((page) => page.slug), []);
    assert.deepEqual(getLocationAncestors("ubud").map((page) => page.slug).slice(0, 2), slugs.has("ubud") ? ["bali", "indonesia"] : []);
});

test("a loop of parents ends, and a region across borders belongs to no country", () => {
    const tree = buildLocationTree([
        {slug: "a", regionType: "region", parentSlug: "b", lat: 0, lng: 0},
        {slug: "b", regionType: "region", parentSlug: "a", lat: 1, lng: 1},
        {slug: "kenya", regionType: "country", countryCode: "KE", lat: 0, lng: 38},
        {slug: "masai-mara", regionType: "park", parentSlug: "kenya", countryCode: "KE", lat: -1.5, lng: 35},
        {slug: "lake-victoria", regionType: "region", lat: -1, lng: 33}
    ]);
    assert.deepEqual(tree.ancestors("a").map((place) => place.slug), ["b"]);
    assert.equal(tree.country("masai-mara")?.slug, "kenya");
    assert.equal(tree.country("lake-victoria"), null);
    assert.equal(tree.countryCode("masai-mara"), "KE");
});

test("related guides: as many as asked for, never the guide itself, never one twice", () => {
    for (const page of locationPages) {
        const related = getRelatedLocations(page.slug, 6).map((entry) => entry.slug);
        assert.equal(related.length, 6, page.slug);
        assert.equal(new Set([page.slug, ...related]).size, 7, page.slug);
    }
});

test("the hub's directory holds every guide exactly once, in under 25 bytes each", () => {
    const directory = buildLocationDirectory();
    assert.deepEqual(directory.map((row) => row.region), [...LOCATION_HUB_REGIONS], "all seven parts of the world");
    const everyPlace = (places: DirectoryPlace[]): DirectoryPlace[] => places.flatMap((place) => [place, ...everyPlace(place.inside)]);
    const listed = directory.flatMap((row) => everyPlace([...row.places, ...row.acrossBorders]));
    assert.deepEqual(listed.map((place) => place.slug).sort(), locationPages.map((page) => page.slug).sort());
    assert.equal(listed.length, directory.reduce((sum, row) => sum + countPlaces(row.places) + countPlaces(row.acrossBorders), 0));

    let size = 0;
    for (const row of directory) {
        for (const places of [row.places, row.acrossBorders]) {
            const packed = packPlaces(places);
            assert.deepEqual(unpackPlaces(packed), places, row.region);
            size += bytes(packed);
        }
    }
    assert.ok(size / listed.length < 25, `${size} bytes for ${listed.length} guides`);

    const kenya = directory[0].places.find((place) => place.slug === "kenya");
    assert.ok(kenya?.inside.some((place) => place.slug === "masai-mara"), "the Masai Mara stands under Kenya");
    assert.equal(kenya?.animals, countPlaceAnimals("kenya"));
});

test("a place has one number everywhere, and only animals with an open record are called recorded", () => {
    const {recorded, addedByHand} = animalsOfPlace("laos");
    assert.ok(recorded && addedByHand.length > 1, "Laos has animals whose positions are kept secret");
    assert.equal(recorded.total + addedByHand.length, countPlaceAnimals("laos"));
    const laos = buildLocationDirectory().flatMap((row) => row.places).find((place) => place.slug === "laos");
    assert.equal(laos?.animals, countPlaceAnimals("laos"), "the hub gives the number the title gives");
    const guide = locationPages.find((page) => page.slug === "laos");
    assert.ok(guide?.title.includes(`: ${countPlaceAnimals("laos")} Species`), guide?.title);

    const page = readFileSync("src/app/[locale]/(composited)/locations/[slug]/page.tsx", "utf8");
    assert.match(page, /recordedIntro, \{count: number\(recorded\.total\)\}/);
    assert.match(page, /recordedSpecies, \{count: number\(recorded\.total \+ addedByHand\.length\)\}/);
    assert.match(page, /addedByHand\.length > 0 && fillLocationsWords\(addedByHand\.length === 1 \? guideWords\.recordedMoreOne : guideWords\.recordedMore, /);
    // The lists come from GBIF, the pins from iNaturalist: each is credited where it is shown.
    for (const words of [LOCATION_GUIDE_WORDS.en, LOCATION_GUIDE_WORDS.id]) {
        assert.match(words.mapSightings, /iNaturalist.*CC0.*CC BY/);
        assert.doesNotMatch(words.mapSightings, /GBIF/);
        assert.match(words.hubNumbers, /GBIF/);
    }
});

test("the directory's search keeps a country above its match, and words begin where the typed word does", () => {
    const place = (name: string, inside: DirectoryPlace[] = [], types = 0): DirectoryPlace =>
        ({slug: name.toLowerCase().replace(/ /g, "-"), name, types, animals: 1, englishOnly: true, inside});
    const places = [place("Kenya", [place("Masai Mara"), place("Nairobi")]), place("Peru", [place("Lima")])];
    const names = (query: string) => {
        const found = filterPlaces(places, isCalled(query));
        return [found.count, ...found.places.flatMap((entry) => [entry.name, ...entry.inside.map((inner) => inner.name)])];
    };
    assert.deepEqual(names("mara"), [1, "Kenya", "Masai Mara"]);
    assert.deepEqual(names("KENYA"), [3, "Kenya", "Masai Mara", "Nairobi"]);
    assert.deepEqual(names("ara"), [0]);
    assert.deepEqual(filterPlaces([place("Rome", [], 1 << HUB_TYPES.indexOf("city"))], (entry) => hasType(entry, "city")).count, 1);
});

test("the directory's search knows the short names of countries and puts the place that was meant first", () => {
    const regions = buildLocationDirectory();
    const found = (query: string) => regions.flatMap((row) => filterPlaces(row.places, isCalled(query)).places.map((place) => place.name));
    assert.deepEqual(found("uae"), ["United Arab Emirates"]);
    assert.ok(found("USA").includes("United States"));
    assert.deepEqual(found("holland"), ["Netherlands"]);
    // The regions are put in order by the closest name in them: "jordan" is the country, not a park of that name elsewhere.
    const closest = (query: string) => regions.map((row) => ({region: row.region, rank: closestName(allNames(row.places), query)}))
        .filter(({rank}) => rank < Infinity).sort((a, b) => a.rank - b.rank)[0]?.region;
    for (const name of ["kenya", "usa", "bali", "uae"]) {
        const slug = {kenya: "kenya", usa: "united-states", bali: "bali", uae: "united-arab-emirates"}[name];
        assert.equal(closest(name), regions.find((row) => row.pages.some((page) => page.slug === slug))?.region, name);
    }
    assert.equal(closest("atlantis-under-the-sea"), undefined);
});

test("a guide's kinds of place come from whole words", () => {
    const page = {name: "Testland", regionType: "country" as const, description: "The capacity of its reserved seats.", quickAnswer: "Snakes in the outskirts.", bestFor: []};
    assert.deepEqual(locationTypes(page), []);
    assert.deepEqual(locationTypes({...page, regionType: "city", description: "Mangroves and a national park."}).sort(), ["backyard", "city", "park", "wetland"]);
});

test("the hub shows a few guides as cards and names well-known animals", () => {
    const directory = buildLocationDirectory();
    for (const row of directory) {
        const photos = regionPhotos(row.pages, new Set(["bali"]));
        assert.ok(photos.length <= 2, row.region);
        for (const page of photos) assert.doesNotMatch(page.featuredImage.src, /placeholders/, page.slug);
    }
    assert.ok(animalsNamedMost(locationPages, 80).includes("Green Sea Turtle"));
    const guides = placeGuides();
    assert.ok(guides.length >= 16 && guides.every((guide) => guide.places > 0 && !/[A-Z]/.test(guide.words)));

    const hub = readFileSync("src/app/[locale]/(composited)/locations/page.tsx", "utf8");
    const client = readFileSync("src/app/[locale]/(composited)/locations/locations-hub-client.tsx", "utf8");
    assert.match(hub, /types: locale === localeConfig\.defaultLocale \? markdownAlternateTypes\("\/locations"\) : undefined/);
    assert.equal(hub.match(/<h1/g)?.length, 1);
    assert.doesNotMatch(client, /<h1/, "the page has its one h1 already");
});

test("a place is what it is to a search engine, with its photo's credit and no more than fifty animals", () => {
    assert.equal(placeSchemaType({regionType: "country", name: "Zambia"}), "Country");
    assert.equal(placeSchemaType({regionType: "region", name: "Alabama"}), "AdministrativeArea");
    assert.equal(placeSchemaType({regionType: "region", name: "Sahara Desert"}), "TouristDestination");
    assert.equal(placeSchemaType({regionType: "zoo", name: "London Zoo"}), "Zoo");

    assert.deepEqual(photoCredit("A hippo. Photo: Ann B, Jr., CC BY-SA 4.0, via Wikimedia Commons."), {
        author: "Ann B, Jr.", licence: "CC BY-SA 4.0", via: "Wikimedia Commons", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/"
    });
    assert.equal(photoCredit("A hippo. Photo: ann_b, CC BY 4.0, via iNaturalist.")?.via, "iNaturalist");
    assert.equal(photoCredit("A hippo. Photo: ann_b, CC0, via iNaturalist.")?.licenceUrl, "https://creativecommons.org/publicdomain/zero/1.0/");
    assert.equal(photoCredit("A hippo at dusk."), null);
    const photo = {src: "https://x.test/a.webp", alt: "A hippo", width: 10, height: 5, caption: "A hippo. Photo: ann_b, CC0, via iNaturalist.", source: "https://www.inaturalist.org/observations/1"};
    assert.equal(locationPhotoSchema(photo, (path) => path)?.acquireLicensePage, photo.source);
    assert.equal(locationPhotoSchema({...photo, src: "/images/placeholders/x.svg"}, (path) => path), null);

    const zambia = getPlaceAnimals("zambia")?.animals ?? [];
    const chosen = [{slug: "shoebill", name: "Shoebill"}, ...zambia.slice(0, 3)];
    const listed = animalsForItemList(chosen, zambia);
    assert.equal(listed.length, 50);
    assert.equal(listed[0].slug, "shoebill");
    const list = animalItemListSchema({pageUrl: "https://x.test/locations/zambia", siteUrl: "https://x.test", name: "Animals", packed: packAnimals(listed), total: zambia.length});
    assert.equal((list.itemListElement as unknown[]).length, 50);
    assert.equal(list.numberOfItems, zambia.length, "the number is that of the whole list, as schema.org wants it");
    assert.equal(animalItemListSchema({pageUrl: "", siteUrl: "", name: "", packed: packAnimals(chosen)}).numberOfItems, chosen.length);
    assert.equal(new Set((list.itemListElement as {url: string}[]).map((item) => item.url)).size, 50);
});

test("place, article and breadcrumbs name each other by @id", () => {
    const pageUrl = "https://x.test/id/locations/bali";
    const englishUrl = "https://x.test/locations/bali";
    const [place, article, crumbs] = guideSchemas({
        page: {name: "Bali", regionType: "island", title: "Animals in Bali", description: "</script><b>", publishedAt: "2026-01-01", keywords: ["bali"]},
        locale: "id", pageUrl, englishUrl, coordinate: {lat: -8.2, lng: 115.2},
        around: [{name: "Indonesia", regionType: "country", englishUrl: "https://x.test/locations/indonesia", url: "https://x.test/id/locations/indonesia"}],
        countryCode: "ID", photo: null, fallbackImage: "https://x.test/f.webp",
        authorship: {author: {"@type": "Organization", name: "A"}, publisher: {"@type": "Organization", name: "A"}},
        crumbs: [{name: "Bali", url: pageUrl}]
    });
    assert.equal(place["@id"], placeNodeId(englishUrl), "one place in every language");
    assert.deepEqual(article.about, {"@type": "TouristDestination", "@id": place["@id"]});
    assert.deepEqual(place.subjectOf, {"@type": "Article", "@id": article["@id"]});
    assert.equal((place.containedInPlace as {name: string}).name, "Indonesia");
    assert.equal(crumbs["@id"], `${pageUrl}#breadcrumbs`);
    assert.doesNotMatch(schemaScript([place]), /<\//, "no text can close the script tag");
});

test("the new words exist in both languages with the same blanks", () => {
    const blanks = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    const {en, id} = LOCATION_GUIDE_WORDS;
    assert.deepEqual(Object.keys(id), Object.keys(en));
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
        assert.ok(id[key].trim(), key);
        assert.deepEqual(blanks(id[key]), blanks(en[key]), key);
    }
});

test("the sections of a guide start with their answer, not with a sentence about the page", () => {
    const page = readFileSync("src/app/[locale]/(composited)/locations/[slug]/page.tsx", "utf8");
    for (const section of ["quickAnswer", "whyItMatters", "animalsToSpot", "bestFor", "spottingTips", "faq"]) {
        assert.ok(page.includes(`t("${section}Title")`), `${section} keeps its heading`);
        assert.ok(!page.includes(`${section}Description`), `${section} has no sentence about itself`);
    }
});
