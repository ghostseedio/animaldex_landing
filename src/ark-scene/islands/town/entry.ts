/**
 * The town island's own page (docs/ark/town-island.md): the island alone under the Ark's sky and light, for the
 * stills, the flythrough, the visual check and the per-tier measurements (`scripts/ark-town.mts`). The islands lane
 * mounts the town in the Ark's page through `islands/index.ts` `loadIsland`; this page is the town's workbench.
 *
 *   ?quality=high|medium|low   the tier (Part B's render distance and the town's own shares)
 *   ?hours=17                  the island clock's hour (pinned); ?day=<n> the day
 *   ?sky=0                     without the photographed day sky (the visual check: nothing loads after mount)
 *   ?wet=0..1&rain=0..1        the weather (lane GA: wet streets, puddles, ripples); `__arkTown.weather(wet, rain)`
 *   ?zoo=a,b                   ZOO-GRAPHICS: those enclosures open as well as the launch set (a new home, a safari area)
 *   ?homes=all                 every household's pet site drawn with all its displays (gfx (props): the gardens' frames)
 *   ?humans=112                p5 (humans): that many people (a fixture: the live record's count of human captures
 *                              aboard), on their day by the pinned clock; `?boat=1` a speedboat with its helm's driver
 *                              off the beach (the open sea's boats are the world's, not this page's)
 */

import {spreadPt} from "@/ark-scene/islands/town/spread";
import {ACESFilmicToneMapping, Fog, PCFSoftShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer} from "three";
import {ArkLighting} from "@/ark-scene/lighting";
import {gpuPort} from "@/ark-scene/gpu/ports";
import {ArkPost} from "@/ark-scene/post";
import {ARK_ENV, ARK_TIME} from "@/ark-scene/glsl";
import {ARK_GROUND_TEXTURES} from "@/ark-scene/ground-textures";
import {TOWN_TEXTURES} from "@/ark-scene/islands/town/render/textures";
import {buildTownIsland, TOWN_TIERS, type TownTier} from "@/ark-scene/islands/town/render/index";
import {buildZooHouses} from "@/ark-scene/islands/town/render/zoo-houses";
import {launchEnclosures, zooLayout} from "@/ark-scene/islands/town/areas";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {townChunkDistance, TOWN_CHUNK_COUNT} from "@/ark-scene/islands/town/chunks";
import {local} from "@/ark-scene/islands/town/geom";
import {townHeight} from "@/ark-scene/islands/town/ground";
import type {TownClock} from "@/ark-scene/islands/town/people";
import {loadVehicles} from "@/ark-scene/islands/town/render/vehicles";
import {buildPetHomes} from "@/ark-scene/islands/town/render/pet-homes";
import {homeSites} from "@/ark-scene/islands/town/tanks";
import {townHouseholds} from "@/ark-scene/islands/town/areas";
import {humanLook} from "@/ark-scene/humans/figures";
import {PeopleFigures} from "@/ark-scene/humans/people-figures"; // p6 (people)
import {BeachProps} from "@/ark-scene/humans/beach-props";
import {helmSeat, TownHumans, type HumanRoomHost} from "@/ark-scene/humans/town-humans";
import {humanRoomHost} from "@/ark-scene/humans/home-rooms-host"; // humans visible
import {HumanTVs} from "@/ark-scene/humans/tvs"; // humans visible
import {towerApartments} from "@/ark-scene/islands/town/home-rooms"; // humans visible
import {roadHeight} from "@/ark-scene/islands/town/render/vehicles";
import {speedboatGeometry} from "@/ark-scene/ocean-traffic-render";
import {propMaterial} from "@/ark-scene/islands/town/render/instanced";
import {floatingMaterial} from "@/ark-scene/islands/town/render/boats";
import {Mesh} from "three";

/** Part B's render distance and hysteresis per tier (`streaming/tiers.ts`); the map view from 150 m. */
const STREAM = {high: {distance: 960, hysteresis: 40}, medium: {distance: 640, hysteresis: 32}, low: {distance: 440, hysteresis: 26}} as const;

