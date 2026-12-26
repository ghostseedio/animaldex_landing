import type {AutopilotIntent} from "@/ark-control/autopilot-intents";
import type {ArkHunting} from "@/lib/ark-hunting";
import type {ArkWorldLayout} from "@/ark-scene/islands/wild-default";
import type {RideHost, RideSpot} from "@/ark-practice/ride";
import type {CanopyRange} from "@/ark-scene/positions/canopy-range";
import type {ArkActivity} from "@/lib/ark-daylight";
import type {ArkAct, ArkEventAnimal} from "@/lib/ark-life";
import type {ArkSeenNow} from "@/lib/ark-live-log";
import type {ArkActivityKey, ArkAnimalDay, ArkAnimalStatus, ArkRecordNote} from "@/lib/ark-animal-status";
import type {ScheduleMomentKind} from "@/ark-scene/animal-status";
import type {ArkRhythmStatus} from "@/ark-scene/rhythm-status";
import type {ArkStats} from "@/ark-scene/stats";
import type {ArkMomentKind} from "@/ark-scene/moments";
import type {ArkBehaviourState} from "@/ark-scene/behaviour-state";
import type {ArkRestStatus} from "@/ark-scene/sleep";
import type {ArkSelectionExtras, ArkSelectionLink} from "@/ark-scene/selection-bars";
export type {ArkSelectionByline, ArkSelectionExtras, ArkSelectionLink} from "@/ark-scene/selection-bars";

export type {ArkRestStatus} from "@/ark-scene/sleep";
import type {ArkRuntimeHandle, ArkRuntimeOptions} from "@/ark-scene/runtime";
import type {ArkIslandScene} from "@/ark-scene/islands/scene";

/**
 * The shared Ark's data, as `voyage_public_v2` returns it (life v2 contract,
 * section 4.1; `voyage_public_v1`'s answer is the same without the life
 * fields), and the scene's interface (Ark v1 contract, section 5).
 */

export const ARK_ZONES = [
    "coral_reef",
    "open_ocean",
    "seashore",
    "river_lake",
    "wetland",
    "rainforest",
    "woodland",
    "grassland",
    "desert",
    "mountains",
    "polar",
    "farm_garden"
] as const;
/** Vegetation's words (the page's `ArkLifeWords` keys): plenty, thinning, grazed bare. */
export type GrassKey = "grassPlenty" | "grassThinning" | "grassBare";

export type ArkZone = typeof ARK_ZONES[number];

/** The scene's world map: seven regions, each one or two zones (contract section 4). */
export const ARK_REGIONS = ["ocean", "coast", "fresh_water", "forest", "open_land", "high_cold", "home"] as const;
export type ArkRegion = typeof ARK_REGIONS[number];

export const REGION_ZONES: Record<ArkRegion, readonly ArkZone[]> = {
    ocean: ["open_ocean", "coral_reef"],
    coast: ["seashore"],
    fresh_water: ["river_lake", "wetland"],
    forest: ["rainforest", "woodland"],
    open_land: ["grassland", "desert"],
    high_cold: ["mountains", "polar"],
    home: ["farm_garden"]
};

export const ZONE_REGION: Record<ArkZone, ArkRegion> = Object.fromEntries(
    ARK_REGIONS.flatMap((region) => REGION_ZONES[region].map((zone) => [zone, region]))
) as Record<ArkZone, ArkRegion>;

/** How an animal is doing, as the server says (`voyage_public_v2`). */
export type ArkCondition = "well_fed" | "hungry" | "old";
/**
 * How well kept it is (captures + thrive, 2026-11-11; the frozen read
 * contract, `docs/ark/captures-thrive-design.md` section 0): its bringer's
 * condition for its kind, raised by their steps that worked, drifting back
 * to ordinary without them. The band only, never the 0–100 value. Separate
 * from `condition` (hunger and age). For looks and behaviour, realistic
 * only: never a glow, a badge, an aura or a turn to the camera.
 */
export type ArkThrive = "ordinary" | "good" | "prime";
export const ARK_THRIVE_BANDS: readonly ArkThrive[] = ["ordinary", "good", "prime"];
/**
 * Where a kept animal lives (placement only; its zone is unchanged): a pet's house, a farm animal's farm, and (Part C,
 * with `voyage_config.islands` on) a zoo animal's enclosure. Null: its own zone.
 */
export type ArkArea = "house" | "farm" | "zoo";
/**
 * Part C (islands plan §6, decisions 22, 26, 28): the island an animal lives on, the server's `voyage_animals.island`,
 * sent only while `voyage_config.islands` is on. Absent (islands off): the one island, today's Ark.
 */
export type ArkIsland = "wild" | "town";
/** Part C: each island's living animals (`voyage_public_v3`'s `islands`; the zoo's are inside the town's). */
export type ArkIslandCounts = {wild: number; town: number; zoo: number};
/** How an arrived animal came aboard: a capture (since 2026-11-11) or, before that, a step that worked. */
export type ArkArrivalSource = "capture" | "step";
/** The species' stored social life: `group` gathers in a cluster, `pair` stays close. */
export type ArkSociality = "solitary" | "pair" | "group";

export type ArkAnimal = {
    id: string;
    species_profile_id: string;
    name: string;
    scientific_name: string | null;
    /**
     * The Ark model's slug. A species with no model comes from the server as
     * `placeholder: true` and `model_slug: null`: it is decoded to
     * `placeholder--<species id>` (`placeholder.ts`) and drawn as the neutral figure.
     */
    model_slug: string;
    /** The species has no Ark model yet (A13): drawn as the neutral placeholder figure. */
    placeholder?: boolean;
    /**
     * The last of its kind aboard (`last_of_kind`, 20261119110000, sent only when true): no other living animal or egg
     * of its kind is on the Ark, so it cannot breed and will age out. The card says so.
     */
    last_of_kind?: boolean;
    /**
     * V1 (decision 389, E3's read: `lone`, sent only when true and only while `voyage_config.last_animal` is on): a lone
     * founder, the only wild animal of a kind that arrived alone. Huntable, never a crisis; shown "lone".
     */
    lone?: boolean;
    /**
     * What it is doing now, as the engine committed and released it (E6's read, AnimalDex
     * `docs/ark/audits/ecosystem/seen-states-api-contract.md`; sent only while `voyage_config.visible_searching` is on, and
     * then for about one animal in ten). At most one. `kind`: `searching`, `mate_seeking`, and with hunt styles `stalking`
     * and `wounded` (`target`: the bitten animal or the biter; `since`: the bite, ISO). Read through `seen/hooks.ts`
     * `arkSeenStates`, which drops a kind it does not know.
     */
    state?: {kind: string; target?: string; since?: string};
    /**
     * Its kind (A1): a breed's parent species (a Labrador's Domestic Dog),
     * whose pairs, breeding and cap apply. Breeds of one kind are one row in
     * the population panel. Absent: its own kind.
     */
    kind_species_profile_id?: string | null;
    /** The kind's name, when the server sends it. */
    kind_name?: string | null;
    zone: ArkZone;
    arrived_at: string;
    brought_by: {label: string; named: boolean};
    mine: boolean;
    // Ark life v2 (`voyage_public_v2`): absent from a v1 snapshot.
    /** Came aboard (with a capture, or earlier after a step), or was born on the Ark. */
    origin?: "arrived" | "born";
    /** How an arrived one came aboard (`source`); null for the born, absent from an older server. */
    source?: ArkArrivalSource | null;
    /** How well kept it is now (`thrive`); absent from an older server, which the scene reads as ordinary. */
    thrive?: ArkThrive | null;
    /**
     * The house or the farm, for a pet or a farm animal (`area`, the server's `voyage_animals.area` from the capture's
     * setting; placement only): a pet's house or a farm animal's smallholding in the hamlet (`map/hamlet.ts`). Null or
     * absent: its zone, placed by the map.
     */
    area?: ArkArea | null;
    /** Part C: the island it lives on (only while the server's `islands` switch is on; absent: the one island). */
    island?: ArkIsland | null;
    /** Part C: a zoo animal's enclosure, `<type>-<n>` (`voyage_animals.enclosure`; the town's `zoo-types.ts` ids). */
    enclosure?: string | null;
    /**
     * Container breeding (decision 416; AnimalDex `voyage_public_animal_extras`, migration 20261209130000; sent only for a house
     * or farm animal that has one stored, and only while the server's `container_breeding` switch is on): where the engine keeps
     * it, so the town draws it there and its young beside it, never from a hash of its id. An opaque id of the town's plan: a
     * home's display (`house-3#0:tank`), its room (`house-40#0~room`, `tower-3~f10l`), its garden (`house-3#0`), a farm plot
     * (`smallholding-2`) or a countryside field (`rural-sheep-fold`). Absent or one the plan does not know: today's hash.
     */
    container?: string | null;
    /**
     * Sexes (AnimalDex `voyage_public_animal_extras`, migration 20261209130000; sent only while the server's `sexes` switch is on):
     * the engine's stored sex, "m" or "f", null where its kind keeps none. Its key being there at all says the switch is on, so
     * absent is "not sent" and null is "none".
     */
    sex?: "m" | "f" | null;
    /** Sexes, with `sex`: how its kind breeds when not as a male and a female (absent with `sex` present: sexual). */
    reproduction?: "hermaphrodite" | "parthenogenetic" | "asexual";
    /** 0 for an arrival, a parent's plus one for the young. */
    generation?: number;
    condition?: ArkCondition | null;
    born_ark_day?: number | null;
    /**
     * Its kind's wild lifespan in days, the figure the read's `old` uses (`voyage_public_animal_extras`, AnimalDex
     * migration 20261119100000), and whether it is an estimate (the card says "about"); absent from an older server.
     */
    lifespan_days?: number | null;
    lifespan_estimate?: boolean;
    /**
     * PROPOSED (not sent yet; "Estimated time left", lane ark-v3-timeleft): the upper end of the kind's wild lifespan in days
     * (`upper(lifespan_days_wild)`; `lifespan_days` is the lower end). Absent: the model assumes the engine's usual spread.
     */
    lifespan_days_hi?: number | null;
    /**
     * PROPOSED (not sent yet): a predator kind's meal interval in Ark days, the engine's own (`mealInterval`: stored, else
     * from class and mass). Absent: the model works it out from body mass and tries both metabolism classes.
     */
    hunt_interval_days?: number | null;
    /** The species' stored activity: when it sleeps (the scene's day and night). */
    activity?: ArkActivity | null;
    sociality?: ArkSociality | null;
    /** Who brought it, or (for the young) both parents' bringers: labels only, anonymous unless named. */
    bringers?: Array<{label: string; named: boolean}>;
    /**
     * Where it stands, decided by the server once, when it came aboard or was
     * born: a cluster in its zone (`slot`) and its place in it (`slot_rank`,
     * 0 on the slot's spot). Absent from a v1 answer (placement then gives
     * them in arrival order).
     */
    slot?: number | null;
    slot_rank?: number | null;
    /**
     * Lane COATS (2026-11-24, while the server's `pet_coats` switch is on): a plain Domestic Cat's or Dog's own coat,
     * read once on the server from the capture photo that brought it aboard: colours only (`#rrggbb`; `white` the
     * share of the coat that is white, 0-1). Absent: the kind's own skin. Drawn by `pet-coat.ts`.
     */
    coat?: ArkCoat | null;
    // The species' stats (docs/ark-next.md, stats addendum): looks and behaviour only. When the
    // snapshot carries none, the scene reads the catalogue's (`stats.ts`, `species-stats.json`).
    /** The five stats, 0–100. */
    stats?: Partial<ArkStats> | null;
    /** A stored body length in metres (`voyage_species_traits.length_m`), and the phrase it came from. */
    length_m?: number | null;
    length_phrase?: string | null;
};

/**
 * A clutch on the Ark (`voyage_public_v2`'s top-level `nests`, migration
 * 20261113140000, A9): one per species and zone while its eggs are in.
 * Visual only (the props' eggs in a nest, a turtle's nest on the beach).
 */
