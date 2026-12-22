/**
 * The camera's body (runtime lane): it never goes inside the ground, a tree,
 * a rock or a building; it keeps the same glide on a 60 Hz, a 120 Hz and a
 * throttled screen; a followed animal is kept in the middle without lag; a
 * mouse wheel's notch glides instead of jumping.
 *
 * Obstacles come from the scenery's own seeded lists (`decor.ts` worldDecor
 * and forestFill), so every viewer's camera meets the same trees. Their
 * shapes are the camera's approximations of what `vegetation.ts` draws: a
 * trunk (a vertical capsule) and a crown (an ellipsoid) per tree, an
 * ellipsoid per rock, a box per building. Shrubs, reeds and flowers are soft
 * and not obstacles.
 *
 * Pure apart from three's Vector3: the frame loop passes the camera and the
 * target in; the tests drive it with numbers.
 */

import {noHamlet} from "@/ark-scene/no-hamlet";
import type {Vector3} from "three";
import {forestFill, worldDecor, type DecorItem, type DecorKind} from "@/ark-scene/decor";
import {jungleTrees} from "@/ark-scene/islands/wild/jungle";
import {canopyTree, COTTAGE} from "@/ark-scene/micro-decor";
import {heightAt} from "@/ark-scene/world";
import {OCEAN_VIEW_MARGIN} from "@/ark-scene/open-ocean";
import {SEA_FLIGHT_REACH} from "@/ark-scene/sea-flight";

/** The camera's own radius (m): how close its eye comes to a surface. */
export const CAMERA_RADIUS = 0.35;

/**
 * The camera's reach (m), at true scale (motion pass §3): `near` the nearest it usually comes to its target, `close`
 * the nearest to a small animal (an ant, a gecko: true size, so a few centimetres off), `far` the farthest (the whole
 * island, and a whale whole on a phone held upright).
 */
export const CAMERA_RANGE = {near: 4, close: 0.08, far: 340} as const;

/**
 * How far from an animal the camera stands to meet it (m), by the length it is drawn at (true size) and the view's
 * aspect (width over height): a small one about a fifth of the view (a 1 cm beetle from 7 cm, a mouse from about a
 * metre); a mid-sized one in its surroundings, as before (`10 + 4 L`: a fox from about 13 m); a whale or an elephant
 * far enough back to be seen whole across the narrower side of the view (a 25 m blue whale on an upright phone from
 * about 115 m).
 */
export function meetDistance(length: number, aspect: number, fovDegrees = 38): number {
    const L = Math.max(length, 0.001);
    const small = Math.max(L * 7, 0.12);
    const context = 10 + 4 * L;
    const t = Math.min(Math.max((L - 0.15) / 0.85, 0), 1);
    const blend = t * t * (3 - 2 * t);
    const near = small + (context - small) * blend;
    return Math.min(Math.max(near, fitWhole(L, aspect, fovDegrees)), CAMERA_RANGE.far);
}

/** The distance (m) at which a length fills 70% of the narrower side of the view. */
export function fitWhole(length: number, aspect: number, fovDegrees = 38): number {
    const vertical = 2 * Math.tan((fovDegrees * Math.PI) / 360);
    return length / (0.7 * vertical * Math.min(Math.max(aspect, 0.3), 1));
}

/**
 * The distance (m) that frames a selected animal whole in the part of the view left between a card at the foot and
 * what the page draws over the top, less room for its bars box over its head (lane ARK-SIMPLE: the apps' Ark, where
 * the card covers the lower ~45%). `visible`: that part's share of the view's height (0.12 to 1). The body's height
 * takes at most 70% of it, a margin above and below; its length at most 80% of the width. (The view is shifted up so
 * that part's middle is the view's, `setViewInset`.)
 */
export function fitAboveCard(length: number, height: number, aspect: number, visible: number, fovDegrees = 38): number {
    const vertical = 2 * Math.tan((fovDegrees * Math.PI) / 360);
    const share = Math.min(Math.max(visible, 0.12), 1);
    const tall = Math.max(height, 0.001) / (0.7 * share * vertical);
    const wide = Math.max(length, 0.001) / (0.8 * vertical * Math.max(aspect, 0.3));
    return Math.min(Math.max(tall, wide), CAMERA_RANGE.far);
}

/**
 * How much of the view's foot the app's panel (`ark:inset`) is taken to cover, px: as told, but the animal always keeps at
 * least an eighth of the view between it and `top` (what covers the top, with the bars box's room), however high the panel.
 */
export function hostCover(bottom: number, top: number, height: number): number {
    return Math.max(0, Math.min(bottom, height - Math.min(top, height * 0.6) - height * 0.125));
}

