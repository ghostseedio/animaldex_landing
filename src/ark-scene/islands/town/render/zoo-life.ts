/**
 * The zoo's day drawn (`zoo-life.ts`): each open enclosure's enrichment props (one merged mesh: puzzle feeders, hanging
 * toys, hay nets, balls, hammocks, scent posts, salt licks, burrow boxes, heat lamps, perches, bathing pools, fruit
 * skewers), the food the keeper throws in at feeding time (`zoo-feed.ts`: each resident's own by its diet, flying in an
 * arc from the keeper's hands over the fence, lying on the drawn floor in front of the hatch, eaten away as its eater
 * eats it: an instanced mesh a food), and an ice block that melts through the day where the type has one. In the town's
 * local frame (the town's root carries the world origin). Pure functions of the island clock: the same for everyone.
 */

import {BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3} from "three";
import {mergeGeometries} from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type {ZooEnclosure} from "@/ark-scene/islands/town/areas";
import type {TownClock} from "@/ark-scene/islands/town/people";
import {iceLeft, zooFeedingAt} from "@/ark-scene/islands/town/zoo-life";
import {feedNow, itemFlight, itemLeft, keeperSpot, visitOffsets, type FeedItem, type FeedResident, type ZooFeedFood} from "@/ark-scene/islands/town/zoo-feed";
import {buildZooHouses} from "@/ark-scene/islands/town/render/zoo-houses";
import type {ZooRhythm} from "@/ark-scene/islands/town/zoo-types";

const UP = new Vector3(0, 1, 0);

function painted(geometry: BufferGeometry, hex: string, x: number, y: number, z: number, turn = 0): BufferGeometry {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const m = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), turn), new Vector3(1, 1, 1));
    g.applyMatrix4(m);
    const c = new Color(hex);
    const n = g.getAttribute("position").count;
    const colours = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colours.set([c.r, c.g, c.b], i * 3);
    g.setAttribute("color", new BufferAttribute(colours, 3));
    for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal" && name !== "color") g.deleteAttribute(name);
    return g;
}