export type ArkNestRow = {
    species_profile_id: string;
    name: string;
    model_slug: string | null;
    zone: ArkZone;
    status: "egg";
    eggs: number | null;
    laid_ark_day: number | null;
    hatch_ark_day: number | null;
    mine: boolean;
};

export type ArkSnapshot = {
    voyage: {slug: string; name: string; started_at: string | null};
    counts: {animals: number; species: number; founders: number};
    zones: Array<{key: ArkZone; animals: number}>;
    animals: ArkAnimal[];
    as_of: string | null;
    /** The Ark's own day (v2's `voyage.ark_day`): 1 Ark year = 14 real days, counted by the server. */
    ark_day?: number | null;
    /** The clutches in (v2's `nests`, A9); absent from a v1 answer or before the eggs migration. */
    nests?: ArkNestRow[];
    /** Part C: the island this answer holds (`voyage_public_v3`'s `island`), when it is one island's read or slice. */
    island?: ArkIsland;
    /** Part C: both islands' living counts (`voyage_public_v3`'s `islands`). */
    islands?: ArkIslandCounts;
    /**
     * PROPOSED (not sent yet): the launch grace's hunting protection (`voyage_config` launch_grace_real_days and
     * launch_ramp_real_days from `voyages.clock_started_ark_day`): no animal is hunted before `ends_ark_day`, and each
     * animal's own start is inside the next `ramp_ark_days`. Absent: unknown, and "Estimated time left" leaves hunting out.
     */
    hunt_grace?: {ends_ark_day: number; ramp_ark_days: number};
    /**
     * PROPOSED (not sent yet; lane ark-egg-predation): the server's `voyage_config.egg_predation` switch, true while egg-eaters
     * take laid clutches in the wild. Absent or false: the relation lines draw no egg lines.
     */
    egg_predation?: boolean;
    /**
     * Player control's rests (`voyage_public_v2` `player_rests`, PC-RESTS-READ decision 557): animals a player let go of in
     * the last 15 minutes, where they were left and when (the server's epoch seconds). Each is placed by the shared rule
     * (`positions/release-path.ts`): it stays there, then walks back to its life. Absent: none (player control off).
     */
    player_rests?: ArkPlayerRest[];
    /**
     * PROPOSED (not sent yet; WORLD-LAYOUT, docs/ark/world-layout/PLAN.md §2.3.3): the server's `voyage_config.world_layout`
     * switch and `world_layout_at` (epoch ms): which wild island layout the engine's atlas and every viewer use. Absent or
     * `v2`: today's island (`islands/wild-default.ts` arkWildIslandFor).
     */
    world_layout?: ArkWorldLayout | null;
    /**
     * Lane ARBOREAL (PROPOSED, not sent yet): the server's `voyage_config.canopy_range` switch, the canopy range rule's
     * version (`positions/canopy-range.ts` CANOPY_RANGE_VERSION) while it is on: tree-dwellers travel tree to tree through
     * their ranges, the engine and every viewer the same. Absent, 0 or false: off (today's look).
     */
    canopy_range?: number | boolean | null;
};

/** One rest (`player_rests`): the kept pose, its facing (null: unknown), its mode ("walk", "fly", "swim"…), when it was let go. */
export type ArkPlayerRest = {animal_id: string; island: "wild" | "town"; x: number; z: number; yaw: number | null; mode: string | null; released_at: number};

/** A real hunt under way (`liveHunt`): the hunter, its species, and whether it is still hunting or eating its catch. */
export type ArkLiveHunt = {id: string; name: string; slug: string; /** SEE-IT: `searching`, a hunter out on its foray with no chase yet. */ phase: "hunting" | "eating" | "searching"; since: number};

export type ArkSceneStats = {
    /** Powers you can see (decision 420, `power-show.ts`): animals showing a Power now, hunters passing one over, the read's hunters; null until loaded. */
    powers?: {showing: number; passing: number; hunters: number; pass: [string, string] | null; clips?: string[]} | null;
    drawCalls: number;
    triangles: number;
    /** Mean CPU time of a frame's update and render, over the last second (ms). */
    frameMs: number;
    /** Mean time between drawn frames, over the last second (ms). */
    intervalMs: number;
    near: number;
    far: number;
    sprites: number;
    pixelRatio: number;
    modelsLoaded: number;
    /** Herds (A14): members drawn as the far model, and as the few-pixel figure. */
    herdFigures: number;
    /** Lane TB (decision 255): the town's resting kept animals drawn this frame as figures, and as specks. */
    restingFigures?: number;
    restingSpecks?: number;
    /** Far walk cycles (`far-walk.ts`): far movers drawn walking on their skinned far model this frame. */
    farWalking?: number;
    /** Far walk cycles: the walk bakes held (kinds, and their bytes: the texture rows and the far skin). */
    farWalkBakes?: {species: number; bytes: number};
    herdSpecks: number;
    /** Animals drawn one by one (everyone outside a herd, and the herds' representatives). */
    live: number;
    /** Species drawn as the placeholder figure (A13). */
    placeholders: number;
    tier: "high" | "medium" | "low";
    lite: boolean;
    /** Animals drawn with their rig this frame, rigs loaded, and the rig bytes downloaded this session. */
    rigged: number;
    /** The behaviour schedule: animals on it, its main-thread time per frame (ms, mean), and the time its places and walk grid took to build (ms, once). */
    scheduled?: number;
    behaviourMs?: number;
    /** Animal-frames in which an animal due a new trip was held at its last pose for a frame with room (the trip budget). */
    tripsHeld?: number;
    behaviourBuildMs?: number;
    /** In how many slices between frames the behaviour world was built, and its longest slice (ms). */
    behaviourBuildSlices?: number;
    behaviourBuildLongestMs?: number;
    /** The main-thread time the last predator-prey spacing took, sliced (ms). */
    behaviourSpacingMs?: number;
    /** The longest single spacing step, its wiring included (ms). */
    behaviourSpacingLongestMs?: number;
    rigsLoaded: number;
    rigBytes: number;
    /** The animal-look pass: on, animals in fur shells this frame, close-up skins on the GPU. */
    animalLook?: boolean;
    furShells?: number;
    closeUpSkins?: number;
    /** The liveliness wiring this frame: sheltering, young at heel, moved off the tide, rain drops, traces, sound. */
    liveliness?: {/** Main-thread ms a frame in the wiring (mean of the last 60). */ ms: number; /** Last frame's split (ms). */ split?: {pose: number; drawn: number; step: number}; sheltering: number; young: number; tideMoved: number; drops: number; haze: number; prints: number; ripples: number; worn: number; voices: number; beds: number; soundOn: boolean};
    /**
     * Part B, the world in chunks (docs/ark/streaming.md): the render distance now (m) and its memory scale, the map
     * view, the edge haze (0…1), chunks drawn in full / as the map / not, the ground's tiles by level, animals skipped
     * past the distance this frame and drawn as map markers.
     */
    streaming?: {renderDistance: number; mapDistance?: number; renderScale: number; map: boolean; haze: number; chunks: {in: number; map: number; out: number; content: number}; changes: number; tiles: {full: number; map: number; hidden: number}; animalsSkipped: number; mapMarkers: number; /** Several islands (decision 141): the one the camera is over, each island's chunks, the base fog's reach. */ active?: string | null; islands?: Record<string, {in: number; map: number; out: number}>; fog?: {near: number; far: number}; /** The memory reading the render distance follows (MB): the JS heap where the browser says it, the scene's GPU estimate. */ memory?: {heapMB: number | null; gpuMB: number} | null};
};

/** A herd (A14): a species with so many aboard that it is drawn as representatives and a count. */
export type ArkHerdInfo = {key: string; slug: string; name: string; count: number; mine: number};

export type ArkSceneOptions = ArkRuntimeOptions & {
    snapshot: ArkSnapshot;
    /**
     * Player control, stage 1 (lane PC-SCENE-HOOKS; contract §5): ark-control's room (`wss://<origin>/live/v1/live`)
     * once the page's live-config read says it is reachable and the reader's own answer allows control. Absent: no
     * control at all, and the scene is exactly as before (`startControl` answers false).
     */
    live?: {url: string; appVersion?: string} | null;
    /** A live control session's notes (connecting, started, denied, ended, the socket's status, an answer's line). */
    onControl?: (note: import("@/ark-scene/control/scene-live").ArkControlNote) => void;
    /**
     * Part C, one world (decisions 141-142): the town island beside the wild island across the strait
     * (`islands/scene.ts` `loadTownScene`), both islands' animals in the snapshot, through the same pipeline. Absent: the
     * wild island alone, exactly as before.
     */
    island?: ArkIslandScene | null;
    /** Part C: the wild island's animals as the page's prebuild was given them (`prepareArk`), so their places come primed. */
    wildAnimals?: ArkAnimal[] | null;
    /** Part C: the island the page opens on (decision 26); the wild island by default. */
    openIsland?: ArkIsland | null;
    /** Part C: the island the view is over changed (the nearer along the strait). */
    onIslandNear?: (island: ArkIsland) => void;
    /** Part C (unused since decision 141): the opening flight from this view instead of its own. */
    arrival?: {from: ArkCameraView; seconds: number} | null;
    /**
     * Part B: the device's memory in GB as the app knows it (iOS never tells the page; Chromium caps it at 8), for the
     * quality tier and its render distance and memory budget (`streaming/tiers.ts`). The embed also reads `?mem=`.
     */
    deviceMemoryGB?: number | null;
    /** The ark model set's folder: `<modelBase>/manifest.json`, `<modelBase>/<slug>/<version>.near.glb`. */
    modelBase: string;
    /**
     * The rigs' folder (`<rigBase>/manifest.json`, `<rigBase>/<slug>/<v>.rig.glb`): the walking,
     * climbing and other clips that passed their checks, played on the animals close by.
     * Default: beside the model set (`…/v1/ark` → `…/ark-rig/v1`); null: no rigs.
     */
    rigBase?: string | null;
    /** The species icon art (the `animals` bucket's `<slug>.webp`). */
    iconUrl: (slug: string) => string;
    onSelect?: (animal: ArkAnimal | null) => void;
    /**
     * What the selected animal is doing now (`behaviour-state.ts`), when it is selected and whenever that changes:
     * the tap card's state line reads this, the same state the scene animates, never a clock of its own.
     */
    onBehaviour?: (id: string, state: ArkBehaviourState) => void;
    /**
     * How the selected animal is resting now, in the tap card's plain words (`sleep.ts` restStatus: asleep in its den,
     * on one leg, keeping watch, dozing in the sun…; null up and about), when it is selected and whenever that changes.
     */
    onRest?: (id: string, rest: ArkRestStatus | null) => void;
    /**
     * The selected animal's status (decision 240: what it is doing, its next goal, its short log, its bars), when it is
     * selected and whenever that changes (at most about once a second): the tap card and the embed's `ark:status`.
     */
    onStatus?: (id: string, status: ArkAnimalStatus) => void;
    /**
     * Who brought the selected animal and its Talk link, for the box over its bars (docs/ark/CAPTURE-MEDIA-CONTRACT.md
     * sections 1 and 3): the host's words and links, as its founders read has them. Absent: the name and bars only.
     */
    selectionExtras?: (animal: ArkAnimal) => ArkSelectionExtras | null;
    /** A tap on the box's @handle or Talk link: true when the host handled it (the embed tells the app), so the link does not navigate. */
    onSelectionLink?: (link: ArkSelectionLink) => boolean;
    mineOnly?: boolean;
    /** The seven regions' names, drawn over the world when it is seen from far. */
    regionLabels?: Partial<Record<ArkRegion, string>>;
    /** Islands mode (`no-hamlet.ts`, decision 148): the wild island's region names where they differ (the former home area: "Meadow"). */
    wildIslandRegionLabels?: Partial<Record<ArkRegion, string>>;
    /** Called once the first frame is drawn. */
    onReady?: () => void;
    /**
     * The WebGL context was lost and has come back, empty (an app long in the background, the GPU's process restarted).
     * The scene cannot go on from that (`src/lib/ark-context-restore.ts`): the page starts it again
     * (`arkReloadForRestoredContext`). Without this the scene draws on as three restores it: dark, parts missing.
     */
    onContextRestored?: () => void;
    /** Honour prefers-reduced-motion: no idle motion, no camera flights. */
    reducedMotion?: boolean;
    /**
     * The full talking models (`<talkingBase>/manifest.json`, `<slug>/<version>.g1.glb|.jpg|.json`),
     * swapped in while an animal talks. Default: `modelBase` without its trailing `/ark`.
     */
    talkingBase?: string;
    /**
     * SPEECH-BUBBLES (2026-12-19): the reader's language for the conversations the scene reads itself (`speech-scene.ts`:
     * the newest conversation of an animal looked at, acted over its speakers); default the page's `lang`.
     */
    speechLocale?: string;
    /** SPEECH-BUBBLES: act an animal's newest conversation over its speakers' heads while it is looked at. Default on. */
    speechDialogues?: boolean;
    /** A fixed hour (0–24) for the light and who is asleep; default: the viewer's clock, read every minute. */
    hours?: number | null;
    /** The behaviour schedule (`behaviour-schedule.ts`): animals walk, fly, swim, sleep at their roosts and visit places by the time and their ids. Default on. */
    behaviour?: boolean;
    /** The local reactive layer (`reactive.ts`): animals near the camera look round, react to predators, sounds and the camera. Default on (off with reduced motion). */
    reactive?: boolean;
    /** The camera stopped following (a drag, or the animal left). */
    onFollowEnd?: () => void;
    /** REFOCUS: the chip's tap on an animal the scene does not hold yet (the archipelago picks it, waiting for the town to join). */
    onRefocusMissing?: (id: string) => void;
    /** WATCH (`lib/ark-watch.ts`): the camera director started or stopped (`on`), and the kind of each shot it cuts to. */
    onWatch?: (on: boolean, kind: import("@/lib/ark-watch").ArkWatchKind | null) => void;
    /** WATCH: start the director by itself after `ARK_WATCH_IDLE` s untouched with nothing selected (/ark's page only). */
    watchIdle?: boolean;
    /**
     * A recording (`/ark?record=1`, the marketing clip recorder): no opening
     * flight and no idle drift, so every camera move is the director's.
     */
    recording?: boolean;
    /** A herd was tapped (or its badge), or the herd selection cleared (A14). */
    onHerd?: (herd: ArkHerdInfo | null) => void;
    /** A herd's count badge, e.g. "1,000 aboard" (default: the number in the page's locale). */
    herdBadge?: (count: number) => string;
    /** The canvas's accessible name (it takes the keyboard: arrows move the view, + and − zoom, Esc closes). */
    canvasLabel?: string;
    /** The lighter view (A18): true on, false off, null or absent decided by the device's tier. */
    lite?: boolean | null;
    /** The scene's own art (ground textures, sky light): `<graphicsBase>/ground-albedo-512.webp`… Default "/ark/graphics". */
    graphicsBase?: string;
    /**
     * The animal-look pass (`animal-look.ts`): surfaces by species, wet and dust, eyes, fur shells, close-up skins and
     * contact shadows on the surface. Default on; false draws the animals exactly as before.
     */
    animalLook?: boolean;
    /**
     * The close-up skins' folder (`<closeUpBase>/manifest.json`, `<slug>/<version>.near.ktx2`), loaded only when the
     * camera is close. Default: beside the model set (`…/v1/ark` → `…/v1/ark-closeup`); null: none.
     */
    closeUpBase?: string | null;
    /** Where the KTX2 transcoder is (`basis_transcoder.js` / `.wasm`). Default "/ark/basis/". */
    basisBase?: string;
    /** The asset library (trees, plants, rocks): `<assetBase>/trees/oak-a.lod0.glb`… Default its manifest's base, "/ark/assets/v1". */
    assetBase?: string;
    /** The quality tier changed (the lighter view follows it unless the reader chose). */
    onTier?: (tier: "high" | "medium" | "low", lite: boolean) => void;
    /**
     * The scenery's extra detail (nests, hives, webs, the garden's and the farm's things, the cave,
     * dew, mist, smoke: `src/ark-scene/props`): true on (default), false off.
     */
    props?: boolean;
    /**
     * The storage host the animals' sounds come from (`https://<project>.supabase.co`): the chat's
     * `animal-chat-sounds` bucket. Default: the model set's host; null: no calls.
     */
    soundBase?: string | null;
    /** The list of recordings heard changed (the Sounds panel's credits). */
    onSoundCredits?: () => void;
};