/** `rank` (0–1, forest fill only): drawn, and so an obstacle, only under the tier's fill share. */
type Ellipsoid = {kind: "ellipsoid"; x: number; y: number; z: number; rx: number; ry: number; rz: number; solid: boolean; rank?: number};
type Capsule = {kind: "capsule"; x: number; z: number; y0: number; y1: number; r: number; rank?: number};
/**
 * `sight` (the town's buildings): the eye leaves toward what it looks at, to the near side of the wall between them
 * (`sightExit`), not by the nearest face: out of a far wall the building itself would stand in the way.
 */
type Box = {kind: "box"; x: number; z: number; y0: number; y1: number; hx: number; hz: number; rotation: number; rank?: number; sight?: boolean};
export type CameraObstacle = Ellipsoid | Capsule | Box;

/**
 * Per tree kind, in the shape's own metres (× the item's scale): the trunk's radius and top, the crown's middle and
 * radii (sideways, up). From vegetation.ts's shapes.
 */
const TREES: Partial<Record<DecorKind, {trunk: number; top: number; crownY: number; crownR: number; crownRy: number}>> = {
    broadleaf: {trunk: 0.2, top: 2.6, crownY: 3.5, crownR: 1.9, crownRy: 1.4},
    rainforest: {trunk: 0.26, top: 4.6, crownY: 4.7, crownR: 2.7, crownRy: 1.6},
    conifer: {trunk: 0.16, top: 1.4, crownY: 2.6, crownR: 1.15, crownRy: 1.8},
    acacia: {trunk: 0.13, top: 2.6, crownY: 2.9, crownR: 2.3, crownRy: 0.45},
    palm: {trunk: 0.13, top: 4.9, crownY: 5.0, crownR: 1.9, crownRy: 0.6},
    orchard: {trunk: 0.12, top: 1.3, crownY: 1.8, crownR: 1.05, crownRy: 0.8},
    cactus: {trunk: 0.24, top: 2.5, crownY: 0, crownR: 0, crownRy: 0}
};

/** The obstacles of one scenery item (empty for soft things). */
export function obstaclesOf(item: DecorItem): CameraObstacle[] {
    const s = item.scale;
    if (item.kind === "rock") {
        // The rock shape: radius ~0.85 squashed 1.1 × 0.62 × 0.95, sitting a little into the ground.
        return [{kind: "ellipsoid", x: item.x, y: item.y + 0.1 * s, z: item.z, rx: 0.9 * s, ry: 0.55 * s, rz: 0.82 * s, solid: true}];
    }
    if (item.kind === "canopy") {
        const tree = canopyTree(item.variant);
        return [
            {kind: "capsule", x: item.x, z: item.z, y0: item.y - 1, y1: item.y + tree.height * s, r: tree.base * s},
            {kind: "ellipsoid", x: item.x, y: item.y + tree.crown.y * s, z: item.z, rx: (tree.crown.radius + 1.2) * s, ry: tree.crown.radius * tree.crown.squash * s * 1.4, rz: (tree.crown.radius + 1.2) * s, solid: false}
        ];
    }
    // ARK-SLOW (12-21, the story films' "black blocks"): a bush is soft, but a camera inside one sees its dark heart (five
    // 20-faced lumps, `vegetation.ts` shrub) as hard-edged dark shards across the picture, dithered by the near fade. The
    // camera eases out of it as out of a crown (soft: never in a close-up, `closeUp`). Its leaves' reach as drawn:
    // `shrubBlobs` (lumps up to 0.48 m out, 0.44 m across, leaves 1.12 × that), the middle about half a metre up.
    if (item.kind === "shrub") return [{kind: "ellipsoid", x: item.x, y: item.y + 0.5 * s, z: item.z, rx: 0.95 * s, ry: 0.6 * s, rz: 0.95 * s, solid: false}];
    // The barn's body is 6.4 × 4.4 m, its roof's ridge 5.05 m up.
    if (item.kind === "barn") return [{kind: "box", x: item.x, z: item.z, y0: item.y - 1, y1: item.y + 5.05 * s, hx: 3.5 * s, hz: 2.6 * s, rotation: item.rotation}];
    if (item.kind === "cottage") return [];
    const tree = TREES[item.kind];
    if (!tree) return [];
    const out: CameraObstacle[] = [{kind: "capsule", x: item.x, z: item.z, y0: item.y - 1, y1: item.y + tree.top * s, r: tree.trunk * s}];
    if (tree.crownR > 0) out.push({kind: "ellipsoid", x: item.x, y: item.y + tree.crownY * s, z: item.z, rx: tree.crownR * s, ry: tree.crownRy * s, rz: tree.crownR * s, solid: false});
    return out;
}

/** The cottage (drawn by micro-scene.ts, not in the decor's list as a shape): its walls and roof as a box. */
function cottageObstacle(): Box {
    const c = COTTAGE;
    return {kind: "box", x: c.x, z: c.z, y0: c.floor - 1, y1: c.floor + c.wall + c.ridge, hx: c.width / 2 + c.overhang, hz: c.depth / 2 + c.overhang, rotation: c.rotation};
}

const CELL = 8;

