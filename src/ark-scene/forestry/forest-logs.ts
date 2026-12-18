/**
 * What a felled tree leaves (p5 humans quality pass): once it is down, the tree's own mesh goes (its buttressed foot
 * stays as the stump: `forest-render.ts`) and the trunk above the cut lies where it fell, a bark log with its pale cut
 * ends and growth rings, its crown's limbs cut off and lying at its top end with the wilting leaves. Fresh sawdust round
 * each stump. As the logs are hauled, the crew stacks them, bucked into lengths, in a neat pile at the stand's edge, which
 * stays until the planting crew comes (trucked away). Instanced draws, filled each frame from the shared Ark day.
 */

import {BufferAttribute, BufferGeometry, Color, Group, IcosahedronGeometry, InstancedMesh, MeshStandardMaterial} from "three";
import {uploadDrawn} from "@/ark-scene/streaming/bounds";
import {fillInstances, MAX_DUST, MAX_LEAVES, MAX_LIMBS, MAX_LOGS, MAX_PILE, TAPER, type ForestPieces} from "@/ark-scene/forestry/forest-pieces";

export {logLength} from "@/ark-scene/forestry/forest-pieces";

/** A log of unit length along +x and unit radius at its butt (x = 0), tapering to `TAPER` at its top: bark round it, the cut ends' rings. */
export function logGeometry(): BufferGeometry {
    const sides = 14;
    const positions: number[] = [];
    const colours: number[] = [];
    const index: number[] = [];
    // (Grey-brown, as the island's trunks: furrows darker.)
    const bark = new Color("#7a6c5c");
    const barkDark = new Color("#4a3f34");
    const c = new Color();
    const push = (x: number, y: number, z: number, col: Color) => {
        positions.push(x, y, z);
        colours.push(col.r, col.g, col.b);
        return positions.length / 3 - 1;
    };
    // The bark (three rings along, a little uneven: furrows by vertex colour).
    const along = [0, 0.5, 1];
    const base = positions.length / 3;
    for (const x of along) {
        const r = 1 + (TAPER - 1) * x;
        for (let s = 0; s <= sides; s++) {
            const a = (s / sides) * Math.PI * 2;
            const furrow = 0.96 + 0.04 * Math.sin(a * 7 + x * 3);
            c.copy(bark).lerp(barkDark, 0.5 + 0.5 * Math.sin(a * 11 + x * 5));
            push(x, Math.cos(a) * r * furrow, Math.sin(a) * r * furrow, c);
        }
    }
    for (let i = 0; i < along.length - 1; i++) {
        for (let s = 0; s < sides; s++) {
            const a = base + i * (sides + 1) + s;
            const b = a + sides + 1;
            index.push(a, a + 1, b, a + 1, b + 1, b);
        }
    }
    // The cut ends: the pale sapwood, rings darker toward the heart, a thin bark rim.
    const rings: Array<[number, string]> = [[0, "#9c7444"], [0.3, "#caa46c"], [0.45, "#b88f58"], [0.62, "#d9ba84"], [0.8, "#cfab74"], [0.93, "#e2c995"], [1, "#4e3b2a"]];
    for (const end of [0, 1]) {
        const r0 = end ? TAPER : 1;
        const start = positions.length / 3;
        for (const [rr, colour] of rings) {
            c.set(colour);
            if (rr === 0) {
                push(end, 0, 0, c);
                continue;
            }
            for (let s = 0; s < sides; s++) {
                const a = (s / sides) * Math.PI * 2;
                push(end, Math.cos(a) * r0 * rr, Math.sin(a) * r0 * rr, c);
            }
        }
        for (let s = 0; s < sides; s++) {
            const a = start + 1 + s, b = start + 1 + ((s + 1) % sides);
            if (end) index.push(start, a, b);
            else index.push(start, b, a);
        }
        for (let ring = 1; ring < rings.length - 1; ring++) {
            for (let s = 0; s < sides; s++) {
                const a = start + 1 + (ring - 1) * sides + s;
                const b = start + 1 + (ring - 1) * sides + ((s + 1) % sides);
                const a2 = a + sides, b2 = b + sides;
                if (end) index.push(a, a2, b2, a, b2, b);
                else index.push(a, b2, a2, a, b, b2);
            }
        }
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    g.setAttribute("color", new BufferAttribute(new Float32Array(colours), 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
}

/** A limb: unit length along +x, unit radius at its foot, tapering to a point-ish end. */
export function limbGeometry(): BufferGeometry {
    const g = logGeometry();
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const k = 1 - 0.7 * x;
        p.setY(i, p.getY(i) * k);
        p.setZ(i, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    return g;
}

/** Sawdust: a thin disc with a ragged rim (unit radius), pale. */
function dustGeometry(): BufferGeometry {
    const spokes = 16;
    const positions: number[] = [0, 0.02, 0];
    const colours: number[] = [];
    const pale = new Color("#d8bf8c");
    const dark = new Color("#a98a5c");
    colours.push(pale.r, pale.g, pale.b);
    const index: number[] = [];
    const c = new Color();
    for (let ring = 1; ring <= 2; ring++) {
        for (let s = 0; s < spokes; s++) {
            const a = (s / spokes) * Math.PI * 2;
            const r = ring === 1 ? 0.55 : 0.85 + 0.25 * Math.sin(a * 5) * Math.cos(a * 3);
            positions.push(Math.cos(a) * r, ring === 1 ? 0.015 : 0, Math.sin(a) * r);
            c.copy(pale).lerp(dark, ring === 1 ? 0.15 : 0.55);
            colours.push(c.r, c.g, c.b);
        }
    }
    for (let s = 0; s < spokes; s++) index.push(0, 1 + ((s + 1) % spokes), 1 + s);
    for (let s = 0; s < spokes; s++) {
        const a = 1 + s, b = 1 + ((s + 1) % spokes);
        index.push(a, b, b + spokes, a, b + spokes, a + spokes);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    g.setAttribute("color", new BufferAttribute(new Float32Array(colours), 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
}

/** A clump of leaves: a ragged ball (a subdivided icosahedron pushed in and out), unit size. */
function clumpGeometry(): BufferGeometry {
    const g = new IcosahedronGeometry(1, 1);
    const pos = g.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const k = 0.7 + 0.45 * Math.abs(Math.sin(x * 9.1 + y * 5.3) * Math.cos(z * 7.7 - y * 3.1));
        pos.setXYZ(i, x * k, y * k, z * k);
    }
    g.computeVertexNormals();
    return g;
}

function mesh(geometry: BufferGeometry, material: MeshStandardMaterial, max: number, name: string): InstancedMesh {
    const im = new InstancedMesh(geometry, material, max);
    im.count = 0;
    im.frustumCulled = false;
    im.castShadow = true;
    im.receiveShadow = true;
    im.name = name;
    return im;
}

export class ForestLogs {
    readonly group = new Group();
    private readonly material = new MeshStandardMaterial({vertexColors: true, roughness: 0.92});
    private readonly leafMaterial = new MeshStandardMaterial({color: 0xffffff, roughness: 0.9});
    private readonly dustMaterial = new MeshStandardMaterial({vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3});
    private readonly logs: InstancedMesh;
    private readonly limbs: InstancedMesh;
    private readonly leaves: InstancedMesh;
    private readonly dust: InstancedMesh;
    private readonly pile: InstancedMesh;

    constructor() {
        const log = logGeometry();
        this.logs = mesh(log, this.material, MAX_LOGS, "forest-logs");
        this.pile = mesh(log, this.material, MAX_PILE, "forest-log-pile");
        this.limbs = mesh(limbGeometry(), this.material, MAX_LIMBS, "forest-limbs");
        this.leaves = mesh(clumpGeometry(), this.leafMaterial, MAX_LEAVES, "forest-slash");
        this.dust = mesh(dustGeometry(), this.dustMaterial, MAX_DUST, "forest-sawdust");
        this.dust.castShadow = false;
        this.group.add(this.logs, this.pile, this.limbs, this.leaves, this.dust);
    }

    /** A frame: what logging leaves on the ground now (`forest-pieces.ts`, placed by `ForestGround`). */
    update(pieces: ForestPieces) {
        fillInstances(this.logs, pieces.logs);
        fillInstances(this.limbs, pieces.limbs);
        fillInstances(this.leaves, pieces.leaves);
        for (let i = 0; i < pieces.leaves.n; i++) this.leaves.setColorAt(i, pieces.leafColours[i]);
        if (this.leaves.instanceColor) uploadDrawn(this.leaves.instanceColor, pieces.leaves.n);
        fillInstances(this.dust, pieces.dust);
        fillInstances(this.pile, pieces.pile);
    }

    dispose() {
        for (const im of [this.logs, this.limbs, this.leaves, this.dust]) im.geometry.dispose();
        this.material.dispose();
        this.leafMaterial.dispose();
        this.dustMaterial.dispose();
        this.group.removeFromParent();
    }
}