/** The props for one enrichment item at a point on the ground (local frame, the ground's height `y`). */
function prop(what: string, x: number, y: number, z: number, seed: number): BufferGeometry[] {
    const turn = (seed % 628) / 100;
    switch (what) {
        case "puzzle_feeder":
            return [painted(new BoxGeometry(0.5, 0.35, 0.5), "#7a5a3a", x, y + 0.18, z, turn), painted(new CylinderGeometry(0.06, 0.06, 0.1, 6), "#2f2a24", x, y + 0.4, z)];
        case "hay_net":
            return [painted(new CylinderGeometry(0.06, 0.06, 2.4, 6), "#6a5038", x, y + 1.2, z), painted(new SphereGeometry(0.45, 8, 6), "#b8a25e", x + 0.35, y + 1.7, z)];
        case "hay":
            return [painted(new CylinderGeometry(0.55, 0.55, 0.8, 10), "#c9b26a", x, y + 0.4, z, turn)];
        case "ball":
            return [painted(new SphereGeometry(0.28, 10, 8), "#c8402e", x, y + 0.28, z)];
        case "hammock":
            return [painted(new CylinderGeometry(0.07, 0.07, 2.2, 6), "#6a5038", x - 1, y + 1.1, z), painted(new CylinderGeometry(0.07, 0.07, 2.2, 6), "#6a5038", x + 1, y + 1.1, z), painted(new BoxGeometry(2, 0.08, 0.8), "#b07a4a", x, y + 1.5, z)];
        case "climbing_frame":
            return [0, 1, 2, 3].map((k) => painted(new CylinderGeometry(0.08, 0.08, 3, 6), "#6a5038", x + (k % 2 ? 0.9 : -0.9), y + 1.5, z + (k > 1 ? 0.9 : -0.9))).concat([painted(new BoxGeometry(2, 0.1, 2), "#7a5a3a", x, y + 3, z)]);
        case "scent_trail":
            return [0, 1, 2].map((k) => painted(new CylinderGeometry(0.05, 0.05, 0.5, 5), "#8a6a48", x + k * 1.4, y + 0.25, z + Math.sin(k) * 0.8));
        case "salt_lick":
            return [painted(new BoxGeometry(0.3, 0.25, 0.3), "#e8e2d6", x, y + 0.6, z), painted(new CylinderGeometry(0.06, 0.06, 0.5, 6), "#6a5038", x, y + 0.25, z)];
        case "scratching_post":
            return [painted(new CylinderGeometry(0.18, 0.2, 1.6, 8), "#7a5a3a", x, y + 0.8, z)];
        case "burrow_box":
            return [painted(new BoxGeometry(0.8, 0.5, 0.6), "#6f5a42", x, y + 0.25, z, turn)];
        case "perches":
            return [painted(new CylinderGeometry(0.05, 0.05, 2.6, 6), "#6a5038", x, y + 1.3, z), painted(new CylinderGeometry(0.04, 0.04, 1.6, 6).rotateZ(Math.PI / 2), "#6a5038", x, y + 2.2, z)];
        case "bathing_pool":
            return [painted(new CylinderGeometry(0.7, 0.7, 0.12, 14), "#6f9aa8", x, y + 0.06, z)];
        case "fruit_skewer":
            return [painted(new CylinderGeometry(0.04, 0.04, 1.8, 6), "#6a5038", x, y + 0.9, z), ...[0, 1, 2].map((k) => painted(new SphereGeometry(0.1, 6, 5), k === 1 ? "#d9822b" : "#c8402e", x, y + 1.3 + k * 0.18, z))];
        case "heat_lamp":
            return [painted(new CylinderGeometry(0.16, 0.22, 0.2, 10), "#d86a2a", x, y + 1.9, z), painted(new CylinderGeometry(0.03, 0.03, 0.8, 6), "#3a3a3a", x, y + 2.4, z)];
        case "insect_feeder":
        case "butterfly_feeder":
            return [painted(new CylinderGeometry(0.04, 0.04, 1.2, 6), "#4a4a40", x, y + 0.6, z), painted(new CylinderGeometry(0.22, 0.18, 0.06, 10), "#e0b84a", x, y + 1.2, z)];
        case "hollow_logs":
            return [painted(new CylinderGeometry(0.35, 0.35, 2.2, 10).rotateZ(Math.PI / 2), "#5e4630", x, y + 0.35, z, turn)];
        case "scatter_feed":
            return [0, 1, 2, 3, 4].map((k) => painted(new SphereGeometry(0.07, 5, 4), "#d9a23b", x + Math.cos(k * 2.3) * 0.8, y + 0.05, z + Math.sin(k * 2.3) * 0.8));
        case "fish_scatter":
            return [painted(new CylinderGeometry(0.25, 0.2, 0.35, 10), "#5f7f8f", x, y + 0.18, z)];
        default:
            // (Logs, rocks, the pool, the termite mound and the high platform are the town's own scenery.)
            return [];
    }
}

/** TOWN-FILM: where a plot's toys stand, part by part as `prop` draws them: what a film's camera looks past (no walker is stopped by them). */
export function zooToyParts(e: Pick<ZooEnclosure, "enrichment">, groundAt: (x: number, z: number) => number): Array<{x: number; z: number; r: number; y0: number; y1: number}> {
    return e.enrichment.flatMap((item) =>
        prop(item.what, item.at.x, groundAt(item.at.x, item.at.z), item.at.z, 0).map((part) => {
            part.computeBoundingBox();
            const {min, max} = part.boundingBox!;
            part.dispose();
            return {x: (min.x + max.x) / 2, z: (min.z + max.z) / 2, r: Math.max(max.x - min.x, max.z - min.z) / 2, y0: min.y, y1: max.y};
        })
    );
}

/**
 * ZOO FEEDING TIME: each food's piece, 1 m across (scaled to its piece's size), sitting on y = 0: a joint of meat on the
 * bone, a whole rodent (a snake's), a fish, a flake of hay, a bundle of browse (leafy branches), a pile of fruit and veg,
 * a scatter of seed, a dish of mealworms, a mound of pellets. Plain vertex colours (WebGPU: the standard material only).
 */