/**
 * The obstacles near a point, from a coarse grid. Built once per fill share (the forest fill a tier draws), from the
 * seeded scenery lists: the same for every viewer.
 */
export class CameraObstacles {
    private readonly cells = new Map<string, CameraObstacle[]>();
    count = 0;

    constructor(items: Array<DecorItem & {rank?: number}>, extra: CameraObstacle[] = []) {
        for (const item of items) {
            for (const obstacle of obstaclesOf(item)) {
                if (typeof item.rank === "number") obstacle.rank = item.rank;
                this.add(obstacle);
            }
        }
        for (const obstacle of extra) this.add(obstacle);
    }

    /** One more obstacle (Part C: the town's buildings, once the town is in the world). */
    add(obstacle: CameraObstacle): void {
        const reach = obstacle.kind === "ellipsoid" ? Math.max(obstacle.rx, obstacle.rz) : obstacle.kind === "capsule" ? obstacle.r : Math.hypot(obstacle.hx, obstacle.hz);
        const x0 = Math.floor((obstacle.x - reach) / CELL);
        const x1 = Math.floor((obstacle.x + reach) / CELL);
        const z0 = Math.floor((obstacle.z - reach) / CELL);
        const z1 = Math.floor((obstacle.z + reach) / CELL);
        for (let cx = x0; cx <= x1; cx++) {
            for (let cz = z0; cz <= z1; cz++) {
                const key = `${cx},${cz}`;
                const list = this.cells.get(key) ?? [];
                list.push(obstacle);
                this.cells.set(key, list);
            }
        }
        this.count++;
    }

    /** The scene's: the decor, the whole forest fill (with its ranks: `collideCamera` keeps a tier's share) and the cottage. */
    static forScene(): CameraObstacles {
        // (Islands mode, `no-hamlet.ts`: no cottage.)
        return new CameraObstacles([...worldDecor(), ...forestFill(), ...jungleTrees()], noHamlet() ? [] : [cottageObstacle()]);
    }

    near(x: number, z: number): CameraObstacle[] {
        return this.cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? [];
    }
}

type Point = {x: number; y: number; z: number};

/**
 * How far a point is inside an obstacle grown by `margin` (≤ 0 outside), and the way out (unit). Ellipsoids are
 * scaled to a sphere for the test and pushed along their surface's normal.
 */
export function penetration(obstacle: CameraObstacle, p: Point, margin: number): {depth: number; nx: number; ny: number; nz: number} {
    if (obstacle.kind === "capsule") {
        if (p.y < obstacle.y0 - margin || p.y > obstacle.y1 + margin) return {depth: 0, nx: 0, ny: 0, nz: 0};
        const dx = p.x - obstacle.x;
        const dz = p.z - obstacle.z;
        const d = Math.hypot(dx, dz);
        const depth = obstacle.r + margin - d;
        if (depth <= 0) return {depth: 0, nx: 0, ny: 0, nz: 0};
        return d > 1e-6 ? {depth, nx: dx / d, ny: 0, nz: dz / d} : {depth, nx: 0, ny: 0, nz: 1};
    }
    if (obstacle.kind === "box") {
        const cos = Math.cos(obstacle.rotation);
        const sin = Math.sin(obstacle.rotation);
        const dx = p.x - obstacle.x;
        const dz = p.z - obstacle.z;
        // Into the box's own frame (rotation about up).
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        const hx = obstacle.hx + margin;
        const hz = obstacle.hz + margin;
        const top = obstacle.y1 + margin;
        if (Math.abs(lx) >= hx || Math.abs(lz) >= hz || p.y >= top || p.y <= obstacle.y0) return {depth: 0, nx: 0, ny: 0, nz: 0};
        // Out by the nearest face: a side, or up over the roof.
        const outX = hx - Math.abs(lx);
        const outZ = hz - Math.abs(lz);
        const outY = top - p.y;
        if (outY <= outX && outY <= outZ) return {depth: outY, nx: 0, ny: 1, nz: 0};
        const ox = outX < outZ ? Math.sign(lx) || 1 : 0;
        const oz = outX < outZ ? 0 : Math.sign(lz) || 1;
        // Back to the world's frame.
        return {depth: Math.min(outX, outZ), nx: ox * cos + oz * sin, ny: 0, nz: -ox * sin + oz * cos};
    }
    const ux = (p.x - obstacle.x) / (obstacle.rx + margin);
    const uy = (p.y - obstacle.y) / (obstacle.ry + margin);
    const uz = (p.z - obstacle.z) / (obstacle.rz + margin);
    const u = Math.hypot(ux, uy, uz);
    if (u >= 1) return {depth: 0, nx: 0, ny: 0, nz: 0};
    // The normal of the scaled sphere, back in world space; the depth along it, roughly.
    let nx = ux / (obstacle.rx + margin);
    let ny = uy / (obstacle.ry + margin);
    let nz = uz / (obstacle.rz + margin);
    const n = Math.hypot(nx, ny, nz);
    if (n < 1e-9) return {depth: obstacle.ry + margin, nx: 0, ny: 1, nz: 0};
    nx /= n;
    ny /= n;
    nz /= n;
    const radiusAlong = 1 / Math.hypot(nx / (obstacle.rx + margin), ny / (obstacle.ry + margin), nz / (obstacle.rz + margin));
    return {depth: radiusAlong * (1 - u), nx, ny, nz};
}

