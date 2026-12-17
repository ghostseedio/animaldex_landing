// The biggest freeze after the first 3D frame (perf audit 12-17, B1: the broods' nests placed on the main thread), timed in Node.
// Development only: ARK_BROODS (a `/api/ark/broods` read) is read in place, never copied. Run with ARK_WORLD=v3 (the
// live wild island), one fresh process per run (every module memo starts empty, as the page's map points do).
//
//   ARK_WORLD=v3 ARK_BROODS=/path/broods.json npx tsx scripts/ark-freezes-bench.ts b1
//   ARK_WORLD=v3 ARK_BROODS=/path/broods.json ARK_VOYAGE=/path/voyage.json npx tsx scripts/ark-freezes-bench.ts b1-worker
//
// b1: the brood nests' places (`LiveBroods.set` → the host's `place` → `placeAnimals`), as the page asks them: the wild
// island's nests, on a map nothing has placed on yet (the mount's places came from the worker). Prints the time and a
// hash of the places (equal before and after a change: the same places).
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {performance} from "node:perf_hooks";
import {decodeArkBroods, type ArkBrood} from "@/lib/ark-broods";
import {placeAnimals} from "@/ark-scene/placement";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {worldDecor} from "@/ark-scene/decor";
import {allAttachPoints} from "@/ark-scene/sampler";
import {navGrid} from "@/ark-scene/behaviour-nav";
import {worldSampler as behaviourSampler} from "@/ark-scene/world-sampler";
import type {ArkAnimal, ArkZone} from "@/ark-scene/types";

const which = process.argv[2] ?? "b1";

/** A nest's stand-in as `LiveBroods.memberAnimal` makes it (rank 0). */
function nestAnimal(brood: ArkBrood, asOf: string): ArkAnimal {
    return {
        id: `nest:${brood.id}`,
        species_profile_id: brood.species_profile_id,
        kind_species_profile_id: brood.kind,
        name: brood.name,
        scientific_name: null,
        model_slug: brood.model_slug,
        zone: brood.zone as ArkZone,
        arrived_at: asOf,
        brought_by: {label: "", named: false},
        mine: false,
        origin: "born",
        generation: 1,
        slot: brood.nest?.slot ?? null,
        slot_rank: brood.nest?.slot_rank ?? 0,
        sociality: null,
        activity: null,
        island: brood.island,
        born_ark_day: brood.stage_ark_day
    } as ArkAnimal;
}

const hash = (value: unknown) => createHash("sha1").update(JSON.stringify(value)).digest("hex").slice(0, 16);

if (which === "b1") {
    const read = decodeArkBroods(JSON.parse(readFileSync(process.env.ARK_BROODS!, "utf8")));
    const nests = [...read.broods, ...read.ended].filter((brood) => brood.nest && brood.island !== "town").map((brood) => nestAnimal(brood, read.as_of ?? ""));
    // What the page has built by then (its prewarm, the scenery's mount, the walk grid worker B sent): not B1's cost.
    const w = performance.now();
    worldDecor();
    allAttachPoints();
    navGrid(behaviourSampler());
    const warmup = performance.now() - w;
    const t = performance.now();
    const places = placeAnimals(nests);
    const ms = performance.now() - t;
    // A second, warm ask (a later read's new nests find the map built).
    const t2 = performance.now();
    placeAnimals(nests.slice(0, 50).map((a) => ({...a, id: `${a.id}#2`})));
    const warm = performance.now() - t2;
    console.log(JSON.stringify({bench: "b1", nests: nests.length, placed: places.size, pageWarmupMs: Math.round(warmup), coldMs: Math.round(ms), warm50Ms: Math.round(warm), hash: hash(Array.from(places.entries()))}));
}

// b1-worker: the same nests asked of the places worker the mount kept (PERF 12-18): its map built by the mount's own
// job, the whole wild island's animals (ARK_VOYAGE, a `/api/ark/voyage` read). How long the nests wait for their places
// (off the main thread), and the same hash as b1's.
if (which === "b1-worker") {
    const read = decodeArkBroods(JSON.parse(readFileSync(process.env.ARK_BROODS!, "utf8")));
    const nests = [...read.broods, ...read.ended].filter((brood) => brood.nest && brood.island !== "town").map((brood) => nestAnimal(brood, read.as_of ?? ""));
    const body = JSON.parse(readFileSync(process.env.ARK_VOYAGE!, "utf8")) as {snapshot?: unknown};
    const snapshot = decodeArkSnapshot(body.snapshot ?? body)!;
    const wild = snapshot.animals.filter((animal) => (animal as {island?: string}).island !== "town");
    const m = performance.now();
    placeAnimals(wild);
    const mountMs = performance.now() - m;
    const t = performance.now();
    const places = placeAnimals(nests);
    const ms = performance.now() - t;
    console.log(JSON.stringify({bench: "b1-worker", wild: wild.length, mountJobMs: Math.round(mountMs), nests: nests.length, nestsMs: Math.round(ms), hash: hash(Array.from(places.entries()))}));
}