function foodPiece(food: ZooFeedFood): BufferGeometry {
    const parts: BufferGeometry[] = [];
    const add = (g: BufferGeometry, hex: string, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, turn = 0) => parts.push(painted(g.scale(sx, sy, sz), hex, x, y, z, turn));
    switch (food) {
        case "meat":
            add(new IcosahedronGeometry(0.42, 1), "#8e2f28", 0, 0.2, 0, 1.15, 0.5, 0.85);
            add(new IcosahedronGeometry(0.3, 0), "#a8443a", 0.18, 0.3, 0.1, 1, 0.6, 1);
            add(new CylinderGeometry(0.06, 0.07, 1, 6).rotateZ(Math.PI / 2), "#e8e0cc", 0, 0.24, -0.05);
            add(new SphereGeometry(0.1, 6, 5), "#efe8d6", 0.5, 0.24, -0.05);
            add(new SphereGeometry(0.1, 6, 5), "#efe8d6", -0.5, 0.24, -0.05);
            break;
        case "prey":
            add(new SphereGeometry(0.5, 10, 8), "#8a7a6a", 0, 0.2, 0, 0.36, 0.34, 0.62);
            add(new SphereGeometry(0.17, 8, 6), "#8f8070", 0, 0.2, 0.36);
            add(new CylinderGeometry(0.02, 0.012, 0.5, 4).rotateX(Math.PI / 2), "#b89a8a", 0, 0.06, -0.52);
            add(new SphereGeometry(0.05, 5, 4), "#c8a8a0", 0.09, 0.3, 0.42);
            add(new SphereGeometry(0.05, 5, 4), "#c8a8a0", -0.09, 0.3, 0.42);
            break;
        case "fish":
            add(new SphereGeometry(0.5, 12, 8), "#a9bcc6", 0, 0.1, 0, 0.26, 0.2, 0.84);
            add(new SphereGeometry(0.5, 10, 6), "#5d7380", 0, 0.16, 0, 0.18, 0.08, 0.7);
            add(new ConeGeometry(0.13, 0.22, 4).rotateX(-Math.PI / 2), "#7f949f", 0, 0.1, -0.5, 1, 0.3, 1);
            break;
        case "hay":
            add(new BoxGeometry(1, 0.26, 0.62), "#cdb46a", 0, 0.13, 0);
            add(new BoxGeometry(0.92, 0.2, 0.56), "#bfa45a", 0.04, 0.33, 0.02, 1, 1, 1, 0.18);
            for (let k = 0; k < 6; k++) add(new CylinderGeometry(0.012, 0.012, 0.5, 3).rotateZ(Math.PI / 2 - 0.3 + k * 0.1), "#dcc47e", -0.2 + k * 0.08, 0.42, -0.2 + (k % 3) * 0.18, 1, 1, 1, k);
            break;
        case "browse":
            for (let k = 0; k < 3; k++) add(new CylinderGeometry(0.025, 0.035, 1, 5).rotateZ(Math.PI / 2), "#6b4f34", 0, 0.05 + k * 0.04, -0.1 + k * 0.1, 1, 1, 1, (k - 1) * 0.25);
            for (let k = 0; k < 7; k++) add(new IcosahedronGeometry(0.16, 0), k % 2 ? "#4f7a35" : "#3f6a2c", -0.35 + k * 0.11, 0.16 + (k % 3) * 0.05, ((k * 37) % 5) * 0.06 - 0.12, 1.2, 0.8, 1.2);
            break;
        case "fruit": {
            const fruit = ["#e0862d", "#c8322b", "#e9c93c", "#6e9a35", "#7a3a6a", "#d9662b", "#b8d05a"];
            for (let k = 0; k < 7; k++) add(new SphereGeometry(0.11 + (k % 3) * 0.02, 8, 6), fruit[k], Math.cos(k * 2.4) * 0.26 * (k ? 1 : 0), 0.11 + (k === 0 ? 0.12 : 0), Math.sin(k * 2.4) * 0.26 * (k ? 1 : 0));
            add(new CylinderGeometry(0.06, 0.03, 0.3, 6).rotateZ(Math.PI / 2), "#e07a2a", 0.05, 0.08, 0.32);
            break;
        }
        case "seed":
            add(new CylinderGeometry(0.5, 0.5, 0.03, 14), "#c9a96a", 0, 0.015, 0);
            for (let k = 0; k < 10; k++) add(new SphereGeometry(0.04, 4, 3), k % 2 ? "#7a5a32" : "#e2c98a", Math.cos(k * 1.9) * 0.32, 0.04, Math.sin(k * 1.9) * 0.32);
            break;
        case "insects":
            add(new CylinderGeometry(0.5, 0.42, 0.14, 14), "#8a8f94", 0, 0.07, 0);
            add(new CylinderGeometry(0.44, 0.44, 0.02, 14), "#6a4a2a", 0, 0.14, 0);
            for (let k = 0; k < 9; k++) add(new CapsuleGeometry(0.03, 0.12, 2, 4).rotateZ(Math.PI / 2), "#c8963a", Math.cos(k * 2.1) * 0.24, 0.16, Math.sin(k * 2.1) * 0.24, 1, 1, 1, k);
            break;
        case "pellets":
            add(new SphereGeometry(0.5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), "#9c7a4f", 0, 0, 0, 1, 0.4, 1);
            for (let k = 0; k < 8; k++) add(new CylinderGeometry(0.035, 0.035, 0.08, 5), "#87663e", Math.cos(k * 2.2) * 0.42, 0.03, Math.sin(k * 2.2) * 0.42);
            break;
    }
    const merged = mergeGeometries(parts, false)!;
    for (const p of parts) p.dispose();
    return merged;
}