/** A camera view: what it looks at, how far, the angle from straight down, and the bearing (radians). */
export type ArkCameraView = {target: {x: number; y: number; z: number}; distance: number; polar: number; azimuth: number};

/** Where an animal is drawn now (its middle), the ground under it, its length and height, whether it is awake, and its heading. */
/** PC-FEEL (egg raids): a clutch a steered hunter may raid. */
export type SteerNest = {broodId: string; name: string; x: number; y: number; z: number; guarded: boolean; distance: number; /** Its kind id (brood.kind): the egg-eaters table's key. */ kind?: string; /** Practice: the odds a raid gets the eggs (`egg-raid.ts` raidOdds). */ odds?: number};

export type ArkLocated = {x: number; y: number; z: number; ground: number; length: number; height: number; awake: boolean; /** Which way it faces (radians about up; 0 = +z). */ yaw: number; /** The act it is posed by now (a live layer's or a replay's state: walk, display, mount, lie…), or null: its own day. */ act?: string | null; /** Drawn this frame (not held back, hidden, or outside the drawn set). */ shown?: boolean; /** How far under the water its middle is (m; 0 on land and at the surface). */ under?: number};

/**
 * V2 replay (`replay/cast.ts`, `replay/README.md`): what the scene reads of the cast each time it lays the roster out.
 * The cast itself is never loaded by the scene: the recorder (and V1's live acts) load it and hand it in (`setCast`).
 */
export type ArkCastLayer = {
    /** The roster to lay out for a read: the read itself, plus a stand-in for each cast animal that is not in it (dead,
     *  eaten, left), and, as of a time, without who came aboard later. The same object for the same read and cast. */
    roster: (snapshot: ArkSnapshot) => ArkSnapshot;
    /** Ids always drawn one by one and never dropped: past the herds, the live budget and the render distance. */
    pins: ReadonlySet<string>;
    /** Ids with the soft ring under them (the last of its kind). */
    marks: ReadonlySet<string>;
    /** V1: a short line under the selected animal's name (its crisis band, "Lone", a public state); null or absent: none. */
    label?: (id: string, now?: {/** Out on its foray now, on the scene's clock (null: not known). */ hunting: boolean | null}) => string | null;
    /** ARK-MATING-SHOWN: a bar under that line (a clutch's time from its laying to its hatching) and its words; null or absent: none. */
    progress?: (id: string) => {share: number; label: string} | null;
};

/** A replay running (`play`): skip it to jump to the Ark as it is now. */
export type ArkReplayRun = {skip: () => void; done: Promise<void>};

/** The chat's animal shown in the Ark while none of its kind is aboard: never counted, only in a panel beside its chat. */
export type ArkVisitor = {slug: string; name: string; /** Its label in the scene, e.g. "Visiting: not aboard yet". */ label: string};

/** Who is talking: the animal's id (an aboard animal's, or the visitor's), its model slug, and whether it is talking now. */
export type ArkTalking = {slug: string; animalId: string | null; active: boolean};

/**
 * Practice mode (decision 534): one of the viewer's own animals steered in this browser. The scene draws it where `at`
 * says (its ground height when `base` is absent) and plays its gait by how fast it goes; `clips` holds a behaviour's clip
 * (the first of the list its rig has). Nothing is sent anywhere.
 */
/** Practice: how the scene has an animal now. */
export type ArkPracticeState = {id: string; drawn: boolean; town: boolean; busy: boolean; distance: number | null};

export type ArkPracticeWorld =
    | {island: "wild"; sampler: import("@/ark-scene/world-sampler").ArkWorldSampler}
    | {island: "town"; sampler: import("@/ark-scene/world-sampler").ArkWorldSampler; half: number; centre: {x: number; z: number}; /** The zoo's open enclosures (its pens' layout). */ open?: readonly string[]; /** The cars there now, solid to a steered animal. */ movers?: ((x: number, z: number, reach: number) => import("@/ark-scene/collide/colliders").Collider[]) | null; /** PRACTICE-PEN: where the animal asked about is kept (its tank, cage, room or zoo house), or null. */ kept?: import("@/ark-scene/islands/town/kept-place").KeptPlace | null};

export type ArkPuppet = {
    id: string;
    /** `water`: wading on the bed, at the surface, or under it (a swimmer's pose: it swims there, never walks). */
    /** `aloft`: a flyer in the air (drawn at `base`, on its flight clips). */
    /** `surface` (lane CLIMB): on a wall's face or a roof, its body's surface frame (drawn on it; `yaw` is the camera's). */
    /** `ride` (lane CLIMB): on its host (a flea on its cat), the host and its spot there: drawn on the host as the host is drawn. */
    at: () => {x: number; z: number; yaw: number; base?: number; pitch?: number; /** Lane SURFACES: its roll (the scene's), its body normal to a drawn rock it is on. */ roll?: number; water?: "wade" | "surface" | "under" | null; aloft?: boolean; moving: boolean; surface?: {x: number; y: number; z: number; nx: number; ny: number; nz: number; tx: number; ty: number; tz: number} | null; ride?: {host: string; s: number; phi: number} | null; /** PC-FEEL item 6: dead (0..1, how far over): lying on its flank like a meal's carcass (`LYING_ROLL`). */ lying?: number; /** Orders: rolling on the ground (`order-plans.ts` OrderOver): the body is turned over on its rolling clip. */ over?: {k: number; t: number}; /** PC-FEEL item 7: in a jump (its mover's clip `leap`): its rig's leap plays. */ leaping?: boolean; /** Orders: its spin turns it on the spot (`steer-hold.ts`: its first move, though its place does not change). */ turning?: boolean; /** Lane SURFACES: on its belly, sliding (its mover's clip `slither`): a penguin toboggans (`locomotion/toboggan.ts`). */ sliding?: boolean; /** Lane SURFACES: hurrying (its mover's run or sprint): a snake on sand sidewinds (`locomotion/sidewind.ts`). */ hurrying?: boolean; /** PC-FEEL #10: a wall clinger held on a building's face at `base` (live: the scene finds the face by its own colliders). */ wall?: boolean; /** PC-FEEL #10: a spider on its dragline at `base`, head down: the height its line is made fast at (`silk-drop.ts`). */ silk?: number; /** PC-FEEL #9: climbing (its mover's mode `climb`): off its crown's wood, drawn on the trunk there (`trunk-hitch.ts`). */ climbing?: boolean; /** Orders (lane orders-polish): its head's look, yaw (+ its left) and pitch (+ up) relative to its body, its weight (0..1); `camera`: at this page's camera. Near only, within its plan's limits, eased at its head's rate. */ head?: {yaw: number; pitch: number; weight: number; camera?: boolean; shake?: number} | null; /** Orders: told to sleep, its sleep posture (`sleep.ts`). */ settle?: "sleep"} | null;
    clips?: () => readonly string[] | null;
    /** PC-FEEL: steered live (the shared Ark's engine decides where animals are): reactions stay narration, flights short. */
    live?: boolean;
    /** PC-FEEL item 6: its card's line while the camera holds on it after the session ended ("Died · recovering"), else absent. */
    status?: string;
    /** PC-FEEL item 3: in a practice hunt's rush (prey near scatter from it, as from a meal's chase). */
    chasing?: () => boolean;
};

