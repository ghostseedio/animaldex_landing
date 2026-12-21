/**
 * What a behaviour recipe shows near the camera (`behaviour-recipes.ts`), drawn only close by: the catch or the
 * nest material it carries (in its beak, mouth or feet, on its chest), the splash, dirt or dust it throws up,
 * the holes, mounds and hollows it leaves (fading), a nest growing (only until the props lane's nests are wired),
 * the ambient fish it chases (a small school that splits round it) and insects it snaps at, and a murmuration's
 * ambient flockmates round the catalogue starlings. Every animal's position is the schedule's (the same far
 * away); this only adds detail.
 *
 * The quarry (`recipe-hunt.ts`): the one creature a hunt goes after, drawn where the engine has it: a grasshopper
 * that hops off ahead of a cat's rush (a puff of dust where it lands), a moth or fly that a swallow twists after, a fish
 * that swims in under a heron's bill or bolts ahead of a seal. Kept to a pixel or so far off, like the swarms.
 *
 * Ambient creatures only: the fish, insects and flockmates here are decoration, never catalogue animals.
 */

import {
    BufferAttribute,
    BufferGeometry,
    Color,
    CylinderGeometry,
    DynamicDrawUsage,
    Euler,
    Group,
    InstancedMesh,
    LineBasicMaterial,
    LineSegments,
    Matrix4,
    MeshStandardMaterial,
    NormalBlending,
    Points,
    PointsMaterial,
    Quaternion,
    SphereGeometry,
    Vector3
} from "three";
import {EMERGENCE_AMBIENT, emergencePoint, MARK_SECONDS, MURMURATION_AMBIENT, murmurationPoint, ROOST_AMBIENT, roostPoint, swarmPoint, type Flock, type RecipeAct, type RecipeMark} from "@/ark-scene/behaviour-recipes";
import {quarrySize, type QuarryNow} from "@/ark-scene/recipe-hunt";
import {hashString} from "@/ark-scene/world";

/** ARK-SLOW 12-21: the largest a shaken-off drop (or any of the scene's particles here) is drawn: this share of the view's height (~27 px on a 900 px view). */
export const DROP_MAX_SHARE = 0.03;

export type RecipeActor = {id: string; x: number; y: number; z: number; yaw: number; pitch: number; length: number; height: number; act: RecipeAct};
export type RecipeNest = {id: string; x: number; y: number; z: number; size: number; stage: number; material: string};

const ITEM_KINDS = ["fish", "twig", "grass", "clump", "nut", "stone", "worm", "insect", "shellfish"] as const;
type ItemKind = (typeof ITEM_KINDS)[number];
const ITEM_COLOURS: Record<ItemKind, string> = {fish: "#b9c4cc", twig: "#6e5235", grass: "#c9b46a", clump: "#5e4630", nut: "#7a4e2a", stone: "#8d8a84", worm: "#b97a6f", insect: "#2b2620", shellfish: "#6f5d6e"};
const MATERIAL_ITEM: Record<string, ItemKind> = {twigs: "twig", bark: "twig", reeds: "grass", grass: "grass", mud: "clump", moss: "clump", leaves: "clump", hair: "clump", feathers: "clump", seaweed: "clump", lichen: "clump", saliva: "clump", silk: "clump", sand: "clump", pebbles: "stone", bubbles: "clump"};
const MATERIAL_COLOURS: Record<string, string> = {twigs: "#6e5235", bark: "#6b4a2f", reeds: "#9c9a52", grass: "#c2ad62", mud: "#5c4630", moss: "#5d7040", leaves: "#6a7a3a", hair: "#7b6650", feathers: "#e6e0d4", seaweed: "#4c5a2e", lichen: "#a9b48c", saliva: "#d8cfb8", silk: "#e8e8e0", sand: "#cdb98a", pebbles: "#8d8a84", bubbles: "#e9f2f2"};
const FX_COLOURS: Record<string, string> = {splash: "#eef6f8", spray: "#f2f8fa", bubbles: "#dff0f4", dirt: "#6b5236", dust: "#c9b08a", mud: "#4e3b28", chips: "#d8c49c", sand: "#d9c595"};

/** p3 (shake): the shaken drops' colour (one, shared: the particles only read it). */
const SHAKE_DROP = new Color("#6fa9d6");
/** p3 (shake): the most drop streaks drawn at once. */
const MAX_STREAKS = 320;

const MAX_ITEMS = 48;
const MAX_FISH = 160;
const MAX_MARKS = 96;
/** SIG3: how long a wallow's mud stays wet at full size from the wallow's start (s), about its longest bury. */
const MUD_SECONDS = 60;
const MAX_TWIGS = 600;
const MAX_FLOCK = MURMURATION_AMBIENT;
const MAX_PARTICLES = 900;
const SWARM_INSECTS = 90;
const CLUSTER_BUGS = 40;
const MAX_INSECTS = SWARM_INSECTS * 4;
const MAX_BATS = EMERGENCE_AMBIENT * 2;
/** Signature wave 2 (birds): a roost's ambient birds, in flight and perched (a roost or two in view). */
const MAX_ROOST = ROOST_AMBIENT * 3;
const MAX_QUARRY = 64;
const NEST_TWIGS = 44;