const FOODS: readonly ZooFeedFood[] = ["meat", "prey", "fish", "hay", "browse", "fruit", "seed", "insects", "pellets"];
/** The most pieces of one food drawn at once (every open enclosure feeding at once, eight a feeding). */
const FOOD_MOST = 96;
/** A keeper's hands as they let a piece go (m over their feet), over the fence. */
const HANDS = 1.7;

/** `floors`: the zoo houses' floors for the town's drawn ground (lane TB, `drawn-ground.ts`). */
export type ZooLife = {
    group: Group;
    update: (clock: TownClock) => void;
    /** Its residents' rhythms per enclosure id (`zooRhythm`): the food goes down at each one's feeding times. */
    setRhythms: (byEnclosure: ReadonlyMap<string, readonly ZooRhythm[]>) => void;
    /** ZOO FEEDING TIME: its residents per enclosure id (`zoo-feed.ts`): a piece of food each, its eater's. */
    setResidents: (byEnclosure: ReadonlyMap<string, readonly FeedResident[]>) => void;
    dispose: () => void;
    stats: () => {feeding: number; pieces: number; flying: number};
    floors: Float32Array;
};

export function buildZooLife(enclosures: readonly ZooEnclosure[], groundAt: (x: number, z: number) => number, floorAt: (x: number, z: number) => number = groundAt): ZooLife {
    const group = new Group();
    group.name = "town:zoo-life";
    // Lane TB: the zoo's houses (the aquarium's tanks, the halls), their walls and roofs cut away close by.
    const houses = buildZooHouses(enclosures);
    group.add(houses.group);
    const parts: BufferGeometry[] = [];
    enclosures.forEach((e, i) => {
        if (e.shared) return;
        e.enrichment.forEach((item, k) => {
            for (const g of prop(item.what, item.at.x, groundAt(item.at.x, item.at.z), item.at.z, i * 31 + k)) parts.push(g);
        });
    });
    const material = new MeshStandardMaterial({vertexColors: true, roughness: 0.85, metalness: 0});
    const merged = parts.length ? mergeGeometries(parts, false) : null;
    for (const p of parts) p.dispose();
    const props = merged ? new Mesh(merged, material) : null;
    if (props) {
        props.castShadow = true;
        props.receiveShadow = true;
        group.add(props);
    }
    // The ice block in the bears', penguins' and big cats' enclosures, one instance each.
    const open = enclosures.filter((e) => !e.shared);
    const iceGeometry = new IcosahedronGeometry(0.42, 0);
    const iceMaterial = new MeshStandardMaterial({roughness: 0.9, metalness: 0});
    const ice = new InstancedMesh(iceGeometry, iceMaterial, Math.max(open.length, 1));
    ice.instanceMatrix.setUsage(DynamicDrawUsage);
    ice.castShadow = true;
    ice.frustumCulled = false;
    group.add(ice);
    // ZOO FEEDING TIME: the keepers' food, an instanced mesh a food (`zoo-feed.ts`).
    const foodMaterial = new MeshStandardMaterial({vertexColors: true, roughness: 0.85, metalness: 0});
    const foodMeshes = new Map<ZooFeedFood, InstancedMesh>();
    for (const food of FOODS) {
        const mesh = new InstancedMesh(foodPiece(food), foodMaterial, FOOD_MOST);
        mesh.name = `town:zoo-food:${food}`;
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.count = 0;
        group.add(mesh);
        foodMeshes.set(food, mesh);
    }
    const m = new Matrix4();
    const q = new Quaternion();
    const s = new Vector3();
    const p = new Vector3();
    const iceTypes = new Set(["bears_wolves", "penguin_seal_pools", "big_cats"]);
    let lastMinute = -1;
    let feeding = 0;
    let pieces = 0;
    let flying = 0;
    let rhythms: ReadonlyMap<string, readonly ZooRhythm[]> = new Map();
    let residents: ReadonlyMap<string, readonly FeedResident[]> = new Map();
    let offsets = new Map<string, {offset: number; span: number}>();
    const plans = new Map<string, FeedItem[]>();
    const floors = new Map<string, number>();
    const floorOf = (item: FeedItem, key: string) => {
        const id = `${key}:${item.k}`;
        let y = floors.get(id);
        if (y === undefined) {
            if (floors.size > 512) floors.clear();
            floors.set(id, (y = floorAt(item.x, item.z)));
        }
        return y;
    };
    const hands = new Map<string, number>();
    const handsOf = (e: ZooEnclosure) => {
        let y = hands.get(e.id);
        if (y === undefined) {
            const at = keeperSpot(e).stand;
            hands.set(e.id, (y = groundAt(at.x, at.z) + HANDS));
        }
        return y;
    };
    const update = (clock: TownClock) => {
        const minute = Math.floor((clock.day * 24 + clock.hours) * 60);
        // (Each frame while a feeding is on, for the throws' arcs and the eating; else once a minute.)
        if (minute === lastMinute && !feeding) return;
        const minuteChanged = minute !== lastMinute;
        lastMinute = minute;
        feeding = 0;
        pieces = 0;
        flying = 0;
        const counts = new Map<ZooFeedFood, number>();
        open.forEach((e, i) => {
            const fed = zooFeedingAt(e.type, clock, rhythms.get(e.id));
            if (fed) feeding++;
            const visit = offsets.get(e.id);
            const now = fed && visit ? feedNow(e, fed, clock.hours, clock.day, visit.offset, residents.get(e.id) ?? [], plans) : null;
            for (const item of now?.items ?? []) {
                const mesh = foodMeshes.get(item.food)!;
                const n = counts.get(item.food) ?? 0;
                if (n >= FOOD_MOST) continue;
                const floor = floorOf(item, now!.key);
                const air = itemFlight(item, now!.s, handsOf(e), floor);
                const left = air ? 1 : now!.s >= item.landAt ? itemLeft(item, now!.s) : 0;
                if (left <= 0.02) continue;
                const turn = item.k * 1.7 + (air ? (now!.s - item.throwAt) * 6 : 0);
                const size = item.size * Math.sqrt(left);
                p.set(air ? air.x : item.x, air ? air.y : floor + 0.01, air ? air.z : item.z);
                s.set(size, size * (air ? 1 : 0.6 + 0.4 * left), size);
                mesh.setMatrixAt(n, m.compose(p, q.setFromAxisAngle(UP, turn), s));
                counts.set(item.food, n + 1);
                pieces++;
                if (air) flying++;
            }
            if (minuteChanged) {
                const melt = iceTypes.has(e.type) ? iceLeft(clock.hours) : 0;
                const at = e.enrichment[0]?.at ?? e.feeding;
                p.set(at.x + 1.2, groundAt(at.x, at.z) + 0.4 * melt, at.z + 0.6);
                s.set(melt * 1.1, melt * 0.9, melt * 1.1);
                ice.setMatrixAt(i, m.compose(p, q.setFromAxisAngle(UP, i), s));
                ice.setColorAt(i, new Color("#cfe6f0"));
            }
        });
        foodMeshes.forEach((mesh, food) => {
            mesh.count = counts.get(food) ?? 0;
            mesh.instanceMatrix.needsUpdate = true;
        });
        if (minuteChanged) {
            ice.instanceMatrix.needsUpdate = true;
            if (ice.instanceColor) ice.instanceColor.needsUpdate = true;
        }
    };
    return {
        group,
        update,
        setRhythms: (byEnclosure) => {
            rhythms = byEnclosure;
            lastMinute = -1;
        },
        setResidents: (byEnclosure) => {
            residents = byEnclosure;
            offsets = visitOffsets(Array.from(byEnclosure.keys()).filter((id) => (byEnclosure.get(id)?.length ?? 0) > 0));
            plans.clear();
            lastMinute = -1;
        },
        stats: () => ({feeding, pieces, flying}),
        floors: houses.floors,
        dispose: () => {
            houses.dispose();
            merged?.dispose();
            material.dispose();
            iceGeometry.dispose();
            iceMaterial.dispose();
            ice.dispose();
            foodMeshes.forEach((mesh) => {
                mesh.geometry.dispose();
                mesh.dispose();
            });
            foodMaterial.dispose();
        }
    };
}