export type ArkSceneHandle = ArkRuntimeHandle & {
    /**
     * Lane LOOK photo mode (`photo-mode.ts`): the world held still, a free camera, the look and a capture. A function, as
     * the archipelago's handle forwards calls only (`islands/archipelago.ts`): undefined until the scene is up.
     */
    photo?: () => ArkPhotoApi | undefined;
    /** Part C: fly to an island's whole view (the switch, decision 141: a camera flight across the strait). */
    flyToIsland?: (island: ArkIsland) => void;
    /** Part C: the island the view is over now. */
    islandNear?: () => ArkIsland;
    /** Part C: an island's whole view (the director's crossing shot). */
    islandView?: (island: ArkIsland) => ArkCameraView;
    /** Part C (decision 153): the town, built off the first frame, joins the one world with the whole Ark's snapshot;
     * `joined` once all its animals are in (they join a few hundred at a time). */
    attachIsland?: (island: ArkIslandScene, snapshot: ArkSnapshot, joined?: () => void) => void;
    /** A newer snapshot: animals not seen before come aboard with an entrance. */
    update: (snapshot: ArkSnapshot) => void;
    setMineOnly: (mineOnly: boolean) => void;
    /** Select (and fly to) an animal, or clear the selection; `closeUp` comes face to face with it (the chat's panel). */
    select: (id: string | null, closeUp?: boolean) => void;
    /**
     * Pixels at the foot of the view covered by the page (a tap band): the
     * view's middle moves up by half of it, so what the camera looks at
     * stays in sight above the band. 0 gives the whole view back.
     * `topPixels` (the apps' embed): what the page draws over the top of the view (its ticker and chips); the middle
     * is then between the two, and a selected animal is framed whole in that part (`fitAboveCard`).
     */
    setViewInset: (bottomPixels: number, topPixels?: number) => void;
    /** The person's own name for their animal, told by their app: over it on this screen only, for as long as the page is open. */
    called?: (id: string, name: string) => void;
    /** The app's own panel over the page's foot (`ark:inset`), while the animal it came with is watched: framed clear of it, eased. 0: none. */
    setHostInset?: (bottomPixels: number, topPixels: number) => void;
    /** LOOK brief 4: how far the page's controls cover the view's top (CSS px); with no card open the view frames below them. */
    setViewTop?: (topPixels: number) => void;
    /**
     * Show the chat's animal as a visitor at the landing (or none). Returns
     * the visitor's id, which `select` and `setTalking` take.
     */
    setVisitor: (visitor: ArkVisitor | null) => string | null;
    /**
     * An animal starts or stops talking: while active its full talking model
     * stands in for it, its mouth moved by `talkText` or `talkPulse`; it goes
     * back to the light model a moment after it stops.
     */
    setTalking: (talking: ArkTalking | null) => void;
    /** More of the reply as it is typed: the mouth says it syllable by syllable. */
    talkText: (chunk: string) => void;
    /** The reply heard aloud: how loud it is now (0…1), as the voice call's meter. */
    talkPulse: (level: number) => void;
    /**
     * SPEECH-BUBBLES (owner 2026-12-19): the "Speech bubbles" setting (`enabled`, default on) and whether the chat with
     * the talking animal is out of sight (`chat`, default off: its words are in the chat). With both, its reply shows
     * over its head and the reader's own messages rise from the foot (`speech-scene.ts`).
     */
    setBubbles?: (state: {enabled?: boolean; chat?: boolean}) => void;
    /** SPEECH-BUBBLES: the reader's own message as it is sent. */
    said?: (text: string) => void;
    /** SPEECH-BUBBLES: the voice reached word `word` (-1 between words) of `text` (the reply's spoken words, one space apart). */
    talkWord?: (word: number, text?: string | null) => void;
    /**
     * VOICE-WAIT (owner 2026-12-21): the chat's reply is going to be heard (`on`), or no longer is. Its bubble waits for the
     * voice's first word instead of starting on the silent clock and restarting when the voice arrives (`speech-line-clock.ts`).
     */
    voiceWait?: (on: boolean) => void;
    /** SPEECH-BUBBLES: a line of a conversation the page plays (a gathering, an overheard conversation), over its speaker. */
    speechLine?: (line: import("@/ark-scene/speech-scene").SpeechLine) => void;
    /** SPEECH-BUBBLES: that conversation is over or closed. */
    endSpeechLines?: (conversation: string) => void;
    /**
     * SCENE-VOICE: a page's own player ("Hear it") is about to speak: the scene's automatic conversation (heard or read) stops
     * at once and stays out of its way, so only one speaks at a time.
     */
    yieldSpeech?: () => void;
    /** SPEECH-BUBBLES: how far up from the view's foot the reader's own bubble sits (CSS px; over the page's composer). */
    setSpeechFoot?: (pixels: number) => void;
    /**
     * REFOCUS (owner 2026-12-20; `refocus-chip.ts`): the "Back to {name}" chip over the view while the animal the viewer is
     * with is out of sight or too far to see. `id`: the animal the page is with (the chat's); null: no chat is open, and the
     * chip is only for the animal being steered (never the last one selected or followed); absent: unchanged. `label`: its words ("Back to {name}"); until the page says them no chip is
     * offered (the apps' embed shows none), null takes them away.
     */
    setRefocus?: (state: {
        id?: string | null;
        label?: string | null;
        /** The chat's animal's name and icon, for the chip while the scene does not have it (the other island's before the town has joined). */
        name?: string | null;
        icon?: string | null;
        /** What it is doing, in the page's words ("Asleep"): said instead of an arrow when it is asleep out of sight. */
        where?: string | null;
        /** A chat opening on a new animal flies the camera to it unless it is in sight; false: stay where the camera is. */
        fly?: boolean;
    }) => void;
    /** REFOCUS: the camera flies back to this animal, as a tap on it does. False when it is not in the scene. */
    refocus?: (id: string) => boolean;
    /** REFOCUS: while a chat is open the idle Watch does not start (and one it started stops). */
    holdWatch?: (on: boolean) => void;
    /**
     * Talk nearby (owner 2026-12-19): the nearest other animal drawn within `metres` of this one (the one steered or
     * followed), by its middle; null when none. For the page's "Talk to it" chip.
     */
    nearestTo?: (id: string, metres: number) => {id: string; distance: number; animal: ArkAnimal} | null;
    /** Talk nearby: the animal the viewer steers in the browser or follows now, or null. */
    speechFocus?: () => string | null;
    /** Select a herd (A14): fly to it and show its count (or clear with null). Returns false when the species isn't a herd. */
    selectHerd: (key: string | null) => boolean;
    /** The lighter view: true on, false off, null decided by the device. */
    setLite: (lite: boolean | null) => void;
    /** The scenery's extra detail (`ArkSceneOptions.props`) on or off. */
    setProps: (on: boolean) => void;
    /** Reduced motion turned on or off (prefers-reduced-motion changed): no flights, no idles, everything still. */
    setReducedMotion: (reduced: boolean) => void;
    /** Fly to a region, or back to the whole world with null. */
    focusRegion: (region: ArkRegion | null) => void;
    /** The camera follows this animal until any drag (or null to stop). */
    follow: (id: string | null) => void;
    /**
     * Player control (lane PC-SCENE-HOOKS, behind `ArkSceneOptions.live`): steer one of the reader's own animals on the
     * shared Ark with a ticket the page minted. True once the session is asked for (its outcome comes through
     * `onControl`); false without the live option, while another session runs, or where it can't start.
     */
    startControl?: (ask: import("@/ark-scene/control/scene-live").ArkControlAsk) => Promise<boolean>;
    /** Let go of the session (decision 540's page reasons: `player`, `cover`, `sign_out`; absent = `player`). */
    stopControl?: (reason?: "player" | "cover" | "sign_out") => void;
    /** The animal under live control now, or null. */
    controlling?: () => string | null;
    /** Practice (decision 534): steer this animal in the browser (null: back to its own life). False when it can't be. */
    setPuppet?: (puppet: ArkPuppet | null) => boolean;
    /** PC-FEEL (launch blocker 12-04): another player's steered animal from the watcher feed, or let go (null). */
    setRemotePuppet?: (id: string, puppet: ArkPuppet | null) => void;
    /** PC-FEEL: the other players' steered animals drawn now. */
    remotePuppets?: () => string[];
    /** PC-FEEL: draw other players' steered animals from ark-control's watcher feed (on once the room is reachable and on). */
    watchLive?: (on: boolean) => void;
    /**
     * Animal Bond (lane bond-live, step 2; `intent-ack.ts`): the owner's page acknowledges a physical-goal intent its chip
     * just put: the animal looks up, turns toward its goal and starts toward it, then is let go there. Scene only. False:
     * not drawn here, steered, live already, in the water or in the air, or reduced motion.
     */
    intentAck?: (animalId: string, intent: AutopilotIntent) => boolean;
    /**
     * Animal Bond (lane bond-live, step 4): the engine voided this animal's physical-goal intent (`intent_void`). Where it
     * is drawn it slows to a stop, looks round and settles, then is let go there. Never a snap back. False when it is not
     * drawn, is steered or live elsewhere, is in the water or aloft, or motion is reduced. Gated by `ark_intent_autopilot`.
     */
    intentGiveUp?: (animalId: string) => boolean;
    /**
     * Orders (lane orders-scene, `order-beats.ts`): an animal raised the alarm at `atMs` (epoch ms, the shared clock: its
     * order session's `alarm_call` beat). The others of its kind near it, as this scene lays them out, bunch round it facing
     * out for `BUNCH_S`, then are let go. Once per `key`. False: nothing to bunch (not drawn, none near, too late, reduced motion).
     * `threat` (lane orders-polish): where the danger is when the caller knows it (a hunter that gave up); else the
     * scene looks for the nearest drawn hunter of the kind. Heads turn to it; a kind that faces its danger faces it.
     */
    orderBunch?: (animalId: string, key: string, atMs: number, threat?: {x: number; z: number} | null) => boolean;
    /**
     * Orders (`live/hunt-abandoned-lines.ts`): the engine's `hunt_abandoned` (DESIGN §6): each hunter breaks off, looks at
     * the group (`group`'s animal, where drawn) and walks away; the group bunches facing it. Once per `key`. Scene only.
     */
    huntAbandoned?: (acts: Array<{key: string; hunter: string; group: string | null; atMs: number}>) => void;
    /**
     * HOTSPOT-STAGING (`hotspots/`): the hotspots in use now (water at dawn and dusk, fruit and nectar trees in the morning,
     * roosts before sleep, display grounds at dawn; `anyHour`: every one), each with who is drawn there now (ids, nearest
     * first). A read model of the kinds' own data and the engine's homes: nothing moves.
     */
    hotspots?: (o?: {anyHour?: boolean}) => Promise<ArkHotspotNow[]>;
    /**
     * HOTSPOT-STAGING: the camera's pick at a hotspot: the pair whose real history (`/api/ark/pair-history`) makes the best
     * moment (a fresh one first, one not shown yet), acted by the drawn animals for a few seconds (`hotspot-beats.ts`), the
     * others at a waterhole drinking; then let go where they stand. Scene only. `camera` (default on): the view frames the
     * two. Null: no hotspot with two there now (or reduced motion).
     */
    stageHotspot?: (o?: {anyHour?: boolean; spot?: string | null; camera?: boolean; shot?: import("@/ark-scene/hotspots/scene-hotspots").HotspotShot | null}) => Promise<ArkHotspotStaged | null>;
    /** HOTSPOT-STAGING: the camera's pick only (the hotspot, the pair, the beat and the line), nothing staged: the director
     *  goes there first and then stages it (`stageHotspot({shot})`). */
    pickHotspot?: (o?: {anyHour?: boolean; spot?: string | null}) => Promise<import("@/ark-scene/hotspots/scene-hotspots").HotspotShot | null>;
    /** Animal Bond: where an animal is drawn now (the world frame), or null (`scene-watch.ts`: an autopilot puppet eases in from there). */
    drawnAt?: (animalId: string) => {x: number; z: number; yaw: number} | null;
    /** Orders: whether its rig's get-up is playing now (`control/rise-lag.ts`). */
    gettingUp?: (animalId: string) => boolean;
    /** PC-FEEL: where the camera looks, its island and the town's origin (the watcher's view). */
    watchView?: () => {island: "wild" | "town"; x: number; z: number; townOrigin: {x: number; z: number} | null} | null;
    /** PC-FEEL item 1: the ground the scene draws at a point (the world frame), for the watcher's remotes (`scene-watch.ts`). */
    groundAt?: (x: number, z: number) => number;
    /** Resume14 item 5c: a steered animal's moment leaves its mark where it stands (the world frame; `control/scene-live.ts`, `scene-watch.ts`). */
    leaveMark?: (key: string, m: {x: number; z: number; yaw: number; length: number; slug: string; kind: "dung" | "urine" | "mark"; at: number}) => void;
    /** Resume14 item 5c: the world's clock (epoch ms), as the wild ones' dung and urine read it (practice's steered moments too). */
    worldNow?: () => number;
    /**
     * SENSES (owner 12-04): which sense of the steered animal `steeredId` finds `targetId` now (`senses.ts` senseOf), or
     * null (it can't: its line is not drawn). `purpose` "prey" for food and danger, "mate" for a partner.
     */
    senseOf?: (steeredId: string, targetId: string, purpose: "prey" | "mate") => "sight" | "smell" | "hearing" | "trail" | null;
    /** SENSES: the engine's switches for this steering session (live: control-ok's `senses`; practice: all on). */
    setSenses?: (on: {wind: boolean; trails: boolean; calls: boolean}) => void;
    /** Practice: where an animal is drawn now, to start steering it from. */
    puppetStart?: (id: string) => {x: number; z: number; yaw: number; y?: number} | null;
    /** Practice: whether its kind's rig has a clip (null until the rig is in). */
    puppetClips?: (slug: string) => ((name: string) => boolean) | null;
    /** Practice (PC-FEEL): its kind's rig is in, still loading, or none is listed (drawn without moves). */
    puppetRig?: (slug: string) => "ready" | "loading" | "none";
    /** Practice (PC-FEEL item 2): what the animals near the steered one do about it (the HUD's line), and Court's partner or why not. */
    practiceEncounter?: (id: string) => {line: string | null; court: {partner: string; name: string} | {why: string}};
    /** Practice (PC-FEEL rule C): the steered one displays (`clips`: its display's states): its partner answers; the line to show. */
    practiceCourt?: (id: string, clips: readonly string[]) => {line: string} | null;
    /** Practice (PC-FEEL item 3): the nearest prey the steered one's kind eats (food links and size), or null: none near. */
    /** `within` (m): ARK-FOOD's `searchM`, its kind's prey detection range (absent: 80 m). */
    practicePrey?: (id: string, within?: number) => {id: string; name: string; length: number; flight: number; /** SENSES: which sense found it. */ sense?: "sight" | "smell" | "hearing" | "trail" | null} | null;
    /** Live (PC-FEEL item 3): what Hunt strikes now: the nearest animal its kind eats within a strike's reach, or null. */
    liveStrike?: (id: string) => {kind: "animal"; id: string} | null;
    /**
     * Live (resume12, guidance while steering): the nearest awake wild predator of its kind's (the food links' rule,
     * `canEat`) within that predator's detection range (the engine's `detectionRange`, positions atlas), or null.
     */
    liveThreat?: (id: string) => {id: string; name: string; distance: number; /** SENSES: which sense found it. */ sense?: "sight" | "smell" | "hearing" | "trail" | null} | null;
    /** D8 STAGE 2 (app DECISIONS 647): a free-living predator's chase of the steered animal, drawn as an act (its pose each frame, the control's `npc-chase.ts`); null: over. */
    liveNpcPose?: (hunterId: string, pose: {x: number; z: number; yaw: number; speed: number} | null) => void;
    /**
     * Live (resume12): the nearest possible partner by the engine's Court gates the page can check (its kind, wild, not
     * kept, both adults, the other recorded sex, the same breeding place, their home discs touching), and whether its
     * kind is in season (not dormant); null: none.
     */
    liveCourt?: (id: string) => {id: string; name: string; inSeason: boolean; /** SENSES: which sense found it. */ sense?: "sight" | "smell" | "hearing" | "trail" | null} | null;
    /** PLAY (docs/ark/play.md): the nearest of its kind a steered animal could play with now (`livePlay`'s partner), or null. */
    livePlaymate?: (id: string) => {id: string; name: string} | null;
    /** PLAY: a steered animal pressed Play: its partner comes and plays (the actor plays its own clips). */
    livePlay?: (id: string, partnerId: string) => void;
    /** CHALLENGE (ARK-FOOD, app DECISIONS 614): a steered male's rival beside the female near it (or why not), and its contest played. */
    liveRival?: (id: string) => {rivalId: string; rivalName: string; femaleId: string; inSeason: boolean} | {why: string} | null;
    liveContest?: (id: string, rivalId: string, femaleId: string, result: "won" | "lost" | null) => void;
    /** BITE (app DECISIONS 639): the nearest animal of a host kind of hers (`kinds`, the session's `hosts`) within a bite's reach, or null. */
    liveHost?: (id: string, kinds: readonly string[]) => {id: string; name: string} | null;
    /** SWAT (app DECISIONS 641): the nearest mosquito of these kinds (the session's `swatKinds`) within a person's reach, or null. */
    liveMosquito?: (id: string, kinds: readonly string[]) => {id: string; name: string} | null;
    /** Another player's steered animal's act, named for the live log (`control/scene-watch.ts`, `live/steered-lines.ts`). */
    steeredAct?: (r: import("@/ark-scene/control/scene-watch").SteeredActIn) => void;
    /** The steered acts named since last asked (the live log drains them). */
    steeredRecords?: () => import("@/ark-scene/live/steered-lines").SteeredRecord[];
    /** PLAY: another player's steered animal pressed Play (the room's relay): its playmate by the same rule joins it. */
    remotePlay?: (id: string) => void;
    /** PC-FEEL (owner 12-04): Court pressed by `by` (steered here, or a remote): its partner noted (none given: the one near, any season), a rival near squares up. */
    liveCourtShown?: (by: string, partnerId: string | null) => void;
    /** PC-FEEL (owner 12-04): her answer to `by`'s display: she comes to him and stays, displaying back with `clips`, or walks away; who she is (null: no partner near). */
    liveCourtAnswer?: (by: string, partnerId: string | null, accepted: boolean, clips: readonly string[]) => {name: string; sex: "male" | "female" | null; paired: boolean} | null;
    /** An animal's name (its card's), or null. */
    nameOf?: (id: string) => string | null;
    /** PC-FEEL (egg raids): the nearest clutch a steered hunter may raid (`kinds` the session check's egg kinds; `within` its search, m). */
    liveNest?: (id: string, kinds: readonly string[], within?: number) => SteerNest | null;
    /** The steered hunter's nearest `count` clutches it may raid (its egg lines), by the egg kinds its driver last asked with. */
    liveNests?: (id: string, count: number) => SteerNest[];
    /** PC-FEEL egg raids, practice: the nearest drawn nest it raids by the engine's egg-eaters table (with the odds), within (m, default 80); null till the table is in. */
    practiceNest?: (id: string, within?: number) => SteerNest | null;
    /** PC-FEEL egg raids, practice: whether its kind eats eggs by the egg-eaters table; null till the table is in (`practiceNest` fetches it). */
    practiceEatsEggs?: (id: string) => boolean | null;
    /** Where a brood's nest is now (world frame), or null: gone. */
    liveNestAt?: (broodId: string) => {x: number; z: number} | null;
    /** A raid the parent held off: its guard drives the steered hunter off, now. */
    liveNestDefended?: (broodId: string, hunterId: string) => void;
    /** Practice (PC-FEEL item 3): where an animal is drawn now (its prey's), or null: not drawn. */
    practicePreyAt?: (id: string) => {x: number; z: number; /** How high it is over its floor (m). */ up?: number} | null;
    /** Coordinator 70, 12-05: why its Hunt has no prey now ("Up a tree, out of reach: the limpkin"), or null. */
    practicePreyWhy?: (id: string) => string | null;
    /** Whether it can still get at that prey where it is now: null, or why not ("Up a tree, out of reach"). */
    practicePreyReach?: (id: string, preyId: string) => string | null;
    /**
     * Practice (PC-FEEL catch coherence, 12-05): its catch, dead for this practice only: the living one hidden, its body
     * laid where it fell, its meal the engine's (`meals.ts` mealPlan: `seconds` of eating); null: not drawn.
     */
    practiceCaught?: (preyId: string, hunterId: string) => {seconds: number; feed: {x: number; z: number; yaw: number}; /** A raptor's: it mantles over its kill first. */ mantle?: boolean} | null;
    /** Practice over: its catches back to their own lives, their bodies gone. */
    practiceCaughtClear?: () => void;
    /** BAR FEEDBACK (12-05): an animal's bar changes, from a HUD's own bars (`lib/ark-bar-feedback.ts`): a tag rises from it. */
    barTags?: (id: string, tags: import("@/lib/ark-bar-feedback").ArkBarTag[]) => void;
    /** PC-FEEL catch coherence: its hunter could not walk up to it: practice's carcass laid at the hunter's mouth where it stands. */
    practiceCarcassAtMouth?: (preyId: string, hunterId: string) => void;
    /** Practice: the camera's heading over the ground (the stick steers relative to it). */
    cameraYaw?: () => number;
    /**
     * Practice: the behaviour world an animal is in (the terrain the steering checks): the town island's own, in the
     * world frame round its centre, for a town animal; else the wild island's, once it is built.
     */
    practiceSampler?: (id?: string) => ArkPracticeWorld | null;
    /**
     * Lane CLIMB: a rider's host as the scene has it (a flea's cat): its trunk's surface at a spot now and where a rider at a
     * spot is drawn; `spot` its spot while it is on its host (null: off it, hopping about). Null: no host (not a rider).
     */
    practiceRide?: (id: string) => {host: RideHost; spot: RideSpot | null} | null;
    /** Lane SURFACES: any animal as a host (its trunk's surface as posed now): a flyer that comes down on its back rides it. */
    practiceHost?: (id: string) => RideHost | null;
    /**
     * Lane ARBOREAL: a tree-dweller's canopy range while the server's switch is on (Space up in a tree crosses to the next
     * tree on it: `canopy-range.ts` rangeCrossTo), else null.
     */
    practiceRange?: (id: string) => CanopyRange | null;
    /**
     * Lane SURFACES (the owner 2026-12-04: "forest stumps, buttress stumps and branches on the ground: solid as drawn"):
     * the record's logging as drawn now, which a steered animal's terrain follows (`ark-control/forest.ts` syncForest);
     * null: forestry off.
     */
    forestNow?: () => import("@/ark-control/forest").ForestNow | null;
    /**
     * Lane SURFACES (the owner, 2026-12-02: "animals are able to walk through each other e.g. bird through elephant"): the
     * island's other animals near a point as drawn now, each its body's capsule (`collide/bodies.ts` bodyShape at its drawn
     * size: a segment along its spine, its half width round it, from its feet to its height), world frame, all but the
     * steered one (`exceptId`). A steered animal never goes deeper into one (`movement.ts` MoveContext.bodies).
     */
    animalBodies?: (exceptId: string) => (x: number, z: number, reach: number) => import("@/ark-control/solids").Solid[];
    /**
     * Practice: each of the reader's own animals in the read and how the scene has it now: drawn one by one this frame
     * (else in its herd, past the render distance, before its first step, or with no place), on the town island, busy in a
     * scene, and its distance from the camera.
     */
    practiceRoster?: () => ArkPracticeState[];
    /** Practice: the `limit` animals not the reader's drawn nearest the camera (any owner: a local puppet nobody else sees). */
    practiceNearby?: (limit: number) => ArkPracticeState[];
    /** Practice: one animal's state now (the card's "Steer (practice)"), or null when it is not drawn one by one. */
    practiceState?: (id: string) => ArkPracticeState | null;
    /** WATCH: the camera director on or off (off: the camera stays where it is). Any touch stops it too. */
    watch?: (on: boolean) => void;
    /** GROWTH: a selection held until the town has joined (the archipelago's `?focus=` to the town): the idle Watch waits. */
    awaitSelection?: (on: boolean) => void;
    watching?: () => boolean;
    /** SEE-IT: a seen act's watch began on this animal (its card shown, the director held off), or ended (null). */
    seenWatch?: (id: string | null) => void;
    /** SEE-IT: Watch on, starting on this animal (a live log NOW line's tap): framed to its size, followed. False: not drawn. */
    watchAnimal?: (id: string) => boolean;
    /** Out on its encounter-hunting foray now, on the hunting read's clock (the live log's "is hunting"); null: not known. */
    huntingNow?: (id: string) => boolean | null;
    /**
     * Pin the weather and tide (sea level in m; wetness, snow, wind, storm 0–1; windDirection radians), or follow the
     * island clock with null. Any field left out keeps following the clock. `rain` (0–1, falling now): coats soak in it
     * (the animal-look pass) and animals shelter from it (liveliness); a pinned `wetness` without it means no rain.
     */
    setEnvironment: (environment: Partial<{seaLevel: number; wetness: number; snow: number; wind: number; storm: number; windDirection: number; cloud: number; /** Rain falling, 0–1 (animals shelter above 0.45). */ rain: number; fog: number; /** The rainbow after rain and the puddles, 0–1 (lane LOOK). */ rainbow: number; puddles: number}> | null) => void;
    /**
     * Sound on or off (liveliness wiring, `ark-audio.ts`). Call it only from the viewer's tap (the handler itself):
     * the audio is made there and nowhere else, so nothing sounds before a tap, on the web or in the apps.
     * False when the device has no WebAudio.
     */
    setSound: (on: boolean) => boolean;
    /** Whether sound is on now, whether it has been unlocked by a tap, and every recording heard in this visit (the Sounds panel). */
    sound: () => {on: boolean; unlocked: boolean; credits: Array<{text: string; page: string | null; license: string}>};
    /** Lane CALLS: the calls heard lately (shared ms, who, its kind, the call's type or `calm:<mood>`, metres from the camera) and the counts. */
    soundLog?: () => {
        counts: {calls: number; alarms: number; context: number};
        log: Array<{at: number; animalId: string; slug: string | null; name: string | null; type: string; distance: number; level: number; bed: number}>;
        /** Lane CALLS audibility: the listener and the animals in hearing last frame, the beds' level. */
        heard: {listener: {x: number; y: number; z: number; rightX: number; rightZ: number}; animals: Array<{id: string; speciesProfileId: string; kindSpeciesProfileId?: string | null; x: number; y: number; z: number; mood: string; slug?: string | null; plan?: string | null; hours?: number; visible?: boolean}>; bed: number; tier: string} | null;
    };
    setSoundVolume: (volume: number) => void;
    /** DIALOGUE-VOICES: a spoken conversation plays over the Ark: its calls and ambience sit under the voices. */
    setSoundUnderSpeech?: (under: boolean) => void;
    /** GROWTH: the Ark's sound as a stream for a "Share this moment" clip; null while sound has never been on. */
    soundStream?: () => MediaStream | null;
    /** UI CLICK SOUNDS (`ark-ui-sounds.ts`): a UI sound on the Ark's sound (false: off, or not made). Components use `uiSound`. */
    uiSound?: (name: import("@/lib/ark-ui-sound").UiSoundName) => boolean;
    /** GROWTH item 3: the renderer's canvas (the clip films it as presented). */
    canvas?: () => HTMLCanvasElement;
    /**
     * GROWTH (moments v2): the recorder's lens: a depth of field focused this far (m) with this aperture (0-1, photo mode's
     * own, `photo-post.ts`), or null for none. Medium and high tiers; ignored while photo mode is on.
     */
    filmFocus?: (focus: {distance: number; aperture: number} | null) => void;
    /** Pin the hour (0–24), or back to the island's shared clock with null. */
    /** Development: run the world's time this many times faster (a day-night recording); 1 for the clock. */
    setClockScale: (scale: number, atMs?: number) => void;
    setHours: (hours: number | null) => void;
    /**
     * Encounter hunting (`hunting.ts`, `voyage_hunting_v1`): the server's hunting read, or null. Under the encounter
     * mode every due, awake predator walks its forays from the shared position module; null (or the pool) is today's.
     */
    setHunting?: (hunting: ArkHunting | null) => void;
    /** LOCATION M5: player control's rests from the latest read (`player_rests`), handed over even when the animals are unchanged. */
    setPlayerRests?: (rests: readonly ArkPlayerRest[] | null) => void;
    /**
     * Realistic kills (lane ark-kills-real): the server's encounter meals to act in the live world (a meal row of the
     * event log, with its encounter), from its encounter step on the shared clock: the chase, the meal, the predator's
     * drink and rest, scavengers, traces. An empty list stops them.
     */
    setMeals?: (meals: Extract<ArkAct, {kind: "meal"}>[]) => void;
    /**
     * The record's matings (`mated` events: its two animals, its time on the shared clock), acted out in the live world:
     * the two walk to each other, court, nuzzle and lie together, then go back to their day. New ones are added.
     */
    /**
     * V1: meals from the event log as it is read, added to the live world's (`live-meals.ts` add): the hunting read's
     * set comes up to a refresh later, by when the held chase may have begun.
     */
    addMeals?: (meals: Extract<ArkAct, {kind: "meal"}>[]) => void;
    /**
     * V1 hook for E5 (hunt styles; NOT sent by the server yet): the animals the public read says are wounded, each
     * since when (epoch s). They limp as one that got away does (`live-escapes.ts`), until taken off the list.
     */
    setWounded?: (list: ReadonlyArray<{id: string; since: number}>) => void;
    addMatings?: (matings: Array<{key: string; a: string; b: string; t0: number}>) => void;
    /**
     * MATE-FINDING (AnimalDex decision 432): the record's trips to a far mate (`live/mate-lines.ts` journeysOf), acted from
     * the old home to the new one (`live-journeys.ts`); and (WILD-SURVIVE-2, decision 691) the engine's `journey` moves.
     */
    addJourneys?: (journeys: Array<import("@/ark-scene/live/mate-lines").Journey>) => void;
    /**
     * MATE-FINDING: how far (m) from an animal's home the nearest of its kind it could mate with lives (same island, wild,
     * grown, the other drawn sex when both have one); null: none drawn, or not in the scene.
     */
    mateNearest?: (id: string) => number | null;
    /**
     * A mating line's tap: `a` chosen (its card), and while the two's mating is acted the view frames both of them and
     * follows them; once it is over, `a` alone, as `select`.
     */
    selectPair?: (a: string, b: string, kin?: boolean) => void;
    /**
     * 3.3 fix (breeding taps): `kin` (a newborn and its mother) frames the two while they are within a few of the
     * mother's lengths of each other, mating or not. `showClutch`: a laid line's tap draws the clutch (the record's egg
     * count) beside the mother (the drawn female of `parents`, else the first) for a while.
     */
    showClutch?: (key: string, parents: string[], eggs: number | null) => void;
    /** The animal selected and the one followed now (null: none), for the log's waits on a tap. */
    selection?: () => {selected: string | null; followed: string | null};
    /**
     * 3.3 fix (log): the record's deaths (`death_old`, `starved`, `swatted` events: the animal, its time on the shared clock). Its
     * body lies where its schedule had it at that time, on its side, for a while (`live-deaths.ts`). Keyed `death:<id>`.
     */
    addDeaths?: (deaths: Array<{key: string; animal: ArkEventAnimal; t0: number; /** p5 (humans): where the server judged it died. */ at?: {x: number; z: number} | null; /** V1: why (the dying act's look only). */ cause?: "old" | "starved" | "swatted" | "wounds" | null}>) => void;
    /** 3.3 fix (log): a death line's tap: the camera to where it died. False when the scene does not know the death. */
    focusDeath?: (key: string) => boolean;
    /**
     * The record's live births (`birth` events that are not hatchings: a litter's parents, its young, its time on the
     * shared clock), acted out in the live world: the mother settles, the young are born, licked and suckle.
     */
    addBirths?: (births: Array<{key: string; parents: string[]; young: string[]; t0: number}>) => void;
    /**
     * 3.3 batch (C): the record's hatchings (`birth` events with `from_egg`: the hatchlings, their parents, the time):
     * a mouth-carrying species acts it out (`mouth-carry.ts`: a crocodile's hatchlings carried to the water at her jaw,
     * a mouthbrooder's fry at its mouth), and the hatchlings keep to their recorded mother (`young-care.ts`); 3.3 batch
     * (B): the kinds whose young leave a tree hole by jumping act it from that time (`duckling-drop.ts`).
     */
    addHatchings?: (hatchings: Array<{key: string; parents: string[]; young: string[]; t0: number; /** ARK-MATING-SHOWN: the hatching's act start (s), held as a birth's (`ark-act-hold.ts`). */ held?: number}>) => void;
    /** ARK-MATING-SHOWN: the record's layings (`laid` rows): she lays where she is seen, the clutch stays until it hatches (`live-clutches.ts`). */
    addLayings?: (layings: Array<{key: string; parents: string[]; eggs: number | null; t0: number; hatchAt: number}>) => void;
    /**
     * BROODS (AnimalDex docs/ark/broods.md 7): the engine's public brood read, decoded (`src/lib/ark-broods.ts`): the
     * scene draws each brood's eggs, young and losses from it. Never called, or given a read that says `on: false`:
     * nothing of the broods is loaded and the scene is as it was.
     */
    setBroods?: (read: import("@/lib/ark-broods").ArkBroodsRead) => void;
    /** BROODS: recruits of a brood (a `birth` with `recruit: true`): they take over from its stand-ins; their lineage is kept. */
    noteRecruits?: (list: Array<{brood: string; young: string[]; parents: string[]}>) => void;
    /** BROODS: raids a parent held off (an `escaped` with a `brood`): the hunter comes, the parent drives it off, it leaves. */
    noteHeldOff?: (list: import("@/ark-scene/live/brood-lines").ArkBroodHeldOff[]) => void;
    /**
     * The record's escapes (`escaped` events, AnimalDex decision 373: the prey that got away, the predator, the time on
     * the shared clock, and the encounter's geometry as the server wrote it), acted out in the live world: the chase
     * that ends in a miss, then the prey's limp for a while (`live-escapes.ts`).
     */
    addEscapes?: (escapes: Array<{key: string; prey: string; predator: string; t0: number; encounter?: unknown}>) => void;
    /** WOUNDED STRIKE (lane STRUGGLE): `wounded` records with a strike, acted from their step (`wounded-strike.ts`). */
    addWoundedStrikes?: (strikes: import("@/ark-scene/wounded-strike").WoundedStrike[]) => void;
    /** COURTSHIP and CONTESTS (lane STRUGGLE): the record's `courting` and `contest` rows, acted (`live-courts.ts`). */
    addCourts?: (courts: import("@/ark-scene/live/court-lines").CourtRecord[]) => void;
    addContests?: (contests: import("@/ark-scene/live/court-lines").ContestRecord[]) => void;
    /** BLOOD MEALS: the record's bites to act (`live-bites.ts`). */
    addBites?: (bites: import("@/ark-scene/live/bite-lines").BiteRecord[]) => void;
    /** SWATTED (ANIMATIONS' `swatted` records): a bite ended by its host's blow, or an approach cut short; then her fall. */
    addSwats?: (swats: import("@/ark-scene/live/bite-lines").SwatRecord[]) => void;
    /** The record's `courting` rows' times (world s): with one in the last Ark day, the scene's own courtships give way. */
    setCourtTimes?: (times: number[]) => void;
    /** CARCASSES (lane STRUGGLE): the engine's lying dead (`voyage_carcasses_v1`), each at its home at its decay stage; null: none. */
    setCarcasses?: (read: import("@/lib/ark-carcasses").ArkCarcasses | null) => void;
    /** SIG-EVENTS: saved signature moves; each animal plays its recipe in its fitting slots from `from` to `to` (epoch s). */
    addSignatureCues?: (cues: Array<{animalId: string; recipe: string; from: number; to: number}>) => void;
    /**
     * The kinds asleep through their dormant season now (the server's `voyage_dormant_v1`: species ids; AnimalDex
     * decision 370): their animals are in their dens, out of sight, and their cards say sleeping. An empty list ends it.
     */
    setDormant?: (kinds: string[]) => void;
    /**
     * INJURIES (lane INJURIES): the animals aboard with an open injury (`/api/ark/injured`'s `injured`, raw: `voyage_injured_v1`'s rows
     * `{animal_id, region, perm, pace}`): one hurt in a leg, a wing, a fin or a tail moves with a limp by its `pace` (`injury-limp.ts`).
     * An empty list ends every limp.
     */
    setInjured?: (raw: unknown) => void;
    /**
     * Vegetation (AnimalDex decision 417 (1)): the record's grass and browse by island and zone (`/api/ark/vegetation`:
     * the server's levels, or null while off): the grass thins where it is overgrazed (`grass-grazed.ts`).
     */
    setVegetation?: (raw: unknown, words?: Partial<Record<GrassKey, string | null>> | null) => void;
    /** The grass where an animal of this zone lives ("wild" or "town"), in the card's words; null while vegetation is off. */
    grassAt?: (zone: string, island?: string | null) => string | null;
    /**
     * The environment layer (lanes ark-env-scene and ark-env-scene2, behind the app switch `ark_environment`; `env/scene.ts`,
     * a lazy chunk loaded on the first call): the record's vegetation read, raw (`/api/ark/vegetation`'s `vegetation`): each
     * wild zone's drought (`drought`, `droughtUntil`: straw grass, cracked ground, shrunk pools, dust, no rain, the rains'
     * front and the green flush), wildfire (`fire`, `burnt`, `flushUntil`: the flame front, sparks, smoke, the scar, the
     * flush, the animals ahead of it running), crop (`mast`, `mastType`, `mastPhase`, `mastUntil`: a mast year's nuts, a
     * forest's flowering then fruit, a desert's superbloom then seed heads) and emergence (`emergence`, `emergenceUntil`:
     * alates rising from the mounds, mayflies over the water, birds hawking them). Never called with the switch off: the
     * scene is then exactly as before. `pin.arkDay` (development): the Ark day the looks are drawn at, instead of the shared
     * clock's. Resolves once drawn.
     */
    setEnvLevels?: (raw: unknown, pin?: {arkDay?: number | null} | null) => Promise<void>;
    /** The environment layer: a page of the record's rows (raw), so the rains' front, a crop's litter and a swarm's nights go on after the read lets them go. */
    envRows?: (raw: unknown) => Promise<void>;
    /** p5 (humans): the record's forestry (`/api/ark/forestry`: `{fromDay, v}`, or null when off). */
    setForestry?: (record: {fromDay?: unknown; v?: unknown} | null) => void;
    /** Carers (decision 418): the server's carers (`/api/ark/carers`: `{v, keepers, farmers, homes}`, or null when off). */
    setCarers?: (record: {v?: unknown} | null) => void;
    /** Carers (decision 418): whether the carers are drawn (the server's switch, or `?carers=1`): the card's carer line follows it. */
    carersOn?: () => boolean;
    /** p5 (humans): the town's couples and children (`/api/ark/human-bonds`: the server's rows, decoded by the scene). */
    setHumanBonds?: (raw: unknown) => void;
    /** The newest real hunt or meal under way on the island (the page's marker), or null. */
    liveHunt?: () => ArkLiveHunt | null;
    /**
     * The animal-look pass on or off (off: every animal exactly as before). `islandMs` pins the island time its
     * swims are timed by (who is wet from a swim), or follows the clock again with null.
     */
    setAnimalLook: (on: boolean, pin?: {islandMs?: number | null}) => void;
    /**
     * Act out what the server says happened ("while you were away"): each act
     * in turn, at speed, from the Ark as it is now (who arrived is held back
     * until its act, who was eaten or died stands in until then). Never
     * decides anything: the acts come from the event log.
     */
    play: (acts: ArkAct[], callbacks?: {onAct?: (index: number) => void}) => ArkReplayRun;
    /**
     * V2 replay: the live layers' acts under way, with their times in seconds after each act's `t0` (the layers' own
     * `debug()`): a shot reads when a chase ends, when a pair meets, to place its cuts. Never decides anything.
     */
    liveActs?: () => ArkLiveActs;
    /**
     * GROWTH v4: the wild play bouts and contests the schedule draws between two world times (epoch s): each pair's
     * meeting once (its first side's, `pairMeetingsAt`: both sides built, their way clear, awake), with how many of the
     * roster are on their schedules yet (the scan waits until that settles). Pure functions of the shared clock: a past
     * meeting is acted again when the clock is pinned to it. Never decides anything.
     */
    pairBouts?: (from: number, to: number) => {bouts: ArkPairBout[]; wired: number; entries: number; /** The town's animals on their schedules too (it joins after the wild island). */ town: boolean};
    /**
     * V2 replay: the view an act is clear from (the scene's own replay's rule): the polar that sees `focus` over the
     * hills and the bearing nearest `azimuth` with the fewest tree trunks between the camera and `places` (the bearing
     * asked for, when nothing is in the way).
     */
    clearView?: (focus: {x: number; y: number; z: number}, distance: number, polar: number, azimuth: number, places?: Array<{x: number; y: number; z: number}>) => {polar: number; azimuth: number};
    /**
     * V2 replay: let go of every act the live layers hold (before a replay and after it): their animals are their own
     * again, the stand-ins are dropped, and a cast animal a stand-in hid is shown again. The live page's log feeds the
     * layers again as it reads.
     */
    clearLiveActs?: () => void;
    /** V2 replay: the recorder's exposure, as a gain on the Ark's own (1). The world, its hour and its animals are untouched. */
    setExposure?: (gain: number, fill?: number) => void;
    /**
     * V2 replay: how many of `points` (the cast's bodies; `slack`, the last metres of a line that are the body's own) a
     * view of `target` cannot see, by the ground and by what is drawn solid, leaving out the trees and leaves a shot's
     * cone dissolves (`near-fade.ts`). One more than the points: no place for the camera. `fresh`: gather the world again.
     * `view.placed`: the eye's place was asked about already (for another target: low in a bush with one animal, it looks at another from there).
     * `leaves`: count those trees and leaves too (a view with nothing at all between is the better one).
     */
    sightOf?: (target: {x: number; y: number; z: number}, view: {distance: number; polar: number; azimuth: number; placed?: boolean}, points: Array<{x: number; y: number; z: number; slack: number}>, fresh?: boolean, cut?: number, leaves?: boolean) => number;
    /**
     * V2 replay (SEE-IT v6, coordinator 70: "the camera passing behind the white rock"): how much higher (radians off
     * the view's polar) the eye must stand to be clear of every rock, trunk, crown and wall the camera's body knows,
     * with a margin round it so it rises before it reaches one; 0 when it is clear.
     */
    eyeLift?: (target: {x: number; y: number; z: number}, view: {distance: number; polar: number; azimuth: number}) => number;
    /**
     * V2 replay: the camera's near plane pushed out to `metres` (a cutaway: what stands in the first part of the way to
     * a shot's subject is not drawn, whatever it is), or null: the scene's own. `sightOf`'s `cut` is the same distance:
     * its lines begin there. `closest`: the nearest the shot asks to stand (the camera's least distance follows it).
     * `lowest` (TOWN-FILM): the largest polar it may look at (a town film looks along the ground, the houses behind its
     * animal), its target then left where it is put; absent: the page's own limits.
     */
    setNearCut?: (metres: number | null, closest?: number | null, lowest?: number | null) => void;
    /**
     * GROWTH (coordinator 70, 12-05: "never film through walls"): the town's indoor cutaway (PC-FEEL item 1, `materials.ts`
     * TOWN_CUT) on the animal a replay films, as on a steered one: the walls and roof between the camera and it, in one of
     * the town's rooms, are not drawn on this screen. null: off (the steered animal's own cut goes on as before).
     */
    setWatchedCut?: (id: string | null) => void;
    /**
     * GROWTH (coordinator 70, 12-05: "make the poster and opening frame the moment the tiger is VISIBLE"): of these points
     * (a filmed animal's body; `slack`, the metres in front of each that are its own), the share the last frame drawn
     * did not show: off the picture, or with something drawn nearer the camera (the plants, a trunk; not the leaves the
     * cone dissolved). From the photo pass's kept depth (a clip's `filmFocus`); null without it.
     */
    drawnHidden?: (points: Array<{x: number; y: number; z: number; slack: number}>) => number | null;
    /** TOWN-FILM: a film's start, its cut or a jump on its timeline: this animal is drawn where its pose has it at once, not walked there, and on its rig at once. */
    cutTo?: (id: string) => void;
    /** TOWN-FILM: whether this animal is there to be seen: its own model and its rig are in (or its kind has none). A film begins then. */
    modelIn?: (id: string) => boolean;
    /** TOWN-FILM: how far this animal would have to tip forward over its feet (rad) for its mouth to come to the ground in the clip these names play on its rig; null: its rig is not in (yet). */
    mouthTip?: (id: string, clips: readonly string[]) => number | null;
    /** TOWN-FILM: where the light comes from now (the sun, by night the moon; degrees, in the scene's frame), and how much night it is (0 to 1). */
    lightFrom?: () => {elevation: number; azimuth: number; night: number};
    /** V2 replay: the trees and leaf cards dissolve inside a cone round the view's axis (`tan`: its half angle's tangent) as far as `end` metres from the camera; null: none. */
    setNearCone?: (cone: {tan: number; end: number} | null) => void;
    /** HUNTER-CAMERA: a film's own lens (degrees, top to bottom: a small number brings what is far off near); null: the scene's. `lens`: the one it has now. */
    setLens?: (degrees: number | null) => void;
    lens?: () => number;
    /** V2 replay: the ground's standing plants (ferns, saplings, crops) drawn smaller round these spots, to nothing within `r` of one; null: as the Ark is. */
    setGroundClear?: (spots: Array<{x: number; z: number; r: number}> | null) => void;
    /**
     * STORY-DIRECTOR (owner 2026-12-19, "the swan is running backwards"): a film's camera is not there for the animals: none
     * watches it, comes to look or backs off from it (the back-off is a deliberate step backwards). Off: as the Ark is.
     */
    setCameraUnseen?: (unseen: boolean) => void;
    /** V2 replay: whether the scene is flying its own camera now (a replay's flight to its act). */
    flying?: () => boolean;
    /** V2 replay (the probes): what the last `sightOf` line met first. */
    sightMet?: () => string;
    /** V2 replay: hand the scene a cast (stand-ins and pins, `replay/cast.ts`), or null to take it away; the roster is laid out again. */
    setCast?: (cast: ArkCastLayer | null) => void;
    /** Place a replay's departed animals off the main thread ahead of `play` (runtime lane). */
    prepareReplay?: (acts: ArkAct[]) => Promise<void>;
    /** The visual CI: forget the reactive layer's and the rigs' state carried from earlier frames. */
    resetTransients?: () => void;
    stats: () => ArkSceneStats;
    // The recorder's camera (`?record=1`, src/ark-scene/director.ts); harmless elsewhere.
    /** The camera's view now. */
    view: () => ArkCameraView;
    /** The whole world in view, as the page opens on it. */
    homeView: () => ArkCameraView;
    /** Put the camera exactly there now (any flight is dropped). */
    setView: (view: ArkCameraView) => void;
    /** Where an animal (or a replay's stand-in) is now; null when it is not in the scene. */
    locate: (id: string) => ArkLocated | null;
    /**
     * Lane ark-relation-lines: what the page's relation lines need of the view. `relationView`: the label layer they draw
     * in (over the world, under the page) and the view's size and the band covering its foot; `screenOf`: a world point
     * on screen (px in that layer; `front` false when it is behind the camera); `lifeOf`: an animal's stage and sex as
     * drawn (an arrival is grown; null: not in the scene).
     */
    relationView?: () => {layer: HTMLElement; width: number; height: number; inset: number};
    screenOf?: (x: number, y: number, z: number, out: {x: number; y: number; front: boolean}) => {x: number; y: number; front: boolean};
    lifeOf?: (id: string) => {adult: boolean; sex: "male" | "female" | null} | null;
    /** Lane ark-relation-lines: the clutches drawn now (the props' nest sites with eggs in): species, place, the parent sitting it. */
    eggSites?: () => Array<{key: string; speciesId: string; x: number; y: number; z: number; sitter: string | null}>;
    /** ARK-MATING-SHOWN: its drawn sex (the engine records none; the scene's look), or null: neither or not aboard. */
    sexOf?: (id: string) => "male" | "female" | null;
    /** What an animal is doing now (the state its animation, tap card and follow mode share); null when it is not in the scene. */
    behaviour: (id: string) => ArkBehaviourState | null;
    /** How an animal is resting now (`sleep.ts` restStatus); null up and about, or not in the scene. */
    rest: (id: string) => ArkRestStatus | null;
    /**
     * Decision 240: what an animal is doing now and its next goal (its behaviour schedule's, the same for every viewer),
     * its short log (the server's record of it and its last slots) and its bars (fed, health, life left when known);
     * null when it is not in the scene.
     */
    animalStatus?: (id: string) => ArkAnimalStatus | null;
    /**
     * Lane SURFACES: its activity as the engine reads it (its stored one, else its kind's positions atlas sheet's; the town's
     * from the wild sheet), for its energy where the scene has none (practice: `lib/ark-day-energy.ts`). Null until known.
     */
    animalActivity?: (id: string) => string | null;
    /** Behaviour flows (pilot): the reader's `ark.flow` words for the card's flow lines (null: English). */
    setFlowWords?: (words: Record<string, string> | null) => void;
    /** The reader's `ark.steer` words for the steering HUD and the steered cards (null: English). */
    setSteerWords?: (words: unknown) => void;
    /**
     * Lane `ark-sd-align`: an animal's day in the Ark against its kind's System Dynamics (`rhythm-status.ts`): its last
     * 24 hours' line, its share of each SD mode's kind, its tempo, its "in rhythm" score and why it is off. Worked out a
     * little a call (about `budgetMs`): "pending" until it is whole; null when it is not in the scene, off its schedule,
     * or its kind has no System Dynamics. `stepFeeds`: the server's `step_feeds` switch, when the page knows it.
     */
    animalRhythm?: (id: string, options?: {budgetMs?: number; stepFeeds?: boolean}) => ArkRhythmStatus | "pending" | null;
    /** Record lines for animals' logs, from the server (the page's life story, the live log's events): never made up. */
    noteRecord?: (notes: readonly ArkRecordNote[]) => void;
    /** Decision 434: whether a kind lives on dung (its stored microhabitats): the card's Eats line says "dung". */
    eatsDung?: (slug: string, zone: ArkZone) => boolean;
    /**
     * Lane ark-its-day: an animal's day over a window (epoch ms, at most a day long, at most a week back, clamped): what
     * it did as the card would have said it at every moment (the same schedule and status function), and its record
     * lines in the window. Worked out a little a frame; `onProgress` as it goes; null when it is not in the scene, off
     * the schedule, or `signal` aborts.
     */
    animalDay?: (id: string, from: number, to: number, options?: {signal?: AbortSignal; onProgress?: (day: ArkAnimalDay) => void}) => Promise<ArkAnimalDay | null>;
    /**
     * The live log's moments from the behaviour schedule (`animal-status.ts` pickMoment): at most one per window of the
     * shared clock, from `after` (the last window the caller has) to the last window done; the same for every viewer.
     */
    happening?: (after: number | null) => {window: number; moments: ArkHappening[]};
    /** What the local reactive layer has an animal doing this frame (its action, head look, offset, alarm); null outside its budget. */
    reactive: (id: string) => ArkReactiveSnapshot | null;
    /** The reactive layer's cost and counts on the last frame (for the perf report and the audit lane). */
    reactiveStats: () => ArkReactiveStats;
    /**
     * The live log's "seen" lines (`lib/ark-live-log.ts`): the visible animals near the camera running one of the
     * logged recipes now (courtship, contests, catches, nest building), and the alarm calls they made in the last
     * few seconds. Visual only (the shared layers, the same for every viewer); empty while motion is reduced.
     */
    seen: () => ArkSeenNow;
    /** The ground's height at a point (never below the sea). */
    heightAt: (x: number, z: number) => number;
    /** What a view is kept over there: the ground, or the water that stands on it; `under`: the ground alone (a lake's bed, the sea's floor). */
    viewFloor?: (x: number, z: number, under?: boolean) => number;
    /** Ask for these species' models, near and far (resolves once asked; `loading` says when they are in). */
    preload: (slugs: string[]) => Promise<void>;
    /** True while any model is still loading. */
    loading: () => boolean;
    /**
     * A selection's flight being held until the animal can be seen (`index.ts` `arrive`): of the things it waits for,
     * how many are in; null when no flight is held. The embed's loading card stays up meanwhile (`lib/ark-loading.ts`).
     */
    flightHeld?: () => {steps: number; done: number} | null;
    /** Keep an animal out of sight until `arrive` (the recorder's new arrival); `entrance`: for its own way in (`arrival-entrance.ts`), however late its entry or its day comes in. */
    hold: (id: string, entrance?: boolean) => void;
    /** A held animal comes aboard now, with the entrance it has in a replay. */
    arrive: (id: string, entrance?: boolean, told?: (state: "started" | "plain" | "none") => void, name?: string | null) => void;
    /**
     * Hearts are lives (behind the server's `ark_hearts`): an animal back from recovering (its `revived` event) walks
     * out of its den, burrow or roost at its home spot, from the first frame it is aboard. Optional: an older scene
     * shows it simply there.
     */
    revive?: (id: string) => void;
    /** The reader's own animals' hearts (0..3 by animal id), for the bars' hearts row; null: none shown (hearts off). */
    setHearts?: (hearts: Record<string, number> | null) => void;
    /**
     * A cross-layer moment (`moments.ts`: a seabird's dive, a whale surfacing,
     * an owl's swoop, a primate dropping to the ground), cosmetic only, by
     * this animal or the first that can: returns who acts it out, or null.
     */
    moment: (kind: ArkMomentKind, id?: string | null) => string | null;
    /** Open the ground's cutaway (true), close it (false), or (null) open it when an underground animal is looked at. */
    setCutaway: (open: boolean | null) => void;
    dispose: () => void;
};