/**
 * Where the straight line from a point inside a box (grown by `margin`) toward a target outside it leaves the box: the
 * near side of the wall between the eye and what it looks at. Null when the point is not inside, or the line does not
 * leave it before the target (the target is inside too).
 */
export function sightExit(box: Box, p: Point, target: Point, margin: number): Point | null {
    const cos = Math.cos(box.rotation);
    const sin = Math.sin(box.rotation);
    const local = (q: Point) => {
        const dx = q.x - box.x;
        const dz = q.z - box.z;
        return {x: dx * cos - dz * sin, y: q.y, z: dx * sin + dz * cos};
    };
    const a = local(p);
    const b = local(target);
    const hx = box.hx + margin;
    const hz = box.hz + margin;
    const top = box.y1 + margin;
    if (Math.abs(a.x) >= hx || Math.abs(a.z) >= hz || a.y >= top || a.y <= box.y0) return null;
    // The first of the box's faces the line crosses on its way out (the slabs' far sides).
    let t = Infinity;
    const leave = (from: number, to: number, low: number, high: number) => {
        const d = to - from;
        if (d > 1e-9) t = Math.min(t, (high - from) / d);
        else if (d < -1e-9) t = Math.min(t, (low - from) / d);
    };
    leave(a.x, b.x, -hx, hx);
    leave(a.z, b.z, -hz, hz);
    leave(a.y, b.y, box.y0, top);
    if (!(t > 0 && t < 1)) return null;
    const k = Math.min(t + 0.01, 1);
    return {x: p.x + (target.x - p.x) * k, y: p.y + (target.y - p.y) * k, z: p.z + (target.z - p.z) * k};
}

/**
 * The nearest the eye is brought to its target by `sightExit` (m): nearer than this, the box pushes by its nearest face.
 * (It was 2.5: a cat on the lawn 1.6 m in front of a bay window, the eye orbiting into the bay was pushed back out by
 * its side and held there, the bay's flank filling the view; it now comes through to the bay's near side.)
 */
const SIGHT_NEAREST = 1.5;

/** A view of something: how far from it, the angle from straight above, the bearing (three's Spherical about the target). */
export type CloseView = {distance: number; polar: number; azimuth: number};

/**
 * The other views of a chosen animal to try when the asked one cannot see it (a wall, a house's shell, a rock, a trunk
 * or a hillside between): the asked view first, then round it at the same height (nearest bearings first, each side),
 * then steeper (over a wall or a fence, down into a roofless house), then nearer (inside the room or the pen it is
 * in), then from nearly overhead. `nearest`: the least distance a view may stand at.
 */
export function closeUpViews(asked: CloseView, nearest: number): CloseView[] {
    const views: CloseView[] = [asked];
    const turns = [Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, (Math.PI * 3) / 4, (-Math.PI * 3) / 4, Math.PI];
    const steep = Math.max(Math.min(asked.polar - 0.4, 0.8), 0.45);
    const near = Math.max(asked.distance * 0.55, nearest);
    const round = (distance: number, polar: number, first: boolean) => {
        if (first) views.push({distance, polar, azimuth: asked.azimuth});
        for (const turn of turns) views.push({distance, polar, azimuth: asked.azimuth + turn});
    };
    round(asked.distance, asked.polar, false);
    if (steep < asked.polar - 0.05) round(asked.distance, steep, true);
    if (near < asked.distance - 0.05) {
        round(near, asked.polar, true);
        if (steep < asked.polar - 0.05) round(near, steep, true);
    }
    views.push({distance: asked.distance, polar: 0.2, azimuth: asked.azimuth});
    if (near < asked.distance - 0.05) views.push({distance: near, polar: 0.2, azimuth: asked.azimuth});
    return views;
}

/** Whether a point is inside an obstacle (the target inside a crown: that crown is not pushed against). */
export function inside(obstacle: CameraObstacle, p: Point, margin = 0): boolean {
    return penetration(obstacle, p, margin).depth > 0;
}

export type CollideOptions = {
    /** Seconds since the last frame (0: snap). */
    dt: number;
    /** Under the sea (a dive): the ground rule is the scene's own. */
    diving: boolean;
    /** How high over the ground the eye keeps (the scene's rule: a quarter of the view distance, 3 cm to 1.2 m). */
    clearance: number;
    /** Close to a small animal (a close-up): only solid things (trunks, rocks, walls) push, by less. */
    closeUp: boolean;
    /** The forest fill's share the tier draws (default all). */
    fill?: number;
    /** Part C: the loaded island's ground (default the wild island's). */
    ground?: (x: number, z: number) => number;
};