/**
 * A small bird in flight, about 1 m across (scaled to a starling's size): two swept wings with a little dihedral, and a
 * body as a vertical diamond, so it has a silhouette from the side as well as from below. Nose along +z.
 */
function chevronGeometry(): BufferGeometry {
    const g = new BufferGeometry();
    const p = [
        // Wings
        0, 0, 0.45, -0.55, 0.12, -0.15, 0, 0, -0.05,
        0, 0, 0.45, 0, 0, -0.05, 0.55, 0.12, -0.15,
        // Body (vertical diamond, both faces)
        0, 0, 0.5, 0, 0.12, 0, 0, 0, -0.45,
        0, 0, 0.5, 0, -0.12, 0, 0, 0, -0.45,
        0, 0, 0.5, 0, 0, -0.45, 0, 0.12, 0,
        0, 0, 0.5, 0, 0, -0.45, 0, -0.12, 0
    ];
    g.setAttribute("position", new BufferAttribute(new Float32Array(p), 3));
    g.computeVertexNormals();
    return g;
}

type Particle = {x: number; y: number; z: number; vx: number; vy: number; vz: number; born: number; life: number; colour: Color; size: number; /** p3 (shake): a falling drop drawn with its short streak. */ streak?: boolean};

export class RecipeScene {
    readonly root = new Group();
    private readonly items: Record<ItemKind, InstancedMesh>;
    private readonly fish: InstancedMesh;
    private readonly marks: {hole: InstancedMesh; mound: InstancedMesh; hollow: InstancedMesh; mud: InstancedMesh};
    /**
     * SIG3: the drawn ground at a point (its height and normal), set by the scene: a flat mark lies on it, tilted to its
     * slope (a wallow's mud on a bank stood level at its middle, above the ground downhill, like a plate).
     */
    ground: ((x: number, z: number) => {y: number; nx: number; ny: number; nz: number}) | null = null;
    /** Lane SIG12: a species' own colours from its model's skin, most of it first (`herd-specks.ts` textureTones), or null while its model is not in: a roost's crowd is drawn in them. */
    roostTones: ((slug: string) => string[] | null) | null = null;
    private readonly twigs: InstancedMesh;
    private readonly flock: InstancedMesh;
    private readonly insects: InstancedMesh;
    private readonly bats: InstancedMesh;
    /** A roost's ambient birds: on the wing (a dark chevron), perched (a body and a head). */
    private readonly roostFlying: InstancedMesh;
    private readonly roostBodies: InstancedMesh;
    private readonly roostHeads: InstancedMesh;
    /** The quarry: grasshoppers, moths and flies, fish. */
    private readonly hoppers: InstancedMesh;
    private readonly fliers: InstancedMesh;
    private readonly quarryFish: InstancedMesh;
    private readonly points: Points;
    /** p3 (shake): each shaken drop's short motion streak (drawn only while there are drops). */
    private readonly streaks: LineSegments;
    private readonly particles: Particle[] = [];
    private readonly emitted = new Map<string, number>();
    private readonly matrix = new Matrix4();
    private readonly quat = new Quaternion();
    private readonly euler = new Euler(0, 0, 0, "YXZ");
    private readonly v = new Vector3();
    private readonly s = new Vector3();
    private readonly colour = new Color();
    /** Where chasers are now (for the reef lane's schools to split round): position and reach. */
    chasers: Array<{x: number; y: number; z: number; r: number}> = [];
    /** p3 (shake): the droplets an animal shakes off (off on the low tier and with reduced motion: the scene sets it). */
    droplets = true;