/** A moment the schedule has an animal starting now, for the live log: who, what, and a group's size. */
export type ArkHappening = {id: string; kind: ScheduleMomentKind; /** What it set about (`ark.activity`). */ activity: ArkActivityKey; animalId: string; name: string; speciesId: string; zone: ArkZone; count: number; /** Epoch seconds. */ at: number; /** Its species' own sentence for the recipe it starts (`live/signature-lines.ts`), when it has one. */ line?: string};

/** One animal's reactive state, as the page and the audit lane read it (`reactive.ts` ReactiveOut). */
export type ArkReactiveSnapshot = {action: string; headYaw: number; headPitch: number; headWeight: number; dx: number; dz: number; bodyYaw: number; crouch: number; called: boolean; alarmed: number; looking: string | null};
export type ArkReactiveStats = {tier: string; agents: number; inputs: number; perceptions: number; sightChecks: number; alarms: number; ms: number};

/** `ArkSceneHandle.liveActs`: each live layer's acts as its `debug()` says them (times in seconds after the act's `t0`). */
/** GROWTH v4: a wild pair's play bout or contest as the schedule draws it (`pairBouts`). */
export type ArkPairBout = {id: string; other: string; recipe: string; activity: "playing" | "sparring"; t0: number; t1: number};

export type ArkLiveActs = {
    meals: Array<{key: string; t0: number; catchAt: number; feedTo: number; carcassEnd: number; carcass: {x: number; z: number} | null; style: string; subdue?: {method: string; to: number; blood: boolean} | null}>;
    matings: Array<{key: string; t0: number; phase: string; meet?: number; courted?: number; mounted?: number; end?: number; contestEnd?: number; rival?: string; /** V1: `far`: he started nearer than his day had him; `housed`: acted in their enclosure; `brought`: he was brought beside her (two enclosures). ARK-MATING-SHOWN: `far` now walks the whole way; `free`: a small animal off any day went to her surface. */ how?: "far" | "housed" | "brought" | "free"; /** REAL-REPRODUCTION: acted its kind's own way (a spawning, amplexus, a seahorse pair), and when its telling part runs (s). */ repro?: string; telling?: [number, number]}>;
    births: Array<{key: string; t0: number; mother: string | null; end: number | null; phase: string; /** V1: how it is acted (`live-births.ts` BirthStyle), by when every shown young can be seen (s after `t0`), and whether it is in its mother's tank, cage or room (`housed`). */ style?: string; seenBy?: number; housed?: boolean}>;
    escapes: Array<{key: string; t0: number; phase: string; missAt: number | null; seconds: number | null}>;
    deaths: Array<{key: string; id: string; t0: number; spot: {x: number; z: number; base: number; yaw: number} | null; drawn: boolean}>;
    /** GROWTH v3: the record's courtships and contests being acted (`live-courts.ts`): when (`at`), how long once planned, when the walk in ends. */
    courts?: Array<{key: string; kind: string; at: number; seconds: number | null; walked: number | null; ids: string[]; final: boolean; over: boolean}>;
    /** BLOOD MEALS (`live-bites.ts`): the bites being acted: from `t0`, when she lands, ends probing, is fed, and the whole (s), once planned. */
    bites?: Array<{key: string; t0: number; mosquito: string; host: string; seconds: number | null; landed: number | null; probed: number | null; fed: number | null; over: boolean; swatKey?: string | null; swatAt?: number | null}>;
    /** ARK-MATING-SHOWN: the layings (when each began, laid yet, the mother) and the clutches drawn, each where it is. */
    clutches?: {layings: Array<{key: string; start: number | null; laid: boolean; mother: string | null}>; kept: Array<{key: string; at: {x: number; y: number; z: number; size: number} | null}>};
};

