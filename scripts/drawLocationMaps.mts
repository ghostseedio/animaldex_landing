/**
 * Draws the habitat maps of the location guides: finds every zone, name, number and animal its place in the picture.
 *
 *   npm run maps:locations                   each map whose zones, names or animals have changed since it was drawn
 *   npm run maps:locations -- japan kenya    these maps, for example after a zone or a coastline has moved
 *   npm run maps:locations -- --all          all of them (about a minute)
 *
 * In: src/data/location-map-zones.ts (zones and animals, by hand) and scripts/data/location-map-shapes.json (where the
 * zones lie, and simplified coastlines from Natural Earth). Out: src/data/location-map-drawings.json.
 */
import {fork} from "node:child_process";
import {writeFileSync} from "node:fs";
import {cpus} from "node:os";
import {fileURLToPath} from "node:url";
import shapes from "./data/location-map-shapes.json";
import {layOutLocationMap, type LatLng, type MapLand, type MapZone} from "./lib/location-map-layout";
import {isLocationMapDrawn, locationMapDrawings, type LocationMapDrawing} from "@/data/location-maps";
import {locationMapZones} from "@/data/location-map-zones";
import type {HabitatPoint} from "@/lib/habitat-map-geometry";

const OUTPUT = fileURLToPath(new URL("../src/data/location-map-drawings.json", import.meta.url));
const HELPER = "--helper";

type Shape = MapLand & {zones: Record<string, Pick<MapZone, "area" | "ground" | "inset">>};
const mapShapes = shapes as unknown as Record<string, Shape | undefined>;

/** Who stands on the seaward side of a zone that has both land and water. */
const AT_SEA = new Set([
    "beluga-whale", "chocolate-chip-sea-star", "common-bottlenose-dolphin", "gray-whale", "green-sea-turtle", "hawksbill-sea-turtle",
    "humpback-whale", "jellyfish", "loggerhead-sea-turtle", "manatee", "mimic-octopus", "ocean-sunfish", "olive-ridley-sea-turtle",
    "orca", "reef-manta-ray", "sea-cucumber", "sockeye-salmon", "southern-right-whale", "sperm-whale", "spinner-dolphin", "whale-shark"
]);
const ON_THE_SHORE = new Set([
    "african-penguin", "archerfish", "arctic-tern", "atlantic-puffin", "brown-pelican", "coconut-crab", "common-murre", "galapagos-penguin",
    "galapagos-sea-lion", "harbor-seal", "hermit-crab", "magnificent-frigatebird", "mangrove-horseshoe-crab", "marine-iguana",
    "northern-gannet", "polar-bear", "saltwater-crocodile", "sea-otter", "walrus", "white-tailed-tropicbird"
]);

function rounded<T extends number[]>(values: T) {
    return values.map(Math.round) as T;
}

const coastPath = (coast: HabitatPoint[]) => `M${coast.map((point) => rounded(point)).filter((point, index, all) => String(point) !== String(all[index - 1])).flat().join(" ")}Z`;

function draw(slug: string): LocationMapDrawing {
    const shape = mapShapes[slug];
    const zones = locationMapZones[slug].zones.map(({id, name, animals}): MapZone => {
        const zone = shape?.zones[id];
        if (!zone) throw new Error(`${slug}: say in scripts/data/location-map-shapes.json where the zone "${id}" lies`);
        return {id, name, ...zone, seaward: animals.map((animal) => AT_SEA.has(animal) ? 2 : ON_THE_SHORE.has(animal) ? 1 : 0)};
    });
    const {width, pin, phonePin, land, inset, zones: drawn, faults} = layOutLocationMap(shape!, zones);
    if (faults.length) throw new Error(`${slug}: ${faults.join(", ")}. Shorten a name, or give a zone another place`);

    return {
        width,
        // Rounded down, so that they still stand clear of each other.
        pins: [Math.floor(pin), Math.floor(phonePin)],
        land: land.map(coastPath),
        ...(inset ? {inset: {frame: rounded([inset.x, inset.y, inset.width, inset.height]), land: inset.land.map(coastPath)}} : {}),
        zones: drawn.map(({id, area, name, number, line, animals}, index) => ({
            id,
            area: area.map((corner) => rounded(corner)),
            name: rounded(name),
            number: rounded(number),
            ...(line ? {line: [rounded(line[0]), rounded(line[1])]} : {}),
            animals: Object.fromEntries(locationMapZones[slug].zones[index].animals.map((animal, place) => [animal, rounded(animals[place])]))
        }))
    };
}

/** One line for each coastline and each zone, so that a change shows where it is. */
function format(all: Record<string, LocationMapDrawing>) {
    const list = (rows: unknown[], indent: string) => `[\n${rows.map((row) => `${indent}    ${JSON.stringify(row)}`).join(",\n")}\n${indent}]`;
    const maps = Object.entries(all).map(([slug, {width, pins, land, inset, zones}]) => `    ${JSON.stringify(slug)}: {
        "width": ${width},
        "pins": ${JSON.stringify(pins)},
        "land": ${list(land, "        ")},${inset ? `
        "inset": ${JSON.stringify(inset)},` : ""}
        "zones": ${list(zones, "        ")}
    }`);
    return `{\n${maps.join(",\n")}\n}\n`;
}

/** Lays the maps out side by side: one takes up to half a minute. */
async function drawAll(slugs: string[]) {
    const waiting = [...slugs];
    const done: Record<string, LocationMapDrawing> = {};
    const work = () => new Promise<void>((resolve, reject) => {
        const helper = fork(fileURLToPath(import.meta.url), [HELPER]);
        const next = () => {
            const slug = waiting.shift();
            if (slug) helper.send(slug);
            else helper.disconnect();
        };
        helper.on("message", ([slug, drawing]: [string, LocationMapDrawing]) => {
            done[slug] = drawing;
            console.log(`${slug}: ${drawing.zones.length} zones, ${drawing.zones.reduce((sum, zone) => sum + Object.keys(zone.animals).length, 0)} animals`);
            next();
        });
        helper.on("exit", (code) => code ? reject(new Error("a map could not be drawn, nothing was written")) : resolve());
        next();
    });

    await Promise.all(Array.from({length: Math.min(slugs.length, Math.ceil(cpus().length / 2))}, work));
    return done;
}

const asked = process.argv.slice(2);

if (asked[0] === HELPER) {
    process.on("message", (slug: string) => process.send!([slug, draw(slug)]));
} else {
    const slugs = Object.keys(locationMapZones);
    const unknown = asked.filter((slug) => slug !== "--all" && !slugs.includes(slug));
    if (unknown.length) throw new Error(`no such map: ${unknown.join(", ")}`);
    const due = asked.includes("--all") ? slugs : asked.length ? asked : slugs.filter((slug) => !isLocationMapDrawn(slug));
    const drawn = await drawAll(due);
    writeFileSync(OUTPUT, format(Object.fromEntries(slugs.map((slug) => [slug, drawn[slug] ?? locationMapDrawings[slug]]))));
    console.log(due.length ? `${due.length} drawn` : "Every map is up to date");
}
