/**
 * Rebuilds src/data/place-animals.json: which of our animals have been recorded in each place.
 *
 *   node scripts/refreshPlaceAnimals.mjs                      every place (about an hour, gently)
 *   node scripts/refreshPlaceAnimals.mjs --only=zambia,bali   these places, the others stay as they are
 *   node scripts/refreshPlaceAnimals.mjs --only=bali --dry    show what would change, write nothing
 *   node scripts/refreshPlaceAnimals.mjs --by-hand            only take over also-here.json, not-here.json and
 *                                                             only-in.json; asks nobody and takes a second
 *
 * Records come from GBIF's open search (no key; CC0 and CC BY records only). A raw count is not proof that an animal
 * lives somewhere: zoos, escaped pets, lost migrants and wrong names are in there too. So a species is listed only when
 *   1. the place lies in a zone the species lives in, or has settled in (species.json: native zones, then introduced),
 *   2. it is recorded often enough next to the other animals of its group there, and
 *   3. nobody has struck it off by hand for that place (not-here.json, only-in.json).
 *
 * Open records leave gaps, above all for threatened animals whose sightings are kept secret (elephants in Myanmar, tigers
 * in Taman Negara). Those are named by hand in also-here.json and stand at the end of a place's list. A place also has
 * every animal that its parts have: what lives in Kruger lives in South Africa ("in" in places.json).
 *
 * New place: add its outline and zones to scripts/place-animals/places.json. New species: add its GBIF species key,
 * group and zones to species.json. Zone codes are explained in scripts/place-animals/README.md, and so is what to do when
 * GBIF files an animal under several species or under a name it cannot place.
 */
