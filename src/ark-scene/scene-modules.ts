/**
 * A small hook for scenery modules that live outside `index.ts` (the props
 * lane's nests, homes and area details, `src/ark-scene/props`): each is
 * built once with the scene, told when the tier, the snapshot, the hour or
 * its on/off setting changes, and stepped every frame with the camera. The
 * scene knows nothing else about them; a module adds and removes its own
 * objects under `root`.
 *
 * Visual only: a module reads the snapshot and the placements, and never
 * decides anything that happens in the Ark.
 */

import type {Group, PerspectiveCamera, Scene, Vector3, WebGLRenderer} from "three";
import type {Placement} from "@/ark-scene/placement";
import type {QualityTier} from "@/ark-scene/post";
import type {ArkSnapshot} from "@/ark-scene/types";
import {createPropsModule} from "@/ark-scene/props";
import {createFallsModule} from "@/ark-scene/islands/wild/render/falls-module";
import {createJungleModule} from "@/ark-scene/islands/wild/art/jungle-render";
import {createSnowModule} from "@/ark-scene/islands/wild/art/snow-render";
import {createLandformModule} from "@/ark-scene/islands/wild/art/landforms";

export type ArkSceneModuleContext = {
    scene: Scene;
    renderer: WebGLRenderer;
    tier: QualityTier;
    snapshot: ArkSnapshot;
    hours: number;
    /** Where an animal stands (the scene's own placement, the same for every viewer), or null. */
    placeOf: (id: string) => Placement | null;
    /** A species' rig body plan ("bird", "four-legged"…) once its model is in; undefined before. */
    planOf: (slug: string) => string | null | undefined;
    /** Prefers-reduced-motion: nothing drifts or flickers. */
    reducedMotion: boolean;
    /**
     * Where a den, burrow, cave or crevice animal sleeps (its schedule's roost: `behaviour-schedule.ts` roostOf, the
     * attach point it goes into, `point`), and its roost kind; null for any other animal, or before the schedule's
     * world is built. The props lane draws the way in there.
     */
    /** A recording: everything the module works out is worked out at once, never over several frames. */
    atOnce?: boolean;
    roostOf?: (id: string) => {x: number; y: number; z: number; nx: number; ny: number; nz: number; point: string | null; kind: string} | null;
    /**
     * BURROWS: the holes the animals that dig keep by their homes (`layers.ts` speciesLayer: a ground animal that digs
     * has one beside where it stands; one that lives underground, where its tunnel comes up), each with whose it is and
     * its body's length (m). The props lane draws them as it draws a roost's way in (they were the layers scene's flat
     * dark discs).
     */
    homeBurrows?: () => Array<{id: string; slug: string; x: number; z: number; length: number}>;
};

export interface ArkSceneModule {
    readonly name: string;
    readonly root: Group;
    setTier(tier: QualityTier, lite: boolean): void;
    setShadows(on: boolean): void;
    /** A newer snapshot (placements already updated). */
    setSnapshot(snapshot: ArkSnapshot): void;
    setHours(hours: number): void;
    setEnabled(on: boolean): void;
    setReducedMotion(reduced: boolean): void;
    /** Every frame: seconds since the scene started, the camera and what it looks at. */
    step(elapsed: number, camera: PerspectiveCamera, target: Vector3): void;
    /** How near the camera may come when it looks at this point (a nest, a web: less than the usual 4 m), or null. */
    closeUp?(x: number, y: number, z: number): number | null;
    dispose(): void;
}

export type ArkSceneModuleFactory = (context: ArkSceneModuleContext) => ArkSceneModule;

/** The modules the scene builds, in order. */
export const ARK_SCENE_MODULES: ArkSceneModuleFactory[] = [createPropsModule, createFallsModule, createJungleModule, createSnowModule, createLandformModule];