/**
 * Moves the camera out of anything it is inside (and up over ground rising just round it), returning how far it
 * moved. Solid things push at once (the eye never sits inside a rock or a trunk); crowns ease it out over ~0.15 s,
 * so the view glides off the leaves instead of jumping. Anything the target is inside is ignored (looking at an
 * animal up in a crown).
 */
export function collideCamera(obstacles: CameraObstacles, camera: Vector3, target: Point, options: CollideOptions): number {
    const start = {x: camera.x, y: camera.y, z: camera.z};
    if (!options.diving) {
        // The ground round the eye, not only under it: a slope rising in front is kept off the near plane.
        const ring = Math.min(Math.max(options.clearance * 1.5, 0.15), 1.6);
        const groundAt = options.ground ?? heightAt;
        let ground = Math.max(groundAt(camera.x, camera.z), 0);
        for (let k = 0; k < 6; k++) {
            const angle = (k / 6) * Math.PI * 2;
            ground = Math.max(ground, Math.max(groundAt(camera.x + Math.cos(angle) * ring, camera.z + Math.sin(angle) * ring), 0) - ring * 0.35);
        }
        const floor = ground + options.clearance;
        if (camera.y < floor) camera.y += (floor - camera.y) * ease(options.dt, 0.08);
    }
    const margin = options.closeUp ? 0.06 : CAMERA_RADIUS;
    for (let pass = 0; pass < 2; pass++) {
        for (const obstacle of obstacles.near(camera.x, camera.z)) {
            if (obstacle.rank !== undefined && obstacle.rank >= (options.fill ?? 1)) continue;
            const solid = obstacle.kind !== "ellipsoid" || obstacle.solid;
            if (options.closeUp && !solid) continue;
            if (inside(obstacle, target, 0.05)) continue;
            const hit = penetration(obstacle, camera, margin);
            if (hit.depth <= 0) continue;
            if (obstacle.kind === "box" && obstacle.sight) {
                // A building of the town: toward what the eye looks at, gliding (about a quarter of a second), so the
                // view comes through the wall to its near side instead of cutting there.
                let out = sightExit(obstacle, camera, target, margin);
                // On through any other building box the line meets on its way out (a porch or a bay in front of the
                // wall): out of them all, not into the next, where the two pushed the eye to and fro and it rested in the wall.
                for (let hop = 0; out && hop < 4; hop++) {
                    const from: Point = out;
                    const next = obstacles.near(from.x, from.z).find((other) => other !== obstacle && other.kind === "box" && other.sight && !inside(other, target, 0.05) && inside(other, from, margin));
                    if (!next || next.kind !== "box") break;
                    out = sightExit(next, from, target, margin) ?? out;
                    if (out === from) break;
                }
                if (out && Math.hypot(out.x - target.x, out.y - target.y, out.z - target.z) >= SIGHT_NEAREST) {
                    const glide = ease(options.dt, 0.08);
                    camera.x += (out.x - camera.x) * glide;
                    camera.y += (out.y - camera.y) * glide;
                    camera.z += (out.z - camera.z) * glide;
                    continue;
                }
            }
            const k = solid ? 1 : ease(options.dt, 0.15);
            camera.x += hit.nx * hit.depth * k;
            camera.y += hit.ny * hit.depth * k;
            camera.z += hit.nz * hit.depth * k;
        }
    }
    if (!options.closeUp) {
        unstick(obstacles, camera, target, margin, options.ground ?? heightAt);
        liftForSight(obstacles, camera, target, options.dt, margin, options.ground ?? heightAt);
    }
    return Math.hypot(camera.x - start.x, camera.y - start.y, camera.z - start.z);
}

/** The town's building boxes (`sight`) a point is inside, grown by `grow`; not those the target is inside. */
function buildingsHolding(obstacles: CameraObstacles, p: Point, target: Point, grow: number): Box[] {
    const held: Box[] = [];
    for (const o of obstacles.near(p.x, p.z)) if (o.kind === "box" && o.sight && inside(o, p, grow) && !inside(o, target, 0.05)) held.push(o);
    return held;
}

/**
 * Still inside a building's box after both passes and in another's margin too (a porch in front of the wall: each box
 * pushed the eye out of itself into the other's margin, to and fro, and it came to rest in the wall): straight out to
 * the nearest point, past a side or over the top `margin` off or just under it (a balcony's slab, a shop's canopy:
 * boxes keep no margin below), over the ground, that is inside none of them.
 */