import {readFileSync, writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const read = (path) => JSON.parse(readFileSync(here(path), "utf8"));
const OUT = "../src/data/place-animals.json";
const GROUPS = ["mammals", "birds", "reptiles", "amphibians", "fish", "insects", "sealife"];
/** A place with fewer animals than this has no list, and should have no guide. */
const FEWEST = 20;

const places = read("place-animals/places.json");
const species = read("place-animals/species.json");
const notHere = read("place-animals/not-here.json");
const onlyIn = read("place-animals/only-in.json");
const alsoHere = read("place-animals/also-here.json");
const before = read(OUT);
const option = (name) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.split("=")[1];
const only = option("only")?.split(",");
const dry = process.argv.includes("--dry");
const byHand = process.argv.includes("--by-hand");

const signedArea = (ring) => ring.slice(1).reduce((sum, [x, y], i) => sum + (x - ring[i][0]) * (y + ring[i][1]), 0);
function geometry(rings) {
    // GBIF wants outer rings counter-clockwise; clockwise means "everything except this"
    const parts = rings.map((ring) => (signedArea(ring) > 0 ? [...ring].reverse() : ring))
        .map((ring) => `((${ring.map(([x, y]) => `${x} ${y}`).join(",")}))`);
    return `geometry=${encodeURIComponent(parts.length === 1 ? `POLYGON${parts[0]}` : `MULTIPOLYGON(${parts.join(",")})`)}`;
}
function whereIs(src) {
    const [kind, value] = [src.slice(0, src.indexOf(":")), src.slice(src.indexOf(":") + 1)];
    if (kind === "cc") return value.split("+").map((code) => `country=${code}`).join("&");
    if (kind === "gadm") return value.split("+").map((id) => `gadmGid=${encodeURIComponent(id)}`).join("&");
    if (kind === "lat") return `decimalLatitude=${encodeURIComponent(value)}`;
    if (kind === "box") {
        const [w, s, e, n] = value.split(",").map(Number);
        return geometry([[[w, s], [e, s], [e, n], [w, n], [w, s]]]);
    }
    return geometry(value.split("&").map((ring) => ring.split(";").map((point) => point.split(",").map(Number))));
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function ask(url) {
    let last = "";
    for (let attempt = 1; attempt <= 7; attempt++) {
        try {
            const response = await fetch(url, {headers: {Accept: "application/json"}, signal: AbortSignal.timeout(60_000)});
            if (response.ok) return await response.json();
            last = `HTTP ${response.status}`;
            if (response.status === 400) break;
            await wait((response.status === 429 ? 2500 : 900) * attempt);
        } catch (error) {
            last = String(error);
            await wait(1000 * attempt);
        }
    }
    throw new Error(`GBIF did not answer (${last})`);
}

const FILTER = "license=CC0_1_0&license=CC_BY_4_0&occurrenceStatus=PRESENT&year=2000%2C2026" +
    "&basisOfRecord=HUMAN_OBSERVATION&basisOfRecord=MACHINE_OBSERVATION&basisOfRecord=OBSERVATION&limit=0";
/** What GBIF calls an animal: species keys, and names it has records under but no species for. */
const idsOf = ([key]) => [key].flat();
const ids = Array.from(new Set(Object.values(species).flatMap(idsOf)));
const keys = ids.filter((id) => typeof id === "number");
const looseNames = ids.filter((id) => typeof id === "string");

/**
 * Records in one place by species key, or by the name they came with (which GBIF answers in small letters). More than
 * about 150 values in one question make it answer 400.
 */
async function countsBy(src, field, values) {
    const counts = {};
    for (let i = 0; i < values.length; i += 120) {
        const part = values.slice(i, i + 120);
        const answer = await ask(`https://api.gbif.org/v1/occurrence/search?${whereIs(src)}&${FILTER}` +
            `&facet=${field}&facetLimit=300&${part.map((value) => `${field}=${encodeURIComponent(value)}`).join("&")}`);
        for (const {name, count} of answer.facets[0]?.counts ?? []) counts[name.toLowerCase()] = (counts[name.toLowerCase()] ?? 0) + count;
    }
    return counts;
}
const countsIn = async (src) => ({...await countsBy(src, "speciesKey", keys), ...await countsBy(src, "verbatimScientificName", looseNames)});

/** A list with the animals that are known to live there put at its end. */
const withAlsoHere = (place, list) => [...list, ...(alsoHere[place] ?? []).filter((slug) => species[slug] && !list.includes(slug))];

function animalsOf(place, counts) {
    const {zones, sea} = places[place];
    const here_ = new Set(zones.split(" "));
    const seen = Object.entries(species).map(([slug, [key, group, native, settled, shore]]) => ({
        slug, group, count: idsOf([key]).reduce((sum, id) => sum + (counts[String(id).toLowerCase()] ?? 0), 0),
        native: native.split(" ").filter(Boolean), settled: settled.split(" ").filter(Boolean), shore
    }))
        .filter((animal) => animal.count > 0);
    const usual = {};
    for (const group of GROUPS) {
        const sorted = seen.filter((animal) => animal.group === group).map((animal) => animal.count).sort((a, b) => b - a);
        usual[group] = sorted[Math.floor(sorted.length / 4)] ?? 0;
    }
    const struck = new Set(notHere[place] ?? []);
    const recorded = seen.filter(({slug, group, count, native, settled, shore}) => {
        if (struck.has(slug) || (onlyIn[slug] && !onlyIn[slug].includes(place))) return false;
        // a page about a sea shows sea life, seabirds and shore birds, not the woodland birds of its coasts
        if (sea && !shore && !(place === "baltic-sea" && group === "fish") && ![...native, ...settled].some((zone) => /^s[A-Z]/.test(zone))) return false;
        if (!native.length) return count >= Math.max(5, usual[group] * 0.01);
        if (native.some((zone) => here_.has(zone))) return count >= Math.max(1, usual[group] * 0.0003);
        if (settled.some((zone) => here_.has(zone))) return count >= Math.max(5, usual[group] * 0.001);
        return false;
    }).sort((a, b) => b.count - a.count || (a.slug < b.slug ? -1 : 1)).map((animal) => animal.slug);
    return withAlsoHere(place, recorded);
}

/** The list a place has now, without the animals struck off since and with the ones added since. */
const corrected = (place, list) => withAlsoHere(place, list.filter((slug) =>
    !notHere[place]?.includes(slug) && (!onlyIn[slug] || onlyIn[slug].includes(place))));

const unknown = (only ?? []).filter((slug) => !places[slug]);
if (unknown.length) throw new Error(`Not in scripts/place-animals/places.json: ${unknown.join(", ")}`);
const listsBefore = Object.fromEntries(Object.entries(before.places).map(([place, indexes]) => [place, indexes.map((index) => before.species[index][0])]));
const lists = {...listsBefore};
const todo = only ?? Object.keys(places);
let next = 0;
await Promise.all(Array.from({length: Math.min(3, todo.length)}, async () => {
    while (next < todo.length) {
        const place = todo[next++];
        if (byHand && !lists[place]) continue;
        const list = byHand ? corrected(place, lists[place]) : animalsOf(place, await countsIn(places[place].src));
        if (list.length < FEWEST) {
            console.log(`${place}: fewer than ${FEWEST} animals, left out`);
            delete lists[place];
        } else lists[place] = list;
    }
}));

const depth = (place) => (lists[places[place]?.in] ? 1 + depth(places[place].in) : 0);
for (const place of Object.keys(places).filter((slug) => lists[slug] && depth(slug)).sort((a, b) => depth(b) - depth(a) || (a < b ? -1 : 1))) {
    const around = places[place].in;
    const struck = new Set(notHere[around] ?? []);
    const has = new Set(lists[around]);
    lists[around] = [...lists[around], ...lists[place].filter((slug) => !has.has(slug) && !struck.has(slug) && (!onlyIn[slug] || onlyIn[slug].includes(around)))];
}

// What changed, with the animals of a place's parts already in its list.
for (const [place, list] of Object.entries(lists)) {
    const old = new Set(listsBefore[place] ?? []), fresh = new Set(list);
    const added = list.filter((slug) => !old.has(slug)), gone = [...old].filter((slug) => !fresh.has(slug));
    if (added.length || gone.length) console.log(`${place}: ${list.length} animals${added.length ? `, new: ${added.join(" ")}` : ""}${gone.length ? `, gone: ${gone.join(" ")}` : ""}`);
}

const names = Object.fromEntries(before.species.map(([slug, name]) => [slug, name]));
const nameOf = (slug) => names[slug] ?? slug.replace(/-/g, " ").replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
const used = Array.from(new Set(Object.values(lists).flat())).sort((a, b) =>
    GROUPS.indexOf(species[a][1]) - GROUPS.indexOf(species[b][1]) || (nameOf(a).toLowerCase() < nameOf(b).toLowerCase() ? -1 : 1));
const position = Object.fromEntries(used.map((slug, index) => [slug, index]));
const text = `{\n "generatedAt":"${only || byHand ? before.generatedAt : new Date().toISOString().slice(0, 10)}",\n "source":${JSON.stringify(before.source)},\n "species":[\n` +
    used.map((slug) => `  ${JSON.stringify([slug, nameOf(slug), species[slug][1]])}`).join(",\n") + "\n ],\n \"places\":{\n" +
    Object.keys(lists).sort().map((place) => `  ${JSON.stringify(place)}:[${lists[place].map((slug) => position[slug]).join(",")}]`).join(",\n") + "\n }\n}\n";
JSON.parse(text);
if (!dry) writeFileSync(here(OUT), text);
console.log(`${dry ? "Would write" : "Wrote"} ${Object.keys(lists).length} places and ${used.length} animals (${Math.round(text.length / 1024)} KB).`);
