/**
 * What logging leaves on the ground (p5 humans; AnimalDex decision 379): the stumps of the felled trees (until the
 * planters grub them out) and the stand's
 * bared earth (churned soil and sawdust, greening back as the saplings grow). One instanced draw for every stump and one
 * small mesh per stand in play (at most two or three at a time), built when a stand comes into play and dropped after.
 * The trees themselves (falling, saplings) are `forest-trees.ts`, through `AssetTrees.setOverride`; once down, the
 * trunk above the cut is a log of `forest-logs.ts` (the tree's own mesh, buttresses and all, goes: the stump keeps them).
 */

import {BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, InstancedMesh, Mesh, MeshStandardMaterial} from "three";
import {type Logging} from "@/ark-scene/positions/forestry";
import {bareness} from "@/ark-scene/forestry/forest-state";
import {ForestLogs} from "@/ark-scene/forestry/forest-logs";
import {FIN_REACH, FINS, fillInstances, ForestPieces, forestPieces, MAX_STUMPS, type GroundAt, type StandTree} from "@/ark-scene/forestry/forest-pieces";

export type {GroundAt, StandTree};

/** A stump (unit radius, unit height, foot at y 0): drawn, and the walkers' surface (`ark-control/forest.ts`). */
export function stumpGeometry(): BufferGeometry {
    // A short tapered cylinder: bark on the side, the pale cut on top with its rings darker toward the bark.
    const g = new CylinderGeometry(0.92, 1.08, 1, 9, 1, false);
    g.translate(0, 0.5, 0);
    const pos = g.getAttribute("position");
    const colours = new Float32Array(pos.count * 3);
    const bark = new Color("#5a4632");
    const cut = new Color("#c9a978");
    const c = new Color();
    for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const r = Math.hypot(pos.getX(i), pos.getZ(i));
        if (y > 0.99) c.copy(cut).lerp(bark, Math.max(0, r - 0.7) * 1.6);
        else c.copy(bark).multiplyScalar(0.8 + 0.25 * y);
        colours.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute("color", new BufferAttribute(colours, 3));
    return g;
}

/**
 * A buttressed emergent's stump (unit trunk radius, unit height): the cut trunk and its fins, each a thin plank-like
 * wall curving down from the cut to the ground `FIN_REACH` radii out. Fin k at angle k·2π/FINS.
 */