type Shot = {id: string; eye: [number, number, number]; target: [number, number, number]; hours: number; fov?: number; day?: number; /** The weather (lane GA): ground wetness and rain, 0–1. */ wet?: number; rain?: number};

function shots(): Shot[] {
    const plan = townPlan();
    const slot = (id: string) => plan.zoo.slots.find((s) => s.id === id)!;
    const penguins = slot("penguin_seal_pools-1").at;
    const savanna = slot("savanna_paddocks-1").at;
    const aviary = slot("aviaries-1").at;
    const sq = plan.square;
    const pFront = local(penguins, 3, penguins.d / 2 + 3.2);
    const aFront = local(aviary, -10, aviary.d / 2 + 7);
    const farm = plan.farms.find((f) => f.id === "farmstead-0")!.at;
    const cats = slot("big_cats-1").at;
    const cFront = local(cats, 4, cats.d / 2 + 9);
    const aClose = local(aviary, 2, aviary.d / 2 + 6);
    return [
        {id: "island_far", eye: [70, 230, 470], target: [0, 0, -15], hours: 11},
        {id: "old_town", eye: [-6, 34, 92], target: [-18, 4, 2], hours: 10.5},
        {id: "high_street", eye: [-58, 6.5, 33], target: [-10, 4.5, 26], hours: 12},
        {id: "canal", eye: [9.5, 5, 82], target: [5, 2.5, 18], hours: 16},
        {id: "homes", eye: [155, 42, 125], target: [92, 2, 22], hours: 9.5},
        {id: "gardens", eye: [104, 13, -22], target: [86, 2, -40], hours: 14},
        {id: "farmland", eye: [150, 62, -70], target: [40, 6, -150], hours: 15},
        {id: "farm_close", eye: [farm.x + 22, 28, farm.z + 40], target: [farm.x, 3, farm.z], hours: 8.5},
        {id: "zoo", eye: [-40, 95, 70], target: [-125, 0, -60], hours: 11.5},
        {id: "zoo_savanna", eye: [savanna.x + 6, 14, savanna.z + 40], target: [savanna.x - 10, 2, savanna.z - 4], hours: 13},
        {id: "zoo_penguins", eye: [pFront.x, 5.5, pFront.z], target: [penguins.x, 2.4, penguins.z], hours: 11},
        {id: "zoo_aviary", eye: [aFront.x, 19, aFront.z], target: [aviary.x + 6, 1.5, aviary.z - 3], hours: 9},
        {id: "harbour", eye: [26, 32, 215], target: [14, 2, 128], hours: 17.5},
        {id: "square_market", eye: [sq.x + 26, 16, sq.z + 30], target: [sq.x, 3, sq.z], hours: 10, day: 20408},
        {id: "town_dusk", eye: [70, 160, 330], target: [10, 0, -10], hours: 18.6},
        {id: "town_night", eye: [-6, 34, 92], target: [-18, 4, 2], hours: 22.3},
        {id: "homes_night", eye: [155, 42, 125], target: [92, 2, 22], hours: 21.5},
        // Close-ups at eye height (lane GB: facades, shops, parked and moving cars, lit windows); each street's hour is a
        // moment a moving car is in the picture.
        {id: "street_shops", eye: [-4, 4.5, 31], target: [-52, 5.6, 38], hours: 11.0136, day: 20406},
        {id: "street_shops_night", eye: [-4, 4.5, 31], target: [-52, 5.6, 38], hours: 21.2136, day: 20406},
        {id: "street_houses", eye: [60, 4.4, 3], target: [100, 5.4, -10], hours: 10.0169, day: 20407},
        {id: "street_houses_night", eye: [60, 4.4, 3], target: [100, 5.4, -10], hours: 22.0217, day: 20407},
        {id: "parked_cars", eye: [126, 5.4, -50], target: [84, 3.4, -57], hours: 19.5, day: 20406},
        {id: "terraces", eye: [150, 11.5, 26], target: [120, 5.5, 40], hours: 15, day: 20406},
        // Lane GA: the street, close up, by day and night, dry and in the rain.
        {id: "street_level", eye: [-40, 4.6, 31.5], target: [-14, 3.2, 26], hours: 10.5},
        {id: "street_night", eye: [-40, 4.6, 31.5], target: [-14, 3.2, 26], hours: 22.5},
        {id: "street_wet_night", eye: [-40, 4.6, 31.5], target: [-14, 3.2, 26], hours: 22.5, wet: 1, rain: 0.7},
        {id: "street_wet_day", eye: [-40, 4.6, 31.5], target: [-14, 3.2, 26], hours: 13, wet: 1, rain: 0.5},
        {id: "pavement_close", eye: [-30, 4.3, 32.2], target: [-27.6, 2.75, 35.4], hours: 11},
        {id: "pavement_close_wet_night", eye: [-30, 4.3, 32.2], target: [-27.6, 2.75, 35.4], hours: 22.5, wet: 1, rain: 0.4},
        {id: "square_night", eye: [sq.x + 26, 16, sq.z + 30], target: [sq.x, 3, sq.z], hours: 23, wet: 0.6, rain: 0},
        // The nature lane's set (GC): a park, the canal at a bridge with boats, a zoo enclosure, the aviary close.
        {id: "park", eye: [10, 9, -38], target: [-22, 1.5, -74], hours: 10.5},
        {id: "canal_bridge", eye: [9, 6.5, 60], target: [4.5, 2.2, 26], hours: 15},
        {id: "zoo_enclosure", eye: [cFront.x, townHeight(cFront.x, cFront.z) + 4.5, cFront.z], target: [cats.x - 1, townHeight(cats.x, cats.z) + 1, cats.z - 2], hours: 12},
        {id: "aviary_close", eye: [aClose.x, townHeight(aClose.x, aClose.z) + 1.7, aClose.z], target: [aviary.x, townHeight(aviary.x, aviary.z) + 2.6, aviary.z - 2], hours: 10}
    ];
}