function unstick(obstacles: CameraObstacles, camera: Vector3, target: Point, margin: number, groundAt: (x: number, z: number) => number) {
    const held = buildingsHolding(obstacles, camera, target, 0);
    // (Inside one alone, it is on its way out: the glide toward the target, `sightExit`, is the design.)
    if (!held.length || buildingsHolding(obstacles, camera, target, margin + 0.02).length < 2) return;
    let best: Point | null = null;
    let bestD = Infinity;
    const off = margin + 0.01;
    for (const box of held) {
        const cos = Math.cos(box.rotation);
        const sin = Math.sin(box.rotation);
        const dx = camera.x - box.x;
        const dz = camera.z - box.z;
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        // (Back from the box's frame: the inverse turn.)
        const back = (x: number, z: number, y: number): Point => ({x: box.x + x * cos + z * sin, y, z: box.z - x * sin + z * cos});
        for (const p of [back(box.hx + off, lz, camera.y), back(-box.hx - off, lz, camera.y), back(lx, box.hz + off, camera.y), back(lx, -box.hz - off, camera.y), back(lx, lz, box.y1 + off), back(lx, lz, box.y0 - 0.01)]) {
            const d = Math.hypot(p.x - camera.x, p.y - camera.y, p.z - camera.z);
            if (d < bestD && p.y > Math.max(groundAt(p.x, p.z), 0) + 0.03 && !buildingsHolding(obstacles, p, target, 0).length) {
                best = p;
                bestD = d;
            }
        }
    }
    if (best) camera.set(best.x, best.y, best.z);
}

/** How near the eye a building must be to be lifted over for the view (m): one it was pushed against, not a street away. */
const SIGHT_LIFT_WITHIN = 2;
/** The highest the lift takes the eye (the controls' own least polar angle, rad from straight up). */
const SIGHT_LIFT_TOP = 0.12;

/** Where the line from `p` to `q` passes through `box` as drawn (no margin), away from its ends: its share in and out, or null. */
function crosses(box: Box, p: Point, q: Point): [number, number] | null {
    const cos = Math.cos(box.rotation);
    const sin = Math.sin(box.rotation);
    const local = (r: Point) => {
        const dx = r.x - box.x;
        const dz = r.z - box.z;
        return {x: dx * cos - dz * sin, y: r.y, z: dx * sin + dz * cos};
    };
    const a = local(p);
    const b = local(q);
    let t0 = 0.02;
    let t1 = 0.98;
    for (const [from, to, low, high] of [[a.x, b.x, -box.hx, box.hx], [a.y, b.y, box.y0, box.y1], [a.z, b.z, -box.hz, box.hz]] as const) {
        const d = to - from;
        if (Math.abs(d) < 1e-9) {
            if (from <= low || from >= high) return null;
            continue;
        }
        let u0 = (low - from) / d;
        let u1 = (high - from) / d;
        if (u0 > u1) [u0, u1] = [u1, u0];
        t0 = Math.max(t0, u0);
        t1 = Math.min(t1, u1);
        if (t0 >= t1) return null;
    }
    return [t0, t1];
}

/**
 * The eye pushed against a building with that building between it and what it looks at (an animal by a bay window,
 * the eye held by the bay's side: the view all wall): up round the target, at the same distance, to the lowest angle
 * from which the line is clear, gliding (about a tenth of a second), the way a person steps back and looks over.
 * Only a building within `SIGHT_LIFT_WITHIN` of the eye: a house a street away between the view and an animal stays.
 */
function liftForSight(obstacles: CameraObstacles, camera: Vector3, target: Point, dt: number, margin: number, groundAt: (x: number, z: number) => number) {
    const near: Box[] = [];
    for (const at of [camera, target]) for (const o of obstacles.near(at.x, at.z)) if (o.kind === "box" && o.sight && !near.includes(o) && !inside(o, target, 0.05)) near.push(o);
    if (!near.length) return;
    const blocked = (eye: Point) => {
        for (const box of near) if (inside(box, eye, SIGHT_LIFT_WITHIN) && crosses(box, eye, target)) return true;
        return false;
    };
    const glide = (p: Point) => {
        const k = ease(dt, 0.1);
        camera.set(camera.x + (p.x - camera.x) * k, camera.y + (p.y - camera.y) * k, camera.z + (p.z - camera.z) * k);
    };
    // (Inside one, it is on its way out toward the target: `sightExit`'s glide.)
    if (near.some((box) => inside(box, camera, 0)) || !blocked(camera)) return;
    const dx = camera.x - target.x;
    const dy = camera.y - target.y;
    const dz = camera.z - target.z;
    const r = Math.hypot(dx, dy, dz);
    if (r < 1e-3) return;
    const theta = Math.atan2(dx, dz);
    const phi = Math.acos(Math.min(Math.max(dy / r, -1), 1));
    for (let up = phi - 0.05; up >= SIGHT_LIFT_TOP - 1e-9; up -= 0.05) {
        const p = {x: target.x + r * Math.sin(up) * Math.sin(theta), y: target.y + r * Math.cos(up), z: target.z + r * Math.sin(up) * Math.cos(theta)};
        if (p.y < Math.max(groundAt(p.x, p.z), 0) + 0.03 || blocked(p)) continue;
        let clear = true;
        // (Clear of each building by a little: the collision's margin may then ease it the rest of the way out.)
        for (const box of near) if (inside(box, p, 0.1)) clear = false;
        if (!clear) continue;
        glide(p);
        return;
    }
    // No angle over it from here (an alley between two houses, the animal just behind one): along the line to the
    // building's far side, `margin` past it, as the eye comes through a wall it is inside (`sightExit`), when that is
    // still SIGHT_CLOSEST off the target and in nothing.
    let out = 0;
    for (const box of near) {
        const span = inside(box, camera, SIGHT_LIFT_WITHIN) ? crosses(box, camera, target) : null;
        if (span) out = Math.max(out, span[1]);
    }
    const k = Math.min(out + margin / r, 1);
    const p = {x: camera.x + (target.x - camera.x) * k, y: camera.y + (target.y - camera.y) * k, z: camera.z + (target.z - camera.z) * k};
    if (r * (1 - k) < SIGHT_CLOSEST || near.some((box) => inside(box, p, margin * 0.5)) || blocked(p)) return;
    glide(p);
}

