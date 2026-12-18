/**
 * REPLAY-FAST (the order replay page's patch, `src/ark-scene/world-patch.ts`): the scenery worker's answer inside each
 * zone's patch, less a border, for the whole island (no patch, the /ark page's) or built in that one patch. Run each in
 * its own process (the modules keep what they built): src/lib/ark-world-patch.test.ts compares the two.
 *
 *   npx tsx scripts/ark-world-patch-dump.mts whole grassland,rainforest      # one whole build, every zone's interior
 *   npx tsx scripts/ark-world-patch-dump.mts patch grassland                 # that zone's patch alone
 *
 * Prints JSON: {zone: {square, lists: {decor: [...], ...}}}, each list's items as sorted JSON strings.
 */

(globalThis as {__ARK_WORLD__?: string}).__ARK_WORLD__ = "v3";
const [mode, zonesArg] = process.argv.slice(2);
const zones = (zonesArg ?? "grassland").split(",");
/** The patch's half-width round the zone's site (m), and the border left out of the comparison (m). */
const REACH = 90;
const BORDER = 20;
/** The tier's grass build (medium's: a tier draws that many from the list's start). */
const GRASS = 22000;

const {setNoHamlet} = await import("@/ark-scene/no-hamlet");
setNoHamlet(true);
const {ZONE_SITES} = await import("@/ark-scene/world");
const {alignArkPatch, setArkPatch} = await import("@/ark-scene/world-patch");
const {WILD_GRID} = await import("@/ark-scene/islands/wild/frame");
const {computeScenery, unpackGrass} = await import("@/ark-scene/runtime/prebuild-scenery");

const squareOf = (zone: string) => {
    const site = (ZONE_SITES as Record<string, {x: number; z: number}>)[zone];
    return alignArkPatch({x0: site.x - REACH, z0: site.z - REACH, x1: site.x + REACH, z1: site.z + REACH}, WILD_GRID.size);
};
if (mode === "patch") setArkPatch(squareOf(zones[0]));
const r = computeScenery(GRASS, "low");
const mountain = r.mountain ?? {crags: [], boulders: [], scree: []};
const all: Record<string, unknown[]> = {
    decor: r.decor,
    fill: r.fill,
    grass: unpackGrass(r.grass).slice(0, GRASS),
    floor: r.floor ?? [],
    wheat: (r.wheat as unknown[] | undefined) ?? [],
    reef: r.reef ?? [],
    mounds: r.mounds ?? [],
    crags: mountain.crags,
    boulders: mountain.boulders,
    scree: mountain.scree,
    wild: r.wild ?? []
};
const out: Record<string, {square: ReturnType<typeof squareOf>; lists: Record<string, string[]>}> = {};
for (const zone of zones) {
    const square = squareOf(zone);
    const inside = (p: unknown) => {
        const {x, z} = p as {x: number; z: number};
        return x > square.x0 + BORDER && x < square.x1 - BORDER && z > square.z0 + BORDER && z < square.z1 - BORDER;
    };
    out[zone] = {square, lists: Object.fromEntries(Object.entries(all).map(([name, list]) => [name, list.filter(inside).map((item) => JSON.stringify(item)).sort()]))};
}
process.stdout.write(JSON.stringify(out));