declare global {
    interface Window {
        __arkTown?: {
            ready: boolean;
            shots: Shot[];
            mountMs: number;
            view: (eye: [number, number, number], target: [number, number, number], hours: number, day?: number, fov?: number) => void;
            /**
             * Draws the shot, then resolves once the trees' nearer levels its view asked for are in (read on demand); the
             * next frame draws them. No extra frames: the near detail is built a few buildings a frame.
             */
            shot: (id: string, day?: number) => Promise<void>;
            /** Resolves once the levels the view drawn last asked for are in (the next frame draws them). */
            settle: () => Promise<void>;
            render: (frames?: number) => void;
            stats: () => unknown;
            weather: (wetness: number, rain: number) => void;
            paved: () => boolean;
            perf: (seconds: number, at?: string) => Promise<unknown>;
            fly: (seconds: number, fps: number) => Promise<unknown>;
            flyPose: (t: number) => {eye: [number, number, number]; target: [number, number, number]; hours: number};
        };
    }
}

export function mountTown(el: HTMLElement) {
    const started = performance.now();
    const params = new URLSearchParams(location.search);
    const tier = (["high", "medium", "low"].includes(params.get("quality") ?? "") ? params.get("quality") : "high") as TownTier;
    const renderer = new WebGLRenderer({antialias: tier === "low", powerPreference: "high-performance", preserveDrawingBuffer: true});
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.66;
    renderer.shadowMap.type = PCFSoftShadowMap;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, TOWN_TIERS[tier].pixelRatio));
    renderer.info.autoReset = false;
    el.appendChild(renderer.domElement);
    renderer.domElement.style.display = "block";
    const scene = new Scene();
    // (WEBGPU: the core takes the scene, as the Ark's (`index.ts`): its fog slot (LOOK's air and mist) and the sun the
    // ports' sun terms read. Without it the island drew three's plain fog and no aerial perspective.)
    gpuPort("core:scene", scene);
    const camera = new PerspectiveCamera(45, 1, 0.5, 5000);
    const hours0 = Number(params.get("hours") ?? 11);
    const lighting = new ArkLighting(renderer, scene, hours0);
    const fog = new Fog(lighting.horizon, 420, 1700);
    scene.fog = fog;
    // The photographed day sky loads after mount; the visual check leaves it out (`?sky=0`) so a shot never races it.
    if (params.get("sky") !== "0") lighting.loadDaySky("/ark/graphics/sky-day.hdr");
    lighting.setShadows(renderer, TOWN_TIERS[tier].shadows);
    // (ZOO-GRAPHICS: `?zoo=zoo_tortoises-1,safari_desert-1`: those enclosures open too (a new home, a safari area), for
    // stills of what the launch set leaves closed.)
    const zooExtra = (params.get("zoo") ?? "").split(",").filter(Boolean);
    const town = buildTownIsland({tier, ...(zooExtra.length ? {zooOpen: [...launchEnclosures(), ...zooExtra]} : {})});

    ARK_ENV.wetness.value = Number(params.get("wet") ?? 0);
    ARK_ENV.rain.value = Number(params.get("rain") ?? 0);
    scene.add(town.root);
    // (The workbench's handle on the town's meshes, for probes.)
    (window as unknown as {__arkTownRoot?: unknown}).__arkTownRoot = town.root;
    // (Lane TB: the zoo's houses, their tanks and halls, are drawn with the zoo's day, not the scenery.)
    town.root.add(buildZooHouses(zooLayout(launchEnclosures()).enclosures).group);
    // gfx (props): every household's garden room, pond and balcony displays, as if each kept a pet of every kind.
    if (params.get("homes") === "all") {
        const used: Array<{site: NonNullable<ReturnType<ReturnType<typeof homeSites>["get"]>>; displays: Set<string>}> = [];
        homeSites(townHouseholds()).forEach((site) => {
            if (site) used.push({site, displays: new Set([site.displays.tank.id, site.displays.cage.id, site.displays.vivarium.id, ...(site.displays.pond ? [site.displays.pond.id] : [])])});
        });
        town.root.add(buildPetHomes(used).group);
    }
    // p5 (humans): the town's people (a fixture of `?humans=N`; the live page takes the record's).
    const humanCount = Number(params.get("humans") ?? 0);
    const humans = humanCount > 0 ? new TownHumans({origin: {x: 0, z: 0}, roadHeight}) : null;
    // p6 (people): the rigged bodies (`?people=procedural`: the p5 figures, for before/after frames).
    if (params.get("people") === "procedural") (globalThis as {__arkPeople?: string}).__arkPeople = "procedural";
    const figures = humans ? new PeopleFigures() : null;
    const beachProps = humans ? new BeachProps() : null;
    const tvs = new HumanTVs(); // humans visible
    if (beachProps) scene.add(beachProps.group);
    if (humans && figures) {
        humans.setRoster(Array.from({length: humanCount}, (_, i) => ({id: `fixture-human-${String(i).padStart(3, "0")}`})));
        // Humans visible: the towers' apartments as the live page gives them (a harness's own host first), drawn furnished.
        const host = (window as unknown as {__arkHumanRooms?: HumanRoomHost}).__arkHumanRooms ?? humanRoomHost(towerApartments(), humanCount);
        humans.setRoomHost(host);
        const lived = new Set(humans.homeRooms());
        town.root.add(buildPetHomes([], towerApartments().filter((room) => lived.has(room.id))).group);
        scene.add(tvs.group);
        // p5 (humans, couples): `?couples=1`: a fixture of the record's couples (humans 0+1 dating, 2+3 living together
        // with a babe in arms and a child of `?childage=` Ark days, default 2,500); `window.__arkHumans()` says who is
        // drawn where, for a harness to frame them.
        if (params.get("couples") === "1") {
            const fid = (i: number) => `fixture-human-${String(i).padStart(3, "0")}`;
            const age = Number(params.get("childage") ?? 2500);
            humans.setRoster([...Array.from({length: humanCount}, (_, i) => ({id: fid(i)})), {id: "fixture-child-a", origin: "born", born_ark_day: 0}, {id: "fixture-child-b", origin: "born", born_ark_day: age - 60}]);
            humans.setBonds({bonds: [{a: fid(0), b: fid(1), stage: "dating", since: 0, home: null, expectingUntil: null}, {a: fid(2), b: fid(3), stage: "together", since: 0, home: fid(2), expectingUntil: null}], children: [{id: "fixture-child-a", parents: [fid(2), fid(3)], born: 0}, {id: "fixture-child-b", parents: [fid(2), fid(3)], born: age - 60}]});
            humans.setArkDay(age);
        }
        (window as unknown as {__arkHumans?: () => unknown}).__arkHumans = () => humans.out.map((h) => ({id: h.id, what: h.what, pose: h.pose, x: h.x, y: h.y, z: h.z, yaw: h.yaw}));
        scene.add(figures.group);
    }
    const boat = params.get("boat") === "1" ? {...spreadPt({x: 120, z: 176}), yaw: Math.PI / 2 + 0.3} : null;
    if (boat) {
        const hull = new Mesh(speedboatGeometry(), floatingMaterial(propMaterial(), true));
        hull.position.set(boat.x, 0.12, boat.z);
        hull.rotation.set(-0.09, boat.yaw, 0, "YXZ");
        scene.add(hull);
    }
    const post = new ArkPost(renderer, scene, camera, tier);
    let clock: TownClock = {hours: hours0, day: Number(params.get("day") ?? 20406)};
    const target = new Vector3();
    const states = new Uint8Array(TOWN_CHUNK_COUNT).fill(1);

    const resize = () => {
        const w = el.clientWidth || window.innerWidth;
        const h = el.clientHeight || window.innerHeight;
        renderer.setSize(w, h);
        post.setSize(w, h, renderer.getPixelRatio());
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener("resize", resize);

    /** Part B's chunk states for this eye (in within the distance, kept within the hysteresis), then the town draws them. */
    const stream = () => {
        const s = STREAM[tier];
        const toTarget = camera.position.distanceTo(target);
        let changed = false;
        for (let key = 0; key < TOWN_CHUNK_COUNT; key++) {
            const d = townChunkDistance(key, camera.position.x, camera.position.y, camera.position.z, town.spans[key]);
            const next = d <= s.distance || (states[key] === 1 && d <= s.distance + s.hysteresis) || toTarget >= 150 ? 1 : 0;
            if (next !== states[key]) changed = true;
            states[key] = next;
        }
        if (changed) town.setDrawn((key) => states[key] === 1);
    };

    const frame = () => {
        lighting.setHours(clock.hours, fog);
        lighting.fitShadow(target, camera.position.distanceTo(target));
        town.update(clock);
        if (humans && figures) {
            const epochMs = ((clock.day - 4) * 24 + clock.hours) * 3600 * 1000;
            const list = humans.frame(epochMs, town.vehicles.movingCars(), town.vehicles.sim.traffic.cars.length);
            if (boat) {
                const look = humanLook("fixture-human-boat");
                const seat = helmSeat(boat, 1, ARK_ENV.seaLevel.value, look.height / 1.75);
                list.push({id: "boat", what: "boat", look, x: seat.x, y: seat.y, z: seat.z, yaw: seat.yaw, pose: "drive", phase: 0});
            }
            // Quality pass: `?lineup=1`: one of each pose in a row on the beach's sand (x 66–90, z 139), facing the sea.
            if (params.get("lineup") === "1") {
                const poses = ["stand", "walk", "sit", "sunback", "sunside", "sunsit", "paddle", "chop", "plant", "carry", "drive", "sleep"] as const;
                poses.forEach((pose, i) => {
                    const look = humanLook(`fixture-lineup-${i}`);
                    const x = 66 + i * 2.2;
                    list.push({id: `lineup${i}`, what: "walk", look, x, y: townHeight(x, 139), z: 139, yaw: pose === "sunback" || pose === "sunside" || pose === "sleep" ? Math.PI / 2 : Math.PI, pose, phase: 0.3});
                });
            }
            figures.setFrame(list, camera.position, epochMs / 1000);
            tvs.setFrame(humans.tvs, epochMs / 1000); // humans visible
            beachProps?.setFrame(humans.beach);
        }
        stream();
        renderer.info.reset();
        post.render();
    };

    const view = (eye: [number, number, number], at: [number, number, number], hours: number, day = clock.day, fov = 45) => {
        camera.position.set(...eye);
        target.set(...at);
        camera.fov = fov;
        camera.updateProjectionMatrix();
        camera.lookAt(target);
        clock = {hours, day};
    };

    // The flythrough: a smooth path through the places, morning to night.
    const path = [
        {eye: [70, 230, 470], target: [0, 0, -15], hours: 8.5},
        {eye: [20, 40, 170], target: [14, 2, 120], hours: 9.5},
        {eye: [10, 8, 76], target: [4, 2.5, 6], hours: 10.2},
        {eye: [6, 13, 44], target: [-20, 4, 28], hours: 10.8},
        {eye: [-12, 10, 29], target: [-58, 4, 30], hours: 11.3},
        {eye: [-46, 8, 30], target: [-30, 4, 10], hours: 11.8},
        {eye: [-30, 30, 22], target: [-30, 3, -12], hours: 12.5},
        {eye: [-70, 60, -10], target: [-120, 2, -50], hours: 13.5},
        {eye: [-120, 40, -110], target: [-130, 2, -130], hours: 14.5},
        {eye: [-30, 40, -140], target: [30, 4, -150], hours: 15.5},
        {eye: [110, 45, -130], target: [100, 4, -60], hours: 16.5},
        {eye: [160, 40, -10], target: [90, 2, 20], hours: 17.5},
        {eye: [150, 70, 150], target: [60, 2, 40], hours: 18.8},
        {eye: [70, 160, 330], target: [10, 0, -10], hours: 20.2},
        {eye: [-6, 34, 92], target: [-18, 4, 2], hours: 21.5}
    ] as const;
    const catmull = (p0: number, p1: number, p2: number, p3: number, t: number) => 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
    const flyPose = (t: number) => {
        const n = path.length - 1;
        const x = Math.min(Math.max(t, 0), 0.99999) * n;
        const i = Math.floor(x);
        const f = x - i;
        const p = (k: number) => path[Math.min(Math.max(k, 0), n)];
        const lerp3 = (key: "eye" | "target") => [0, 1, 2].map((c) => catmull(p(i - 1)[key][c], p(i)[key][c], p(i + 1)[key][c], p(i + 2)[key][c], f)) as [number, number, number];
        return {eye: lerp3("eye"), target: lerp3("target"), hours: p(i).hours + (p(i + 1).hours - p(i).hours) * f};
    };

    const list = shots();
    window.__arkTown = {
        // (Ready once the asset library's trees, shrubs and reeds (lane GC) and the cars' models (lane GB) are in: a shot
        // never races them.)
        ready: false,
        shots: list,
        mountMs: performance.now() - started,
        view: (eye, at, hours, day, fov) => {
            // (A still or a film's frame: the clock pinned, the cars' run worked out whole each time, never sliced; the
            // perf run below keeps the scene's own 3 ms a frame.)
            town.vehicles.budgetMs = Infinity;
            view(eye, at, hours, day, fov);
            frame();
        },
        shot: async (id, day) => {
            town.vehicles.budgetMs = Infinity;
            const s = list.find((x) => x.id === id);
            if (!s) throw new Error(`no shot ${id}`);
            ARK_TIME.value = 120;
            ARK_ENV.wetness.value = s.wet ?? Number(params.get("wet") ?? 0);
            ARK_ENV.rain.value = s.rain ?? Number(params.get("rain") ?? 0);
            view(s.eye, s.target, s.hours, day ?? s.day ?? clock.day, s.fov);
            frame();
            await town.assetsSettled();
            // (The near detail round the camera, whole: a shop's awning striped in every run, however fast the machine.)
            frame();
            town.settleDetail();
        },
        settle: async () => {
            await town.assetsSettled();
            frame();
            town.settleDetail();
        },
        render: (frames = 1) => {
            for (let i = 0; i < frames; i++) frame();
        },
        paved: () => {
            frame();
            return TOWN_TEXTURES.ready.value > 0.5 && ARK_GROUND_TEXTURES.ready.value > 0.5 && (TOWN_TEXTURES.lite.value > 0.5 || TOWN_TEXTURES.normals.value > 0.5);
        },
        weather: (wetness, rain) => {
            ARK_ENV.wetness.value = wetness;
            ARK_ENV.rain.value = rain;
            frame();
        },
        stats: () => ({tier, town: town.stats(), render: {calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures}, heapMB: heapMB(), gpuMB: gpuEstimateMB(scene)}),
        perf: async (seconds, at) => {
            town.vehicles.budgetMs = 3;
            // (`at`: held at one shot's camera (a lane's before/after at its own view), else the flythrough.)
            const held = at ? list.find((x) => x.id === at) : undefined;
            if (at && !held) throw new Error(`no shot ${at}`);
            const intervals: number[] = [];
            let last = performance.now();
            const end = last + seconds * 1000;
            let peakHeap = heapMB() ?? 0;
            while (performance.now() < end) {
                await new Promise((resolve) => requestAnimationFrame(resolve));
                const now = performance.now();
                intervals.push(now - last);
                last = now;
                const t = 1 - (end - now) / (seconds * 1000);
                const pose = held ? {eye: held.eye, target: held.target, hours: held.hours} : flyPose(t);
                ARK_TIME.value = (now / 1000) % 600;
                view(pose.eye, pose.target, pose.hours, held?.day ?? clock.day, held?.fov ?? 45);
                frame();
                peakHeap = Math.max(peakHeap, heapMB() ?? 0);
            }
            intervals.sort((a, b) => a - b);
            const q = (p: number) => intervals[Math.min(intervals.length - 1, Math.floor(intervals.length * p))];
            return {frames: intervals.length, fps: intervals.length / seconds, median: q(0.5), p95: q(0.95), p99: q(0.99), peakHeapMB: peakHeap, gpuMB: gpuEstimateMB(scene), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles};
        },
        fly: async () => ({}),
        flyPose
    };
    frame();
    // (The workbench reads the cars' models at once: the town itself reads them only once the camera comes near.)
    // (The WebGPU build's renderer, the node renderer (`gpu/webgpu/three-shim.ts`), starts its device at `init`: a frame
    // before it draws later, so the page is ready only once it is up. The WebGL renderer has no `init`.)
    const gpuUp = (renderer as unknown as {init?: () => Promise<unknown>}).init?.();
    void Promise.all([town.assetsReady(), loadVehicles().then((models) => town.vehicles.setModels(models)), gpuUp]).then(() => {
        frame();
        if (window.__arkTown) window.__arkTown.ready = true;
    });
}

function heapMB(): number | null {
    const memory = (performance as Performance & {memory?: {usedJSHeapSize: number}}).memory;
    return memory ? Math.round((memory.usedJSHeapSize / 1048576) * 10) / 10 : null;
}

/** The scene's GPU memory, estimated: every geometry's buffers and every texture's pixels. */
function gpuEstimateMB(scene: Scene): number {
    let bytes = 0;
    const seen = new Set<unknown>();
    scene.traverse((o) => {
        const mesh = o as unknown as {geometry?: {attributes: Record<string, {array: ArrayLike<number> & {byteLength: number}}>; index: {array: {byteLength: number}} | null}; instanceMatrix?: {array: {byteLength: number}}};
        if (mesh.geometry && !seen.has(mesh.geometry)) {
            seen.add(mesh.geometry);
            for (const name of Object.keys(mesh.geometry.attributes)) bytes += mesh.geometry.attributes[name].array.byteLength;
            if (mesh.geometry.index) bytes += mesh.geometry.index.array.byteLength;
        }
        if (mesh.instanceMatrix) bytes += mesh.instanceMatrix.array.byteLength;
    });
    return Math.round((bytes / 1048576) * 10) / 10;
}

const el = document.getElementById("ark-town");
if (el) mountTown(el);