/** The nearest the eye comes to its target past a building that hides it (m). */
const SIGHT_CLOSEST = 0.6;

/** The share of a gap closed in `dt` seconds by an exponential approach with time constant `tau` (1 when dt is 0: snap). */
export function ease(dt: number, tau: number): number {
    if (!(dt > 0)) return 1;
    return 1 - Math.exp(-Math.min(dt, 0.25) / tau);
}

/**
 * OrbitControls' damping is per frame: 0.075 at 60 Hz. The factor for this frame's dt, so the glide after a drag
 * lasts as long on a 120 Hz screen and at a throttled 30 fps as at 60.
 */
export function dampingFor(dt: number, at60 = 0.075): number {
    if (!(dt > 0)) return at60;
    const frames = Math.min(dt, 0.1) * 60;
    return 1 - Math.pow(1 - at60, frames);
}

/**
 * The view's reach over the world (FOLLOW-REACH, 2026-11-24). Unfollowed, the view's middle is kept over either island
 * or the strait between (a capsule from the wild island's centre to the town's, its radius growing from `r0` to `r1`
 * along it, plus `margin` out over the sea). Followed, the animal's own place counts as in reach too: the view's middle
 * may be anywhere within `FOLLOW_SLACK` m of it, so a flyer that soars out past the capsule (the frigatebird's thermal
 * circles, half outside it at 11:00) keeps the camera with it instead of being left behind after ~14 s. Either way the
 * middle never goes past `edge` m from the world's centre, where the sea is drawn to (`seaHalf` less a far view).
 * Returns the move back in, or null.
 */
export function viewReachPull(x: number, z: number, reach: {origin: {x: number; z: number}; r0: number; r1: number; margin: number; edge: number}, followed: {x: number; z: number} | null = null): {dx: number; dz: number} | null {
    let px = x;
    let pz = z;
    const near = followed !== null && Math.hypot(x - followed.x, z - followed.z) <= FOLLOW_SLACK;
    if (!near) {
        const o = reach.origin;
        const l2 = o.x * o.x + o.z * o.z || 1;
        const t = Math.min(Math.max((x * o.x + z * o.z) / l2, 0), 1);
        const cx = o.x * t;
        const cz = o.z * t;
        const radius = reach.r0 + (reach.r1 - reach.r0) * t + reach.margin;
        const d = Math.hypot(x - cx, z - cz);
        if (d > radius) {
            // Following, but more than the slack from it (a jump, a respawn): back to the nearer of the capsule and the animal's slack.
            const inCapsule = {x: cx + ((x - cx) * radius) / d, z: cz + ((z - cz) * radius) / d};
            if (followed) {
                const f = Math.hypot(x - followed.x, z - followed.z);
                const byAnimal = {x: followed.x + ((x - followed.x) * FOLLOW_SLACK) / f, z: followed.z + ((z - followed.z) * FOLLOW_SLACK) / f};
                const pick = Math.hypot(byAnimal.x - x, byAnimal.z - z) < Math.hypot(inCapsule.x - x, inCapsule.z - z) ? byAnimal : inCapsule;
                px = pick.x;
                pz = pick.z;
            } else {
                px = inCapsule.x;
                pz = inCapsule.z;
            }
        }
    }
    const r = Math.hypot(px, pz);
    if (r > reach.edge) {
        px *= reach.edge / r;
        pz *= reach.edge / r;
    }
    if (px === x && pz === z) return null;
    return {dx: px - x, dz: pz - z};
}

/**
 * How far out over the sea past the wild island the view's middle may go (m): the open ocean's margin, or a soaring
 * seabird's reach past its place if that is more (p2 ocean, FOLLOW-REACH). None on v1 (the compact island in its own sea).
 */
export function wildSeaMargin(wild: boolean): number {
    return wild ? Math.max(OCEAN_VIEW_MARGIN, SEA_FLIGHT_REACH) : 0;
}

