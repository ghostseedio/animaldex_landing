/**
 * Lane ARBOREAL, the measure: on the real Ark's wild island (the snapshot file read in place, never committed), for
 * each tree-living animal, how often a viewer would see it travel through the crowns in an Ark hour: the shared
 * schedule's trips (tripAt, the scene's wiring as src/lib/ark-behaviour-schedule.test.ts does it) and, at each second
 * it stays on a hold awake, the scene's own canopy frame (canopy-scene.ts canopyFrame). Counts excursions started,
 * seconds out on a route, seconds in the air, and the trees it reaches; and, with `--range`, the same for the range
 * trip (positions/canopy-range.ts) when its switch is on.
 *
 *   npx tsx scripts/ark-arboreal-probe.mts --snapshot <voyage.json> [--hours 24] [--from <epoch>] [--out <file.json>]
 */
import {readFileSync, writeFileSync} from "node:fs";

const arg = (name: string, fallback?: string) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const snapshotFile = arg("snapshot");
if (!snapshotFile) throw new Error("usage: --snapshot <voyage.json>");
const hours = Number(arg("hours", "24"));
const from = Number(arg("from", String(Math.floor(Date.UTC(2026, 11, 1) / 1000))));
const out = arg("out");
const pattern = new RegExp(arg("only", ".") ?? ".");

const {setArkWorld} = await import("@/ark-scene/world");
setArkWorld("v2");
const {decodeArkSnapshot} = await import("@/ark-scene/snapshot");
const {arkIslandSnapshot} = await import("@/lib/ark-islands");
const {placeAnimals} = await import("@/ark-scene/placement");
const {behaviourProfile} = await import("@/ark-scene/behaviour-profile");
const S = await import("@/ark-scene/behaviour-schedule");
const {sceneSampler} = await import("@/ark-scene/world-sampler");
const {displayLength} = await import("@/ark-scene/sizes");
const {eats} = await import("@/ark-scene/food-links");
const {canopyFrame, travelsCanopy} = await import("@/ark-scene/canopy-scene");
const {canopyKindOf} = await import("@/ark-scene/canopy-travel");
const {heightAt} = await import("@/ark-scene/world");
const {allAttachPoints} = await import("@/ark-scene/sampler");
const {treeHostOf} = await import("@/ark-scene/tree-climb");
// (A brachiator's arms are posed once its rig is in, in the page; here as if every rig were in.)
const {handsReady} = await import("@/ark-scene/locomotion/brachiate");
type ArkAnimal = import("@/ark-scene/types").ArkAnimal;

const raw = JSON.parse(readFileSync(snapshotFile, "utf8"));
const decoded = decodeArkSnapshot(raw.snapshot ?? raw)!;
const kept = new Set(["house", "farm", "zoo"]);
const snapshot = {...decoded, animals: decoded.animals.map((animal) => {
    const own = animal as typeof animal & {island?: string | null; area?: string | null};
    return {...animal, island: own.island ?? (own.area && kept.has(own.area) ? "town" : "wild")} as typeof animal;
})};
const wild = (arkIslandSnapshot as unknown as (s: typeof snapshot, i: "wild" | "town") => typeof snapshot)(snapshot, "wild");
const world = S.scheduleWorld(sceneSampler());
const places = placeAnimals(wild.animals);
const SEA = new Set(["coral_reef", "open_ocean"]);
const GROUPED = new Set(["herd", "flock", "school", "troop", "pack", "group", "colony", "swarm"]);
type Item = {a: ArkAnimal; animal: import("@/ark-scene/behaviour-schedule").ScheduleAnimal; profile: import("@/ark-scene/behaviour-profile").ArkBehaviourProfile};
const items: Item[] = wild.animals.filter((a) => places.has(a.id)).map((a) => {
    const p = places.get(a.id)!;
    return {a, profile: behaviourProfile(a.model_slug), animal: {id: a.id, zone: a.zone, home: {x: p.x, y: p.ground, z: p.z}, length: displayLength(a), sea: SEA.has(a.zone)}};
});
const byId = new Map(items.map((i) => [i.a.id, i]));
const sizes = new Map<string, number>();
for (const i of items) {
    const lead = places.get(i.a.id)!.leader;
    if (lead && lead !== i.a.id) sizes.set(lead, (sizes.get(lead) ?? 1) + 1);
}
for (const i of items) {
    const place = places.get(i.a.id)!;
    const leader = place.leader && place.leader !== i.a.id ? byId.get(place.leader) : null;
    if (leader && leader.a.model_slug === i.a.model_slug && GROUPED.has(i.profile.social)) i.animal.group = {leader: leader.animal, profile: leader.profile, activity: leader.a.activity, rank: Math.max(place.rank ?? 1, 1), size: sizes.get(leader.a.id) ?? 2};
}
const radius = new Map(items.map((i) => [i.a.id, S.rangeReach(i.profile, i.animal) + (sizes.has(i.a.id) ? S.groupSpread(i.animal.length, sizes.get(i.a.id)!) : 0)]));
const spaced = S.spaceHomes(
    items.filter((i) => !i.animal.group).map((i) => ({id: i.a.id, slug: i.a.model_slug, home: i.animal.home, length: i.animal.length, walkable: (x: number, z: number) => (i.profile.move === "swim" || i.profile.seabed ? world.nav.swimmable(x, z, 0.5) : world.nav.walkable(x, z))})),
    eats,
    (id) => radius.get(id) ?? 3
);
for (const i of items) {
    const moved = spaced.get(i.a.id);
    if (moved) {
        i.animal.home = {x: moved.home.x, y: Math.max(world.sampler.heightAt(moved.home.x, moved.home.z), 0), z: moved.home.z};
        i.animal.range = moved.range === null ? null : sizes.has(i.a.id) ? moved.range / 2 : moved.range;
        i.animal.prey = moved.prey;
    }
}
for (const i of items) {
    const lead = i.animal.group?.leader;
    if (!lead || !spaced.has(lead.id)) continue;
    i.animal.home = {...lead.home};
    i.animal.range = lead.range;
}
S.wireThreats(items.map((i) => ({slug: i.a.model_slug, animal: i.animal, profile: i.profile, activity: i.a.activity})), eats);

