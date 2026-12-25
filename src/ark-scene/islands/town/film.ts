/**
 * TOWN-FILM: the scene of a town replay (`replay-order/entry.ts`): the piece of the town round the order's animals
 * (`film-plan.ts`, built by the town's worker), mounted at once, with open sea where the wild island is (`open-sea.ts`).
 * The live page's own mount (`islands/archipelago.ts`) is not touched: only the replay page asks for this one, through
 * the kit (`replay-order/kit.ts`).
 */

import {townWorldOrigin} from "@/ark-scene/islands";
import {townFilmPlan, type TownFilmRequest} from "@/ark-scene/islands/town/film-plan";
import {primeOpenSea} from "@/ark-scene/islands/town/open-sea";
import {setTownPiece} from "@/ark-scene/islands/town/piece";
import {startTown, type TownAsked} from "@/ark-scene/islands/town/prebuild";
import {setNoHamlet} from "@/ark-scene/no-hamlet";
import {arkStartTier} from "@/ark-scene/runtime/prebuild";
import type {ArkAnimal, ArkSceneHandle, ArkSceneOptions} from "@/ark-scene/types";

export type TownFilmOptions = ArkSceneOptions & {
    film: TownFilmRequest;
    /** The town's worker, asked by the page beside the scene's code (null, or no answer: the piece is built here, slower). */
    asked: TownAsked | null;
    workerUrl?: string;
};

export async function mountTownFilm(el: HTMLElement, options: TownFilmOptions): Promise<ArkSceneHandle> {
    const {film, asked, workerUrl, ...scene} = options;
    setNoHamlet(true);
    const wildAnimals: ArkAnimal[] = [];
    primeOpenSea(wildAnimals);
    const animals = scene.snapshot.animals;
    const origin = townWorldOrigin();
    const [{mountArk}, {loadTownScene}, prepared] = await Promise.all([
        import("@/ark-scene"),
        import("@/ark-scene/islands/scene"),
        asked ? startTown({animals, origin, open: []}, {asked, ...(workerUrl ? {workerUrl} : {})}).collect() : null
    ]);
    performance.mark("replay:town-prepared", {detail: prepared?.worker ?? null});
    const chosen = prepared?.film ?? townFilmPlan(film);
    setTownPiece(chosen.piece);
    const island = await loadTownScene({tier: arkStartTier(), animals, origin, prepared, zooOpen: chosen.zoo});
    // (The plots stay the film's, whoever of its few animals lives in one.)
    island.joining(true);
    performance.mark("replay:town-scene");
    return mountArk(el, {...scene, island, wildAnimals, openIsland: "town"});
}
