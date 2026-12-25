/**
 * TOWN-FILM: the scene of a town replay (`replay-order/entry.ts`): the piece of the town round the order's animals
 * (`film-plan.ts`, built by the town's worker), mounted at once, with open sea where the wild island is (`open-sea.ts`).
 * The live page's own mount (`islands/archipelago.ts`) is not touched: only the replay page asks for this one, through
 * the kit (`replay-order/kit.ts`).
 */

import {townWorldOrigin} from "@/ark-scene/islands";
import {carsAndCrowns, plotPlants, plotThings, townHomeAt, type FilmPlant} from "@/ark-scene/islands/town/film-home";
import {openPlotAt, townFilmPlan, type TownFilmRequest} from "@/ark-scene/islands/town/film-plan";
import {primeOpenSea} from "@/ark-scene/islands/town/open-sea";
import {setTownPiece} from "@/ark-scene/islands/town/piece";
import {townColliderList} from "@/ark-scene/islands/town/colliders";
import {startTown, type TownAsked} from "@/ark-scene/islands/town/prebuild";
import {setNoHamlet} from "@/ark-scene/no-hamlet";
import {arkStartTier} from "@/ark-scene/runtime/prebuild";
import {arkNowMs} from "@/ark-scene/shared-clock";
import type {ArkAnimal, ArkSceneHandle, ArkSceneOptions} from "@/ark-scene/types";
import type {Collider} from "@/ark-scene/collide/colliders";

export type TownFilmOptions = ArkSceneOptions & {
    film: TownFilmRequest;
    /** Where each animal is as the film starts, by its id (the town's own frame): the room or the cage it is in is drawn. */
    starts: ReadonlyMap<string, {x: number; y: number; z: number}>;
    /** The town's worker, asked by the page beside the scene's code (null, or no answer: the piece is built here, slower). */
    asked: TownAsked | null;
    workerUrl?: string;
};

/** The scene, and what stands and grows round the way (in the world's frame): what the camera looks past (`replay-order/town-camera.ts`). */
export type TownFilm = {handle: ArkSceneHandle; solids: Collider[]; plants: FilmPlant[]};

export async function mountTownFilm(el: HTMLElement, options: TownFilmOptions): Promise<TownFilm> {
    const {film, starts, asked, workerUrl, ...scene} = options;
    setNoHamlet(true);
    const wildAnimals: ArkAnimal[] = [];
    primeOpenSea(wildAnimals);
    const animals = scene.snapshot.animals.map((animal) => {
        const at = starts.get(animal.id);
        return at ? {...animal, ...townHomeAt(at)} : animal;
    });
    const snapshot = {...scene.snapshot, animals};
    const origin = townWorldOrigin();
    const [{mountArk}, {loadTownScene}, {placeTownAnimals}, prepared] = await Promise.all([
        import("@/ark-scene"),
        import("@/ark-scene/islands/scene"),
        import("@/ark-scene/islands/town/placement"),
        asked ? startTown({animals, origin, open: []}, {asked, ...(workerUrl ? {workerUrl} : {})}).collect() : null
    ]);
    performance.mark("replay:town-prepared", {detail: prepared?.worker ?? null});
    const chosen = prepared?.film ?? townFilmPlan(film);
    setTownPiece(chosen.piece);
    const island = await loadTownScene({tier: arkStartTier(), animals, origin, prepared, zooOpen: chosen.zoo});
    // (The plots stay the film's, whoever of its few animals lives in one: laid out as a part of the whole town's animals. Who of them
    // lives indoors is settled by a whole list alone, `placement.ts`: theirs.)
    placeTownAnimals(animals);
    island.joining(true);
    performance.mark("replay:town-scene");
    const plots = Array.from(starts.values(), (at) => openPlotAt(chosen.zoo, at.x, at.z));
    const solids = [...(prepared?.colliders ?? townColliderList(chosen.zoo, origin)), ...plotThings(plots, origin), ...carsAndCrowns(film.path, chosen.zoo, arkNowMs(), origin)];
    // (The player's own buttons stand where the scene's "Back to the whole Ark" would.)
    return {handle: await mountArk(el, {...scene, snapshot, island, wildAnimals, openIsland: "town", resetButton: false}), solids, plants: plotPlants(plots, origin)};
}