const hoursAt = (epoch: number) => (((epoch / 3600) % 24) + 24) % 24;
const climbs = (p: Item["profile"]) => p.move === "climb" || p.moves.includes("climb");
const pointTag = new Map(allAttachPoints().map((p) => [p.id, p.tag]));
const tagOf = (id: string | null) => (id ? pointTag.get(id.startsWith("map:") ? id.slice(4) : id) ?? (id.includes(":") ? id.split(":")[0] : null) : null);

type Row = {slug: string; id: string; scientific: string | null; mode: string | null; climbs: boolean; awakeHoldS: number; outS: number; airS: number; excursions: number; trees: number; holdTags: Record<string, number>; perHour: number};
const rows: Row[] = [];
const subjects = process.argv.includes("--range-only") ? [] : items.filter((i) => pattern.test(i.a.model_slug) && (climbs(i.profile) || travelsCanopy(i.a.model_slug, i.a.scientific_name)));
for (const i of subjects) handsReady.add(i.a.model_slug);
const t0 = Date.now();
for (const i of subjects) {
    const kind = canopyKindOf(i.a.model_slug, i.a.scientific_name);
    const row: Row = {slug: i.a.model_slug, id: i.a.id, scientific: i.a.scientific_name ?? null, mode: kind?.mode ?? null, climbs: climbs(i.profile), awakeHoldS: 0, outS: 0, airS: 0, excursions: 0, trees: 0, holdTags: {}, perHour: 0};
    const trees = new Set<string>();
    const excursions = new Set<number>();
    let trip: import("@/ark-scene/behaviour-schedule").Trip | null = null;
    for (let t = from; t < from + hours * 3600; t += 1) {
        if (!trip || t >= trip.end) trip = S.tripAt(world, i.profile, i.animal, t, hoursAt, i.a.activity, trip);
        if (!trip.to.point || t < trip.arrive) continue;
        const pose = S.poseOnTrip(world, trip, t);
        if (pose.moving) continue;
        const awake = pose.doing !== "sleep" && S.awakeAt(i.profile, i.a.activity, hoursAt(t));
        if (!awake) continue;
        const tag = tagOf(trip.to.point) ?? "?";
        row.holdTags[tag] = (row.holdTags[tag] ?? 0) + 1;
        row.awakeHoldS++;
        const held = {x: pose.x, y: pose.y, z: pose.z, nx: pose.nx ?? 0, ny: pose.ny ?? 1, nz: pose.nz ?? 0, tx: Math.sin(pose.yaw ?? 0), ty: 0, tz: Math.cos(pose.yaw ?? 0)};
        const f = canopyFrame({id: i.a.id, model_slug: i.a.model_slug, scientific_name: i.a.scientific_name}, trip, t, i.animal.length, true, held as never, heightAt);
        if (!f) continue;
        row.outS++;
        if (f.air) row.airS++;
        excursions.add(trip.slot);
        const host = treeHostOf(trip.to.point);
        if (host) trees.add(host);
    }
    row.excursions = excursions.size;
    row.trees = trees.size;
    row.perHour = Math.round((row.excursions / hours) * 100) / 100;
    rows.push(row);
    process.stderr.write(`${row.slug.padEnd(32)} mode ${String(row.mode).padEnd(9)} awake-on-hold ${String(row.awakeHoldS).padStart(6)} s  out ${String(row.outS).padStart(5)} s  air ${String(row.airS).padStart(4)} s  excursions ${row.excursions} (${row.perHour}/h)\n`);
}
if (process.argv.includes("--range")) {
    // The range trip (positions/canopy-range.ts) as if voyage_config.canopy_range were on: crossings between trees.
    const {canopyRangeData, canopyWayOf} = await import("@/ark-scene/canopy-range-scene");
    const {canopyRange, canopyRangeAt, rangeSeed} = await import("@/ark-scene/positions/canopy-range");
    const {arkSleepOf} = await import("@/ark-scene/sleep-hours");
    const graph = JSON.parse(readFileSync(new URL("../src/ark-scene/positions/canopy-graph.json", import.meta.url), "utf8"));
    const ways = JSON.parse(readFileSync(new URL("../src/ark-scene/positions/canopy-ways.json", import.meta.url), "utf8"));
    canopyRangeData(graph, ways);
    const ranged: Array<Record<string, unknown>> = [];
    for (const i of items.filter((i) => pattern.test(i.a.model_slug))) {
        const way = canopyWayOf(i.a.model_slug, i.a.scientific_name);
        if (!way) continue;
        const leader = i.animal.group?.leader ?? null;
        const home = leader ? leader.home : i.animal.home;
        const range = canopyRange(graph.worlds.v2, way.mode, way.name, way.share, i.animal.length, home, way.mode.radius);
        const row: Record<string, unknown> = {slug: i.a.model_slug, id: i.a.id, x: home.x, z: home.z, mode: way.name, share: way.share, range: range ? {nodes: range.hold.length, trees: new Set(range.tree).size, block: Math.round(range.block)} : null};
        if (range) {
            const seed = rangeSeed(leader ? leader.id : i.a.id);
            const rank = leader ? Math.max(i.animal.group!.rank, 1) : 0;
            const sleep = arkSleepOf(i.a);
            const awake = (t: number) => S.awakeAt(i.profile, i.a.activity, hoursAt(t), sleep);
            let awakeS = 0, treeS = 0, groundS = 0, airS = 0;
            const crossings = new Set<string>();
            const styles: Record<string, number> = {};
            const trees = new Set<number>();
            for (let t = from; t < from + hours * 3600; t += 1) {
                if (!awake(t)) continue;
                awakeS++;
                const at = canopyRangeAt(range, seed, t, awake, rank);
                if (at.phase === "walk" || at.phase === "forage") groundS++;
                else treeS++;
                trees.add(range.tree[at.at]);
                if (at.phase === "hop" || at.phase === "down") {
                    const h = at.block.hops[at.hop];
                    if (h.style !== "climb" && range.tree[h.a] !== range.tree[h.b]) {
                        airS++;
                        const key = `${at.block.k}#${at.hop}`;
                        if (!crossings.has(key)) {
                            crossings.add(key);
                            styles[h.style] = (styles[h.style] ?? 0) + 1;
                        }
                    }
                }
            }
            Object.assign(row, {awakeH: Math.round((awakeS / 3600) * 10) / 10, treeShare: Math.round((treeS / Math.max(awakeS, 1)) * 100) / 100, crossings: crossings.size, perAwakeHour: Math.round((crossings.size / Math.max(awakeS / 3600, 1e-9)) * 10) / 10, crossingS: airS, styles, treesVisited: trees.size});
        }
        ranged.push(row);
        process.stderr.write(`RANGE ${String(row.slug).padEnd(30)} ${String(row.mode).padEnd(9)} share ${row.share} ${JSON.stringify(row.range)} awake ${row.awakeH}h trees ${row.treeShare} crossings ${row.crossings} (${row.perAwakeHour}/awake h) ${JSON.stringify(row.styles)}\n`);
    }
    (globalThis as {__ranged?: unknown}).__ranged = ranged;
}
const summary = {snapshot: "real voyage (local)", world: "v2 wild island", from, hours, ms: Date.now() - t0, rows, ranged: (globalThis as {__ranged?: unknown}).__ranged ?? null};
if (out) writeFileSync(out, JSON.stringify(summary, null, 1) + "\n");
console.log(JSON.stringify({animals: rows.length, travellers: rows.filter((r) => r.excursions).length, excursionsPerHour: Math.round((rows.reduce((s, r) => s + r.excursions, 0) / hours) * 100) / 100}));