/**
 * The view's reach with the wild island alone (no town: the story stage, the record view, the golden and test pages): a
 * disc round the centre, out over the sea by the same margin as the islands mode's wild end (ARK-SLOW 12-21: with no
 * margin the view's middle stopped at WORLD_RADIUS, 270 m on v3, short of the south beaches at ~280 m).
 */
export function singleIslandReach(worldRadius: number, wild: boolean, edge: number) {
    return {origin: {x: 0, z: 0}, r0: worldRadius, r1: worldRadius, margin: wildSeaMargin(wild), edge};
}

/** How far the view's middle may be from a followed animal before the reach pulls it (m): the follow's own lead and lag. */
export const FOLLOW_SLACK = 12;

/** The sea plane's half width (m), per world: `terrain.ts` draws it this size round the world's centre. */
export function seaHalf(world: "v1" | "v2" | "v3"): number {
    return world === "v1" ? 2000 : 6000;
}

/** The furthest the view's middle may be from the world's centre (m): the sea's edge less the camera's farthest reach and the fog beyond. */
export function worldEdge(world: "v1" | "v2" | "v3"): number {
    return seaHalf(world) - CAMERA_RANGE.far * 3;
}

/**
 * Following an animal: the target moves toward where it is (and a little ahead, by its speed), closing the gap with
 * a time constant instead of a fixed share per frame. Returns the step to add to both the target and the camera.
 */
export class FollowSmoother {
    private last: Point | null = null;
    private velocity = {x: 0, y: 0, z: 0};

    reset() {
        this.last = null;
        this.velocity = {x: 0, y: 0, z: 0};
    }

    step(target: Point, aim: Point, dt: number, tau = 0.14): Point {
        if (this.last && dt > 0) {
            const k = ease(dt, 0.3);
            this.velocity.x += ((aim.x - this.last.x) / dt - this.velocity.x) * k;
            this.velocity.y += ((aim.y - this.last.y) / dt - this.velocity.y) * k;
            this.velocity.z += ((aim.z - this.last.z) / dt - this.velocity.z) * k;
        }
        this.last = {x: aim.x, y: aim.y, z: aim.z};
        // A lead of one time constant cancels the lag of an exponential follow at constant speed; capped (a teleport, a respawn).
        const lead = Math.hypot(this.velocity.x, this.velocity.z) < 12 ? tau : 0;
        const k = ease(dt, tau);
        return {
            x: (aim.x + this.velocity.x * lead - target.x) * k,
            y: (aim.y + this.velocity.y * lead * 0.5 - target.y) * k,
            z: (aim.z + this.velocity.z * lead - target.z) * k
        };
    }
}

/**
 * A mouse wheel's notch glides: the native event is held back and handed to OrbitControls in shrinking parts over
 * about 0.15 s (its zoom is multiplicative, so the parts add up to the same zoom, and zoom-to-cursor still aims at
 * the pointer). Trackpads and pinches (small deltas, many events) pass straight through.
 */
export class WheelGlide {
    private pending = 0;
    private at = {clientX: 0, clientY: 0, ctrlKey: false};
    private readonly synthetic = new WeakSet<Event>();
    private readonly onWheel: (event: WheelEvent) => void;

    constructor(private readonly target: HTMLElement, threshold = 40) {
        this.onWheel = (event: WheelEvent) => {
            if (this.synthetic.has(event)) return;
            const delta = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaMode === 2 ? event.deltaY * 400 : event.deltaY;
            if (Math.abs(delta) < threshold || event.ctrlKey) {
                // A trackpad or a pinch: already smooth. Anything held back goes first, so the order is kept.
                this.flush();
                return;
            }
            event.preventDefault();
            event.stopImmediatePropagation();
            this.pending += delta;
            this.at = {clientX: event.clientX, clientY: event.clientY, ctrlKey: event.ctrlKey};
            // The first part now, so the wheel answers at once.
            this.dispatch(delta * 0.3);
        };
        target.addEventListener("wheel", this.onWheel, {capture: true, passive: false});
    }

    /** Still gliding (the frame loop keeps drawing every frame). */
    get active(): boolean {
        return Math.abs(this.pending) > 0.5;
    }

    step(dt: number) {
        if (!this.active) return;
        const part = Math.abs(this.pending) < 3 ? this.pending : this.pending * ease(dt, 0.06);
        this.dispatch(part);
    }

    private flush() {
        if (this.active) this.dispatch(this.pending);
        this.pending = 0;
    }

    private dispatch(delta: number) {
        this.pending -= delta;
        if (Math.abs(delta) < 0.01) return;
        const event = new WheelEvent("wheel", {deltaY: delta, deltaMode: 0, clientX: this.at.clientX, clientY: this.at.clientY, ctrlKey: this.at.ctrlKey, bubbles: true, cancelable: true});
        this.synthetic.add(event);
        this.target.dispatchEvent(event);
    }

    dispose() {
        this.target.removeEventListener("wheel", this.onWheel, {capture: true});
        this.pending = 0;
    }
}