export function buttressGeometry(): BufferGeometry {
    const positions: number[] = [];
    const colours: number[] = [];
    const index: number[] = [];
    // (The emergents' pale grey bark.)
    const bark = new Color("#a39b8d");
    const barkDark = new Color("#7a7366");
    const cut = new Color("#cfae7b");
    const c = new Color();
    const push = (x: number, y: number, z: number, col: Color) => {
        positions.push(x, y, z);
        colours.push(col.r, col.g, col.b);
        return positions.length / 3 - 1;
    };
    // The trunk's drum (sides, then its cut top with the rings).
    const sides = 14;
    const base = positions.length / 3;
    for (const y of [0, 1]) for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        c.copy(bark).lerp(barkDark, 0.5 + 0.5 * Math.sin(a * 9));
        push(Math.cos(a) * (y ? 1 : 1.15), y, Math.sin(a) * (y ? 1 : 1.15), c);
    }
    for (let s = 0; s < sides; s++) index.push(base + s, base + sides + 1 + s, base + s + 1, base + s + 1, base + sides + 1 + s, base + sides + 2 + s);
    const top = push(0, 1, 0, c.set("#a07a4a"));
    const ring = positions.length / 3;
    for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        push(Math.cos(a) * 0.92, 1, Math.sin(a) * 0.92, cut);
    }
    for (let s = 0; s < sides; s++) index.push(top, ring + ((s + 1) % sides), ring + s);
    // The fins.
    const steps = 6;
    for (let k = 0; k < FINS; k++) {
        const a = (k / FINS) * Math.PI * 2 + 0.2 * Math.sin(k * 2.3);
        const ca = Math.cos(a), sa = Math.sin(a);
        const px = -sa, pz = ca;
        const start = positions.length / 3;
        for (let i = 0; i <= steps; i++) {
            const f = i / steps;
            const r = 0.7 + (FIN_REACH - 0.7) * f * (0.85 + 0.15 * Math.sin(k * 1.7));
            const y = Math.max((1 - f) ** 1.8 * 0.98, 0.0);
            const half = 0.17 * (1 - f) + 0.05;
            c.copy(bark).lerp(barkDark, f * 0.5);
            for (const side of [-1, 1]) push(ca * r + px * half * side, -0.05, sa * r + pz * half * side, c);
            for (const side of [-1, 1]) push(ca * r + px * half * side * 0.6, y, sa * r + pz * half * side * 0.6, c);
        }
        for (let i = 0; i < steps; i++) {
            const v = start + i * 4, w = v + 4;
            // (Vertices per step: bottom −, bottom +, top −, top +.)
            index.push(v, v + 2, w, w, v + 2, w + 2);
            index.push(v + 1, w + 1, v + 3, w + 1, w + 3, v + 3);
            index.push(v + 2, v + 3, w + 2, w + 2, v + 3, w + 3);
        }
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    g.setAttribute("color", new BufferAttribute(new Float32Array(colours), 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
}

/** A stand's bare earth: a disc over the ground, its rim fading into the forest floor. */
function earthGeometry(g: Logging, ground: GroundAt): BufferGeometry {
    const rings = 7;
    const spokes = 28;
    const reach = g.stand.r + 1.6;
    const positions: number[] = [];
    const colours: number[] = [];
    const index: number[] = [];
    // Churned forest soil with paler sawdust in it: darker than the beaches' sand, lighter than the leaf litter.
    const soil = new Color("#4f3d2a");
    const dust = new Color("#7a6243");
    const c = new Color();
    positions.push(g.stand.x, ground(g.stand.x, g.stand.z) + 0.05, g.stand.z);
    colours.push(soil.r, soil.g, soil.b, 1);
    for (let ring = 1; ring <= rings; ring++) {
        const rr = (ring / rings) * reach;
        for (let s = 0; s < spokes; s++) {
            const a = (s / spokes) * Math.PI * 2;
            const wobble = 1 + 0.08 * Math.sin(a * 3 + g.k) + 0.05 * Math.sin(a * 7 + g.k * 1.7);
            const x = g.stand.x + Math.cos(a) * rr * wobble;
            const z = g.stand.z + Math.sin(a) * rr * wobble;
            positions.push(x, ground(x, z) + 0.05, z);
            c.copy(soil).lerp(dust, 0.35 + 0.35 * Math.sin(a * 5 + ring * 2.3 + g.k));
            const edge = ring / rings;
            colours.push(c.r, c.g, c.b, edge > 0.72 ? Math.max(0, 1 - (edge - 0.72) / 0.28) : 1);
        }
    }
    for (let s = 0; s < spokes; s++) index.push(0, 1 + ((s + 1) % spokes), 1 + s);
    for (let ring = 1; ring < rings; ring++) {
        for (let s = 0; s < spokes; s++) {
            const a = 1 + (ring - 1) * spokes + s;
            const b = 1 + (ring - 1) * spokes + ((s + 1) % spokes);
            const a2 = a + spokes;
            const b2 = b + spokes;
            index.push(a, b, b2, a, b2, a2);
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(colours), 4));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return geometry;
}

export class ForestGround {
    readonly group = new Group();
    private readonly stumps: InstancedMesh;
    /** The buttressed emergents' stumps (their fins kept). */
    private readonly buttresses: InstancedMesh;
    private readonly earthMaterial = new MeshStandardMaterial({vertexColors: true, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: DoubleSide});
    private readonly earths = new Map<number, Mesh>();
    /** The felled trunks, their limbs, the sawdust and the stacked pile (`forest-logs.ts`). */
    private readonly logs: ForestLogs;
    /** What logging leaves on the ground now (`forest-pieces.ts`), drawn here and stood on (`pieces`). */
    private readonly placed = new ForestPieces();

    constructor(private readonly ground: GroundAt) {
        this.stumps = new InstancedMesh(stumpGeometry(), new MeshStandardMaterial({vertexColors: true, roughness: 0.9}), MAX_STUMPS);
        this.stumps.count = 0;
        this.stumps.frustumCulled = false;
        this.stumps.castShadow = true;
        this.stumps.receiveShadow = true;
        this.stumps.name = "forest-stumps";
        this.buttresses = new InstancedMesh(buttressGeometry(), this.stumps.material, MAX_STUMPS);
        this.buttresses.count = 0;
        this.buttresses.frustumCulled = false;
        this.buttresses.castShadow = true;
        this.buttresses.receiveShadow = true;
        this.buttresses.name = "forest-buttress-stumps";
        this.logs = new ForestLogs();
        this.group.add(this.stumps, this.buttresses, this.logs.group);
    }

    /** A frame: the stands in play at `day` and the trees in them (their feet and trunk radii). */
    update(loggings: readonly Logging[], trees: readonly StandTree[], day: number) {
        // The bared earth: one disc per stand in play, faded by how bare it is now.
        const live = new Set<number>();
        for (const g of loggings) {
            live.add(g.k);
            let earth = this.earths.get(g.k);
            if (!earth) {
                earth = new Mesh(earthGeometry(g, this.ground), this.earthMaterial.clone());
                earth.name = `forest-earth:${g.k}`;
                earth.receiveShadow = true;
                earth.renderOrder = 1;
                this.earths.set(g.k, earth);
                this.group.add(earth);
            }
            const bare = bareness(g, day);
            (earth.material as MeshStandardMaterial).opacity = 0.8 * bare;
            earth.visible = bare > 0.01;
        }
        this.earths.forEach((earth, k) => {
            if (live.has(k)) return;
            earth.geometry.dispose();
            (earth.material as MeshStandardMaterial).dispose();
            this.group.remove(earth);
            this.earths.delete(k);
        });
        // The stumps, the logs, their limbs and the pile: placed by `forestPieces`, as the walkers' terrain stands on them.
        forestPieces(loggings, trees, day, this.ground, this.placed);
        fillInstances(this.stumps, this.placed.stumps);
        fillInstances(this.buttresses, this.placed.buttresses);
        this.logs.update(this.placed);
    }

    /** What logging leaves on the ground as last drawn (`update`). */
    get pieces(): ForestPieces {
        return this.placed;
    }

    dispose() {
        this.stumps.geometry.dispose();
        this.buttresses.geometry.dispose();
        (this.stumps.material as MeshStandardMaterial).dispose();
        this.earths.forEach((earth) => {
            earth.geometry.dispose();
            (earth.material as MeshStandardMaterial).dispose();
        });
        this.earthMaterial.dispose();
        this.logs.dispose();
    }
}