/** A pet's own coat colours (`ArkAnimal.coat`): its main colour, a second (patches) or null, the white share 0-1. */
export type ArkCoat = {base: string; second: string | null; white: number};

/** Lane LOOK photo mode's settings: everything local to this viewer's picture (never the shared world). */
export type ArkPhotoSettings = {
    /** `photo-filters.ts` id. */
    filter: string;
    /** Exposure in stops (-2 … +2). */
    stops: number;
    /** The hour shown (0-24), or null for the world's own. */
    hours: number | null;
    /** The depth of field's strength (0 none … 1). */
    aperture: number;
    /** The lens, in full-frame millimetres (16-200). */
    lensMm: number;
    /** The picture turned about the view, in degrees (-30 … 30). */
    roll: number;
};

export type ArkPhotoSubject = {id: string; name: string; slug: string | null};

export type ArkPhotoApi = {
    enter: () => void;
    exit: () => void;
    active: () => boolean;
    set: (settings: Partial<ArkPhotoSettings>) => void;
    settings: () => ArkPhotoSettings;
    /** The animal under a screen point becomes the subject (the focus, and the view's centre); null clears it. */
    pick: (clientX: number, clientY: number) => ArkPhotoSubject | null;
    subject: () => ArkPhotoSubject | null;
    /** Told when a tap picks (or clears) the subject. */
    listen: (listener: ((subject: ArkPhotoSubject | null) => void) | null) => void;
    /** The camera down at the subject's eye height (or the view's centre's), a little way off. */
    animalEye: () => void;
    /** Moves the view: metres right, up and forward of where it looks (a free-fly step). */
    fly: (right: number, up: number, forward: number) => void;
    /** The tier draws a depth of field. */
    depthOfField: () => boolean;
    /** The photo, drawn once at up to `scale` times the screen's pixels and cut to `aspect` (width / height; null: as is). */
    capture: (options: {aspect: number | null; scale: number}) => HTMLCanvasElement;
};

/** HOTSPOT-STAGING: a hotspot in use, as `ArkSceneHandle.hotspots` lists it. */
export type ArkHotspotNow = {id: string; type: "water" | "fruit" | "nectar" | "roost" | "lek"; x: number; z: number; members: number; near: string[]; inHours: boolean; inHoursIn: number};
/** HOTSPOT-STAGING: what `ArkSceneHandle.stageHotspot` staged: the shot (`hotspots/scene-hotspots.ts`), when, who acts what, for how long (s). */
export type ArkHotspotStaged = import("@/ark-scene/hotspots/scene-hotspots").HotspotShot & {atMs: number; staged: Array<{id: string; beat: import("@/ark-scene/hotspot-beats").HotspotBeatKind}>; seconds: number};