    constructor() {
        this.root.name = "ark-recipes";
        const make = (geometry: BufferGeometry, colour: string, count: number, roughness = 0.7) => {
            const mesh = new InstancedMesh(geometry, new MeshStandardMaterial({color: colour, roughness, metalness: 0}), count);
            mesh.instanceMatrix.setUsage(DynamicDrawUsage);
            mesh.count = 0;
            mesh.frustumCulled = false;
            this.root.add(mesh);
            return mesh;
        };
        const sphere = new SphereGeometry(0.5, 10, 6);
        const rod = new CylinderGeometry(0.5, 0.5, 1, 5, 1).rotateX(Math.PI / 2);
        this.items = {
            fish: make(sphere, ITEM_COLOURS.fish, MAX_ITEMS, 0.35),
            twig: make(rod, ITEM_COLOURS.twig, MAX_ITEMS),
            grass: make(rod, ITEM_COLOURS.grass, MAX_ITEMS),
            clump: make(sphere, ITEM_COLOURS.clump, MAX_ITEMS, 0.9),
            nut: make(sphere, ITEM_COLOURS.nut, MAX_ITEMS),
            stone: make(sphere, ITEM_COLOURS.stone, MAX_ITEMS),
            worm: make(rod, ITEM_COLOURS.worm, MAX_ITEMS),
            insect: make(sphere, ITEM_COLOURS.insect, MAX_ITEMS),
            shellfish: make(sphere, ITEM_COLOURS.shellfish, MAX_ITEMS)
        };
        this.fish = make(sphere, "#b8c6cf", MAX_FISH, 0.35);
        const disc = new CylinderGeometry(0.5, 0.5, 0.02, 14, 1);
        const dome = new SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
        this.marks = {hole: make(disc, "#2a2118", MAX_MARKS, 1), mound: make(dome, "#6a5236", MAX_MARKS, 1), hollow: make(disc, "#8a7556", MAX_MARKS, 1), mud: make(disc, "#2b2016", MAX_MARKS, 0.18)};
        this.twigs = make(rod, "#6e5235", MAX_TWIGS, 0.95);
        this.flock = make(chevronGeometry(), "#1f2024", MAX_FLOCK, 0.8);
        (this.flock.material as MeshStandardMaterial).side = 2;
        // Pale, a little lit: a swarm is seen by its wings catching the light (dark specks vanish against dusk ground).
        this.insects = make(new SphereGeometry(0.5, 5, 3), "#e8e2cf", MAX_INSECTS, 0.6);
        (this.insects.material as MeshStandardMaterial).emissive.set("#5a564b");
        // Dark brown (a little lighter than black, so the stream reads over grass as well as against the sky).
        this.bats = make(chevronGeometry(), "#3a2e27", MAX_BATS, 0.85);
        (this.bats.material as MeshStandardMaterial).side = 2;
        // Signature wave 2 (birds): a communal roost's birds: each drawn in its tone (instance colour), its size set per bird.
        this.roostFlying = make(chevronGeometry(), "#ffffff", MAX_ROOST, 0.85);
        (this.roostFlying.material as MeshStandardMaterial).side = 2;
        this.roostBodies = make(new SphereGeometry(0.5, 8, 5), "#ffffff", MAX_ROOST, 0.85);
        this.roostHeads = make(new SphereGeometry(0.5, 7, 4), "#ffffff", MAX_ROOST, 0.85);
        // A grasshopper: a long body, nose along +z (scaled to its length); a moth or fly: a tiny chevron with its wings
        // beating; a fish: a long silvery body.
        this.hoppers = make(new SphereGeometry(0.5, 8, 5), "#93b44c", MAX_QUARRY, 0.7);
        (this.hoppers.material as MeshStandardMaterial).emissive.set("#2a3412");
        this.fliers = make(chevronGeometry(), "#d9cfb4", MAX_QUARRY, 0.7);
        (this.fliers.material as MeshStandardMaterial).side = 2;
        (this.fliers.material as MeshStandardMaterial).emissive.set("#3d3a32");
        this.quarryFish = make(new SphereGeometry(0.5, 10, 6), "#c4cfd6", MAX_QUARRY, 0.3);
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new BufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3).setUsage(DynamicDrawUsage));
        geometry.setAttribute("color", new BufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3).setUsage(DynamicDrawUsage));
        geometry.setDrawRange(0, 0);
        this.points = new Points(geometry, new PointsMaterial({size: 0.05, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, blending: NormalBlending, sizeAttenuation: true}));
        this.points.frustumCulled = false;
        // p3 (shake): every particle a round, soft-edged dot, not the square GL point.
        // (ARK-SLOW 12-21, LONGFORM-1's otter climbing out of the water in a close-up: a drop a few centimetres from the lens
        // grew to the GPU's largest point, a huge dark square. A drop is never drawn bigger than DROP_MAX_SHARE of the view and fades out
        // within the last 0.6 m before the lens, as the undergrowth does.)
        (this.points.material as PointsMaterial).onBeforeCompile = (shader) => {
            shader.vertexShader = shader.vertexShader
                .replace("#include <common>", "#include <common>\nvarying float vArkLens;")
                .replace("#include <logdepthbuf_vertex>", `#include <logdepthbuf_vertex>\ngl_PointSize = min(gl_PointSize, scale * ${(DROP_MAX_SHARE * 2).toFixed(3)});\nvArkLens = smoothstep(0.15, 0.6, -mvPosition.z);`);
            shader.fragmentShader = shader.fragmentShader
                .replace("#include <common>", "#include <common>\nvarying float vArkLens;")
                .replace("#include <color_fragment>", "#include <color_fragment>\n{ float rr = length(gl_PointCoord - 0.5); if (rr > 0.5) discard; diffuseColor.a *= (1.0 - smoothstep(0.32, 0.5, rr)) * vArkLens; }");
        };
        this.root.add(this.points);
        const lines = new BufferGeometry();
        lines.setAttribute("position", new BufferAttribute(new Float32Array(MAX_STREAKS * 6), 3).setUsage(DynamicDrawUsage));
        lines.setAttribute("color", new BufferAttribute(new Float32Array(MAX_STREAKS * 6), 3).setUsage(DynamicDrawUsage));
        lines.setDrawRange(0, 0);
        this.streaks = new LineSegments(lines, new LineBasicMaterial({vertexColors: true, transparent: true, opacity: 0.75, depthWrite: false}));
        this.streaks.frustumCulled = false;
        this.streaks.visible = false;
        this.root.add(this.streaks);
    }

    private put(mesh: InstancedMesh, x: number, y: number, z: number, yaw: number, pitch: number, roll: number, sx: number, sy: number, sz: number, colour?: string) {
        const i = mesh.count;
        if (i >= mesh.instanceMatrix.count) return;
        this.euler.set(pitch, yaw, roll);
        this.quat.setFromEuler(this.euler);
        this.matrix.compose(this.v.set(x, y, z), this.quat, this.s.set(sx, sy, sz));
        mesh.setMatrixAt(i, this.matrix);
        if (colour) mesh.setColorAt(i, this.colour.set(colour));
        mesh.count = i + 1;
    }

    /**
     * This frame's actors (animals in a recipe act close by, with where they are drawn), the marks and nests near the
     * camera, the render clock (s) and the world clock (epoch s).
     */
    update(actors: RecipeActor[], marks: RecipeMark[], nests: RecipeNest[], now: number, epoch: number, camera: {x: number; y: number; z: number}, extraFlocks: Flock[] = []) {
        for (const kind of ITEM_KINDS) this.items[kind].count = 0;
        this.fish.count = 0;
        this.twigs.count = 0;
        this.flock.count = 0;
        this.insects.count = 0;
        this.bats.count = 0;
        this.roostFlying.count = 0;
        this.roostBodies.count = 0;
        this.roostHeads.count = 0;
        this.hoppers.count = 0;
        this.fliers.count = 0;
        this.quarryFish.count = 0;
        for (const m of Object.values(this.marks)) m.count = 0;
        this.chasers = [];
        const flocks = new Map<string, NonNullable<RecipeAct["flock"]>>();
        for (const f of extraFlocks) flocks.set(`${f.kind ?? "murmuration"}#${f.seed}#${f.t0}`, f);
        for (const a of actors) {
            const act = a.act;
            const fx = Math.sin(a.yaw);
            const fz = Math.cos(a.yaw);
            if (act.flock) flocks.set(`${act.flock.kind ?? "murmuration"}#${act.flock.seed}#${act.flock.t0}`, act.flock);
            // What it carries.
            if (act.carry) {
                const kind: ItemKind = act.carry.item === "material" ? MATERIAL_ITEM[act.carry.material ?? "twigs"] ?? "twig" : act.carry.item === "seed" ? "nut" : act.carry.item === "stick" ? "twig" : (act.carry.item as ItemKind);
                const colour = act.carry.item === "material" ? MATERIAL_COLOURS[act.carry.material ?? "twigs"] : undefined;
                const at = act.carry.at;
                const reach = at === "feet" ? 0.1 : at === "back" || at === "chest" ? 0 : 0.52;
                // (A bird's bill is near the top of its drawn height, its neck up; a mammal's mouth a little lower: the
                // rig's head bone would be exact, `act.quarry` is where the catch was made.)
                const up = at === "feet" ? -0.05 : at === "back" ? 1 : at === "chest" ? 0.5 : at === "beak" ? 0.8 : 0.62;
                const x = a.x + fx * a.length * reach;
                const z = a.z + fz * a.length * reach;
                const y = a.y + a.height * up - Math.sin(a.pitch) * a.length * reach;
                const l = a.length;
                const wiggle = kind === "fish" || kind === "worm" ? Math.sin(now * 14 + hashString(a.id)) * 0.35 : 0;
                // (The fish it caught, at the quarry's own size: `quarrySize`.)
                if (kind === "fish") {
                    const f = quarrySize("fish", l);
                    this.put(this.items.fish, x, y, z, a.yaw + Math.PI / 2 + wiggle, 0, 0, f * 0.22, f * 0.3, f);
                }
                else if (kind === "twig" || kind === "grass") this.put(this.items[kind], x, y, z, a.yaw + Math.PI / 2 + 0.3, 0.2, 0, Math.max(l * 0.025, 0.004), Math.max(l * 0.025, 0.004), Math.min(Math.max(l * 0.7, 0.08), 1.2), colour);
                else if (kind === "worm") this.put(this.items.worm, x, y - l * 0.06, z, a.yaw + wiggle, 1.1, 0, Math.max(l * 0.02, 0.004), Math.max(l * 0.02, 0.004), Math.max(l * 0.35, 0.05));
                // (An insect at its own size, a grasshopper's or a moth's, crossways in the mouth or bill: not scaled to the hunter.)
                else if (kind === "insect") this.put(this.items.insect, x, y, z, a.yaw + Math.PI / 2, 0, 0, 0.012, 0.012, 0.04, "#7b8a3c");
                else this.put(this.items[kind], x, y, z, a.yaw, 0, 0, Math.max(l * 0.12, 0.015), Math.max(l * 0.1, 0.012), Math.max(l * 0.12, 0.015), colour);
            }
            // The quarry it is after (one creature, fleeing it: `recipe-hunt.ts`).
            if (act.quarry) this.drawQuarry(act.quarry, a, now, epoch, camera);
            // The ambient prey round it: a small school that splits round the chaser, or insects in the air (the quarry
            // stands in for the insects when there is one).
            if (act.prey && !(act.catch?.ok && act.u > 0.6) && !(act.quarry && act.prey.kind === "insect")) {
                const p = act.prey.at;
                const seed = hashString(`${act.episode}#prey`);
                if (act.prey.kind === "fish" || act.prey.kind === "shellfish") {
                    this.chasers.push({x: a.x, y: a.y, z: a.z, r: Math.max(a.length * 2.5, 0.8)});
                    const count = act.prey.kind === "fish" ? 14 : 5;
                    const size = Math.min(Math.max(a.length * 0.12, 0.04), 0.22);
                    for (let i = 0; i < count; i++) {
                        const angle = (i / count) * Math.PI * 2 + now * (0.6 + (seed % 7) * 0.05) + (i % 3) * 0.4;
                        const ring = size * (2.2 + (i % 4) * 0.8);
                        let x = p.x + Math.cos(angle) * ring;
                        let y = p.y + Math.sin(angle * 2 + i) * size * 1.2;
                        let z = p.z + Math.sin(angle) * ring;
                        // The school splits round the chaser: each fish pushed away from it, more the closer it is.
                        const dx = x - a.x;
                        const dy = y - a.y;
                        const dz = z - a.z;
                        const d = Math.hypot(dx, dy, dz) || 1;
                        const push = Math.max(1.6 * Math.max(a.length, 0.3) - d, 0) / d;
                        x += dx * push;
                        y += dy * push * 0.5;
                        z += dz * push;
                        // Under the surface, above the bed (the prey's point is on the bed in the shallows).
                        y = Math.min(y, -0.04);
                        if (p.y < -0.05) y = Math.max(y, p.y + size * 0.4);
                        if (act.prey.kind === "shellfish") y = Math.min(y, p.y);
                        this.put(this.fish, x, y, z, angle + Math.PI, 0, 0, size * 0.25, size * 0.35, size, act.prey.kind === "shellfish" ? "#6f5d6e" : undefined);
                    }
                } else if (act.prey.kind === "insect") {
                    for (let i = 0; i < 6; i++) {
                        const t = now * (2 + i * 0.3) + i;
                        this.put(this.items.insect, p.x + Math.sin(t) * 0.25, p.y + Math.sin(t * 1.7) * 0.15, p.z + Math.cos(t * 1.3) * 0.25, 0, 0, 0, 0.012, 0.012, 0.012);
                    }
                }
            }
            // Splashes, dirt and dust: once at a step's start or end, a stream while it lasts.
            // p3 (shake): water shaken off (`water-shake.ts`): a spray of drops flung out from its back and sides while it shakes.
            if (act.fx?.kind === "shake") {
                const last = this.emitted.get(act.fx.id);
                if (this.droplets && (last === undefined || now - last > 0.05 || now < last)) {
                    this.emitted.set(act.fx.id, now);
                    this.shed(a, now, hashString(act.fx.id) + Math.round(now * 20));
                }
            } else if (act.fx) {
                const f = act.fx;
                const last = this.emitted.get(f.id);
                const due = f.when === "during" ? last === undefined || now - last > 0.12 : last === undefined && (f.when === "start" || act.u > 0.9);
                if (due) {
                    this.emitted.set(f.id, now);
                    const at = f.during ? {x: a.x + fx * a.length * 0.3, y: Math.max(a.y, f.kind === "splash" || f.kind === "spray" ? 0 : a.y), z: a.z + fz * a.length * 0.3} : f.at;
                    this.burst(f.kind, at.x, at.y, at.z, a.length, f.during ? 4 : 18, now, hashString(f.id));
                }
            }
        }
        if (this.emitted.size > 400) {
            const stale: string[] = [];
            this.emitted.forEach((t, k) => {
                if (now - t > 30) stale.push(k);
            });
            for (const k of stale) this.emitted.delete(k);
        }
        // Holes, mounds and hollows: shrinking into the ground over their time.
        for (const m of marks) {
            const left = (m.to - epoch) / MARK_SECONDS;
            if (left <= 0 || epoch < m.from) continue;
            const k = Math.min(left * 1.5, 1);
            const size = m.size * (0.6 + 0.4 * k);
            if (m.kind === "mound" || m.kind === "pit") this.put(this.marks.mound, m.x, m.y - 0.01, m.z, 0, 0, 0, size, size * 0.35 * k, size);
            else {
                // (On the drawn ground and along its slope; a wallow's wet mud spreads over its first seconds, stays while
                // the animal is in it, and dries away over five minutes after.)
                const g = this.ground?.(m.x, m.z) ?? null;
                const age = epoch - m.from;
                if (m.kind === "mud" && age > MUD_SECONDS + 300) continue;
                const mud = m.kind === "mud" ? Math.min(age / 4, 1) * Math.min(Math.max(1 - (age - MUD_SECONDS) / 300, 0), 1) : 1;
                const s = m.kind === "mud" ? m.size * mud : size;
                if (s <= 0.01) continue;
                const lift = m.kind === "mud" ? 0.003 : 0.004;
                const up = g ? {x: g.nx, y: Math.max(g.ny, 0.2), z: g.nz} : {x: 0, y: 1, z: 0};
                const y = g ? g.y : m.y;
                this.put(this.marks[m.kind === "hole" ? "hole" : m.kind === "mud" ? "mud" : "hollow"], m.x + up.x * lift, y + up.y * lift, m.z + up.z * lift, 0, Math.atan2(up.z, up.y), -Math.atan2(up.x, up.y), s, m.kind === "mud" ? 0.25 : 1, s);
            }
        }
        // Nests growing (until the props lane's own are wired): twigs laid round a bowl, base first, in build order.
        for (const n of nests) {
            const count = Math.round(NEST_TWIGS * Math.min(Math.max(n.stage, 0), 1));
            const seed = hashString(n.id);
            for (let i = 0; i < count; i++) {
                const f = i / NEST_TWIGS;
                const angle = i * 2.39996 + (seed % 100) * 0.01;
                const r = n.size * (0.25 + 0.75 * Math.min(f * 1.6, 1));
                const y = n.y + n.size * 0.35 * Math.max(f - 0.35, 0);
                this.put(this.twigs, n.x + Math.cos(angle) * r, y, n.z + Math.sin(angle) * r, angle + 1.2 + ((seed >> (i % 16)) & 3) * 0.2, 0.15 - 0.3 * ((i * 7) % 3) * 0.5, 0, n.size * 0.07, n.size * 0.07, n.size * (0.9 + 0.3 * ((i * 13) % 5) / 5), MATERIAL_COLOURS[n.material] ?? MATERIAL_COLOURS.twigs);
            }
        }
        // A murmuration's ambient flockmates, round the catalogue starlings in it (only near enough to see).
        let drawn = 0;
        const seen = new Set<string>();
        for (const flock of Array.from(flocks.values())) {
            const kind = flock.kind ?? "murmuration";
            // One drawing per swarm or roost, whichever of its catalogue animals reported it.
            if (seen.has(`${kind}#${flock.seed}`)) continue;
            seen.add(`${kind}#${flock.seed}`);
            const away = Math.hypot(flock.centre.x - camera.x, flock.centre.z - camera.z);
            if (kind === "swarm" || kind === "cluster") {
                if (away > 35) continue;
                const n = kind === "cluster" ? CLUSTER_BUGS : SWARM_INSECTS;
                for (let i = 0; i < n && this.insects.count < MAX_INSECTS; i++) {
                    const p = swarmPoint(flock.centre, flock.seed, i, epoch, kind === "cluster");
                    // A few millimetres to a centimetre or two; never under a pixel or so far off.
                    const size = Math.max(kind === "cluster" ? 0.012 : 0.012, Math.hypot(p.x - camera.x, p.y - camera.y, p.z - camera.z) * 0.0022);
                    // (A cluster's bugs are dark red-brown; a swarm's are pale.)
                    this.put(this.insects, p.x, p.y, p.z, 0, 0, 0, size, size * (kind === "cluster" ? 0.6 : 1), size * 1.5, kind === "cluster" ? "#3a1a12" : "#ffffff");
                }
                continue;
            }
            if (kind === "bats") {
                if (away > 160) continue;
                for (let i = 0; i < EMERGENCE_AMBIENT && this.bats.count < MAX_BATS; i++) {
                    const p = emergencePoint(flock.centre, flock.seed, i, epoch);
                    if (!p) continue;
                    const flap = Math.sin(now * 22 + i * 1.7);
                    const size = Math.max(0.32, Math.hypot(p.x - camera.x, p.y - camera.y, p.z - camera.z) * 0.0045);
                    this.put(this.bats, p.x, p.y, p.z, p.yaw, 0, flap * 0.25, size * 1.2, size * (1 + 0.8 * flap), size * 0.8);
                }
                continue;
            }
            if (kind === "roost") {
                // Its roost-mates: only near enough to see (a roost is a crown; far off it is the catalogue birds alone).
                if (away > 90) continue;
                const length = Math.min(Math.max(flock.length ?? 0.2, 0.08), 0.7);
                const tone = flock.tone === "dark" ? ["#26252a", "#34312f", "#1e1f24"] : ["#6a5846", "#7a6a52", "#5a4c3e"];
                // (Lane SIG12: in its species' own colours once its model is in: a galah's grey back and pink head, an
                // amazon's green; the body the skin's main colour, the head its next.)
                const own = flock.slug ? this.roostTones?.(flock.slug) ?? null : null;
                for (let i = 0; i < ROOST_AMBIENT; i++) {
                    const p = roostPoint(flock.centre, flock.seed, i, epoch, flock.t0, flock.spread, flock.perches);
                    if (!p) continue;
                    const colour = own?.length ? own[0] : tone[i % tone.length];
                    const headColour = own?.length ? own[Math.min(1, own.length - 1)] : colour;
                    // (Never under a few pixels far off, a little different in size from bird to bird.)
                    const size = Math.max(length * (0.9 + 0.2 * ((i * 7) % 5) / 5), Math.hypot(p.x - camera.x, p.y - camera.y, p.z - camera.z) * 0.004);
                    if (p.perched) {
                        // A body, its head forward and up, the tail's end behind.
                        const sin = Math.sin(p.yaw);
                        const cos = Math.cos(p.yaw);
                        this.put(this.roostBodies, p.x, p.y + size * 0.3, p.z, p.yaw, 0.35, 0, size * 0.42, size * 0.4, size * 0.85, colour);
                        this.put(this.roostHeads, p.x + sin * size * 0.3, p.y + size * 0.52, p.z + cos * size * 0.3, p.yaw, 0, 0, size * 0.24, size * 0.24, size * 0.28, headColour);
                    } else {
                        const flap = Math.sin(now * 22 + i * 1.7);
                        this.put(this.roostFlying, p.x, p.y, p.z, p.yaw, p.pitch, flap * 0.3, size * 0.9, size * (0.7 + 0.6 * flap), size * 0.9, colour);
                    }
                }
                continue;
            }
            if (away > 320) continue;
            const k = Math.min(Math.min(epoch - flock.t0, flock.t1 - epoch) / 40, 1);
            for (let i = 0; i < MURMURATION_AMBIENT && drawn < MAX_FLOCK; i++, drawn++) {
                const p = murmurationPoint(flock.centre, flock.seed, 1000 + i, epoch);
                const q = murmurationPoint(flock.centre, flock.seed, 1000 + i, epoch + 0.15);
                // In from the roost and back down to it at the window's ends.
                const y = flock.centre.y + (p.y - flock.centre.y) * k;
                const flap = 0.55 + 0.45 * Math.sin(now * 16 + i);
                // A starling's size close by; far off, never smaller than a few pixels (so the flock reads as a cloud).
                const size = Math.max(0.22, Math.hypot(p.x - camera.x, y - camera.y, p.z - camera.z) * 0.0042);
                // Banking as it turns (seen edge-on, a flat bird would vanish), the wings beating.
                this.put(this.flock, p.x, y, p.z, Math.atan2(q.x - p.x, q.z - p.z), -Math.atan2(q.y - p.y, Math.hypot(q.x - p.x, q.z - p.z) || 1e-3), Math.sin(now * 0.9 + i) * 0.8, size * (0.6 + 0.4 * flap), size * (1 + 0.6 * flap), size);
            }
        }
        for (const mesh of this.meshes()) {
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        }
    }

    private meshes(): InstancedMesh[] {
        return [...Object.values(this.items), this.fish, this.twigs, this.flock, this.insects, this.bats, this.roostFlying, this.roostBodies, this.roostHeads, this.hoppers, this.fliers, this.quarryFish, ...Object.values(this.marks)];
    }

    /**
     * One quarry: its body at its true size (never under a pixel or so from the camera), turned along its way; an escaped
     * one shrinks away as it hides in the grass or swims off. A hopper's landings throw a little dust; a fish bolting near
     * the surface a little spray; a fish is a chaser's for the reef's schools too.
     */
    private drawQuarry(q: QuarryNow, a: RecipeActor, now: number, epoch: number, camera: {x: number; y: number; z: number}) {
        const away = Math.hypot(q.x - camera.x, q.y - camera.y, q.z - camera.z);
        const k = q.alpha;
        if (k <= 0.01) return;
        if (q.look === "hopper") {
            const size = Math.max(q.size, away * 0.0024) * k;
            // Nose up as it leaps, level on the ground.
            this.put(this.hoppers, q.x, q.y, q.z, q.yaw, -0.6 * q.air, 0, size * 0.28, size * 0.3, size);
            if (q.since !== null && q.since < 0.12) {
                const id = `${q.id}#land#${Math.round((epoch - q.since) * 20)}`;
                if (!this.emitted.has(id)) {
                    this.emitted.set(id, now);
                    this.burst("dust", q.x, q.y, q.z, Math.max(q.size * 6, 0.12), 5, now, hashString(id));
                }
            }
        } else if (q.look === "flier") {
            const size = Math.max(q.size, away * 0.0026) * k;
            const flap = Math.sin(q.air * Math.PI * 2);
            this.put(this.fliers, q.x, q.y, q.z, q.yaw, 0, flap * 0.4, size * (0.7 + 0.5 * flap), size * (1 + 0.6 * flap), size * 0.8);
        } else {
            const size = Math.max(q.size, away * 0.0018) * k;
            const wiggle = Math.sin(now * (q.phase === "flee" ? 22 : 9) + hashString(q.id)) * 0.25;
            this.put(this.quarryFish, q.x, q.y, q.z, q.yaw + wiggle, 0, 0, size * 0.22, size * 0.3, size);
            this.chasers.push({x: a.x, y: a.y, z: a.z, r: Math.max(a.length * 2.5, 0.8)});
            if (q.since !== null && q.since < 0.1 && q.y > -0.25) {
                const id = `${q.id}#bolt`;
                if (!this.emitted.has(id)) {
                    this.emitted.set(id, now);
                    this.burst("spray", q.x, 0, q.z, Math.max(q.size * 3, 0.1), 6, now, hashString(id));
                }
            }
        }
    }

    /**
     * p3 (shake): drops off a shaking body: from along its back at about two thirds of its height, flung out sideways
     * (the way the body swings) and a little up, then falling; a few each twentieth of a second.
     */
    private shed(a: RecipeActor, now: number, seed: number) {
        const length = Math.min(Math.max(a.length, 0.15), 2.5);
        const height = Math.max(Math.min(a.height, length * 1.6), 0.08);
        let s = seed >>> 0 || 1;
        const random = () => {
            s ^= s << 13;
            s ^= s >>> 17;
            s ^= s << 5;
            return ((s >>> 0) % 10007) / 10007;
        };
        const fx = Math.sin(a.yaw);
        const fz = Math.cos(a.yaw);
        const count = length < 0.6 ? 3 : 7;
        for (let i = 0; i < count; i++) {
            if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
            const along = (random() - 0.6) * length * 0.8;
            const side = random() < 0.5 ? -1 : 1;
            const out = (0.9 + random() * 1.3) * Math.sqrt(length);
            const sx = fz * side;
            const sz = -fx * side;
            const x = a.x + fx * along + sx * length * 0.12;
            const z = a.z + fz * along + sz * length * 0.12;
            this.particles.push({x, y: a.y + height * (0.5 + random() * 0.3), z, vx: sx * out + fx * (random() - 0.5) * 0.6, vy: 0.6 + random() * 1.1, vz: sz * out + fz * (random() - 0.5) * 0.6, born: now, life: 0.55 + random() * 0.25, colour: SHAKE_DROP, size: length, streak: true});
        }
    }

    private burst(kind: string, x: number, y: number, z: number, length: number, count: number, now: number, seed: number) {
        const colour = new Color(FX_COLOURS[kind] ?? FX_COLOURS.dust);
        const scale = Math.min(Math.max(length, 0.1), 2);
        let s = seed >>> 0 || 1;
        const random = () => {
            s ^= s << 13;
            s ^= s >>> 17;
            s ^= s << 5;
            return ((s >>> 0) % 10007) / 10007;
        };
        for (let i = 0; i < count; i++) {
            if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
            const a = random() * Math.PI * 2;
            const out = (0.4 + random()) * scale;
            const wet = kind === "splash" || kind === "spray";
            const rise = kind === "bubbles" ? 0.3 : wet ? (1.6 + random() * 1.6) * Math.sqrt(scale) : kind === "dust" ? 0.3 + random() * 0.3 : (0.8 + random()) * Math.sqrt(scale);
            this.particles.push({x, y, z, vx: Math.cos(a) * out * (wet ? 0.8 : 0.5), vy: rise, vz: Math.sin(a) * out * (wet ? 0.8 : 0.5), born: now, life: kind === "dust" ? 1.6 : kind === "bubbles" ? 2 : 0.9, colour, size: scale});
        }
    }

    /** Moves the particles (render clock seconds). */
    step(now: number) {
        const position = this.points.geometry.getAttribute("position") as BufferAttribute;
        const color = this.points.geometry.getAttribute("color") as BufferAttribute;
        const line = this.streaks.geometry.getAttribute("position") as BufferAttribute;
        const lineColour = this.streaks.geometry.getAttribute("color") as BufferAttribute;
        let n = 0;
        let m = 0;
        for (let i = this.particles.length - 1; i >= 0; i--) if (now - this.particles[i].born > this.particles[i].life) this.particles.splice(i, 1);
        for (const p of this.particles) {
            const t = now - p.born;
            const fall = p.vy > 0.5 ? 4.9 : 0.4;
            position.setXYZ(n, p.x + p.vx * t, p.y + p.vy * t - fall * t * t, p.z + p.vz * t);
            // p3 (shake): its streak back along its arc (where it was 40 ms ago).
            if (p.streak && m < MAX_STREAKS) {
                const b = Math.max(t - 0.04, 0);
                line.setXYZ(m * 2, p.x + p.vx * t, p.y + p.vy * t - fall * t * t, p.z + p.vz * t);
                line.setXYZ(m * 2 + 1, p.x + p.vx * b, p.y + p.vy * b - fall * b * b, p.z + p.vz * b);
                lineColour.setXYZ(m * 2, p.colour.r, p.colour.g, p.colour.b);
                lineColour.setXYZ(m * 2 + 1, p.colour.r, p.colour.g, p.colour.b);
                m++;
            }
            const fade = 1 - t / p.life;
            color.setXYZ(n, p.colour.r * fade + (1 - fade) * 0.5, p.colour.g * fade + (1 - fade) * 0.5, p.colour.b * fade + (1 - fade) * 0.5);
            n++;
        }
        position.needsUpdate = true;
        color.needsUpdate = true;
        this.points.geometry.setDrawRange(0, n);
        this.streaks.visible = m > 0;
        if (m > 0) {
            line.needsUpdate = true;
            lineColour.needsUpdate = true;
        }
        this.streaks.geometry.setDrawRange(0, m * 2);
        (this.points.material as PointsMaterial).size = 0.09;
    }

    clear() {
        this.particles.length = 0;
        this.emitted.clear();
        for (const mesh of this.meshes()) mesh.count = 0;
    }

    dispose() {
        for (const mesh of this.meshes()) {
            mesh.geometry.dispose();
            (mesh.material as MeshStandardMaterial).dispose();
            mesh.dispose();
        }
        this.points.geometry.dispose();
        (this.points.material as PointsMaterial).dispose();
        this.streaks.geometry.dispose();
        (this.streaks.material as LineBasicMaterial).dispose();
    }
}
