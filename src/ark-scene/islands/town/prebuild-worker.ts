/**
 * The town's prebuild worker (decision 153; `prebuild.ts`): the plan, the areas, the ground's grid, the scenery and
 * buildings, the zoo, the animals' places, the behaviour world's raster and places and the colliders, off the page's
 * main thread. Built as `public/ark/ark-town-worker.js` (scripts/build-ark-bundle.mjs). Pure: the same answer as the
 * main thread's own build.
 */

import {townPlan} from "@/ark-scene/islands/town/plan";
import {townAreas} from "@/ark-scene/islands/town/areas";
import {townBuildData} from "@/ark-scene/islands/town/render/index";
import {placeTownAnimals} from "@/ark-scene/islands/town/placement";
import {emptyTownSampler, townSamplerData} from "@/ark-scene/islands/town/sampler";
import {townColliderList} from "@/ark-scene/islands/town/colliders";
import {townBuildingCamera} from "@/ark-scene/islands/town/render/building-parts";
import {townControlWalkTris} from "@/ark-scene/islands/town/walk-sources";
import {pavementGraph} from "@/ark-scene/humans/pavements";
import {packTownBuild, type TownFilmBuild, type TownPrebuild, type TownPrebuildRequest, type TownWalkRequest} from "@/ark-scene/islands/town/prebuild";
import {townWorldOrigin} from "@/ark-scene/islands";
import {townFilmPlan} from "@/ark-scene/islands/town/film-plan";
import {setTownPiece} from "@/ark-scene/islands/town/piece";

const scope = self as unknown as {onmessage: ((event: MessageEvent<TownPrebuildRequest | TownFilmBuild | {type: "send"} | TownWalkRequest>) => void) | null; postMessage: (data: unknown, transfer?: Transferable[]) => void};

// (A held answer, `hold`: worked out at once, posted when the page asks for it (`send`), after its first frame.)
let ready: {answer: unknown; transfer: Transferable[]} | null = null;
let asked = false;
const post = () => {
    if (!ready || !asked) return;
    scope.postMessage(ready.answer, ready.transfer);
    ready = null;
};

scope.onmessage = (event) => {
    if ("type" in event.data && event.data.type === "send") {
        asked = true;
        post();
        return;
    }
    if ("type" in event.data && event.data.type === "walk") {
        // (Lane SURFACES: the walkers' triangles for another open set, `prebuild.ts` requestTownControlWalk.)
        const {open} = event.data;
        try {
            const tris = townControlWalkTris(townBuildData(open, {}), open);
            scope.postMessage({type: "walk", open, tris}, [tris.buffer as ArrayBuffer]);
        } catch (error) {
            scope.postMessage({type: "walk", open, error: String(error)});
        }
        return;
    }
    if ("film" in event.data) {
        film(event.data);
        return;
    }
    const request = event.data as TownPrebuildRequest;
    asked = !request.hold;
    try {
        const started = performance.now();
        // Each step's time (ms): the plan, areas, ground grid, scenery, buildings, zoo, places, behaviour raster, colliders, camera parts.
        const steps: Record<string, number> = {};
        let mark = started;
        const took = (name: string) => {
            const now = performance.now();
            steps[name] = Math.round(now - mark);
            mark = now;
        };
        const {animals, origin, open} = request;
        const plan = townPlan();
        took("plan");
        const areas = townAreas();
        took("areas");
        const built = townBuildData(open, steps);
        mark = performance.now();
        const placed = placeTownAnimals(animals);
        took("places");
        const sampler = townSamplerData(placed.open, origin);
        took("raster");
        const colliders = townColliderList(placed.open, origin);
        took("colliders");
        // The parts of the buildings that stick out of their footprints (bays, porches, steps), for the camera.
        const cameraParts = townBuildingCamera();
        took("cameraParts");
        // (The walkers' walk-surface triangles for the open set, from this very build: the page's control takes them,
        // `walk-sources.ts`, instead of building the scenery again on its main thread.)
        const walkTops = {open: [...open], tris: townControlWalkTris(built, open)};
        took("walkTops");
        // (PERF 12-05: the walkers' pavement graph, from this plan: the page's first trip takes it, `primePavementGraph`.)
        const pavements = pavementGraph(plan);
        took("pavements");
        const transfer = packTownBuild(built);
        transfer.push(walkTops.tris.buffer as ArrayBuffer);
        transfer.push(sampler.solid.buffer as ArrayBuffer);
        transfer.push(pavements.dist.buffer as ArrayBuffer, pavements.first.buffer as ArrayBuffer);
        took("pack");
        const answer: TownPrebuild = {
            plan,
            areas,
            built,
            placed: {places: Array.from(placed.places.entries()), town: Array.from(placed.town.entries()), open: placed.open},
            sampler,
            colliders,
            cameraParts,
            walkTops,
            pavements,
            ms: Math.round(performance.now() - started),
            steps
        };
        ready = {answer, transfer};
        // (Held: a word that it is done, so the page may take it while its main thread is free.)
        if (!asked) scope.postMessage({type: "ready", ms: answer.ms});
        post();
    } catch (error) {
        scope.postMessage({error: String(error)});
    }
};

/**
 * TOWN-FILM: an order's replay (`film.ts`): the piece of the town round its animals' way, built by the same steps as the
 * whole town above, each leaving out what the piece does not reach (`piece.ts`); posted as soon as it is done.
 */
function film(request: TownFilmBuild): void {
    try {
        const started = performance.now();
        const steps: Record<string, number> = {};
        let mark = started;
        const took = (name: string) => {
            const now = performance.now();
            steps[name] = Math.round(now - mark);
            mark = now;
        };
        const origin = townWorldOrigin();
        const plan = townPlan();
        took("plan");
        const chosen = townFilmPlan(request.film, plan);
        setTownPiece(chosen.piece);
        took("film");
        const areas = townAreas();
        took("areas");
        const built = townBuildData(chosen.zoo, steps);
        mark = performance.now();
        const colliders = townColliderList(chosen.zoo, origin);
        took("colliders");
        const cameraParts = townBuildingCamera();
        took("cameraParts");
        const sampler = emptyTownSampler();
        const transfer = packTownBuild(built);
        transfer.push(sampler.solid.buffer as ArrayBuffer);
        took("pack");
        const answer: TownPrebuild = {
            plan,
            areas,
            built,
            placed: {places: [], town: [], open: chosen.zoo},
            sampler,
            colliders,
            cameraParts,
            film: chosen,
            ms: Math.round(performance.now() - started),
            steps
        };
        scope.postMessage(answer, transfer);
    } catch (error) {
        scope.postMessage({error: String(error)});
    }
}
