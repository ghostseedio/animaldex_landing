/**
 * BEE HOMES drawn (the owner, 12-05: "do bees have hives?"): the homes' shapes (an apiary's Langstroth hives, the giant
 * honey bees' open comb under its curtain of bees, a cavity's mouth in a trunk, a stingless bees' resin tube, a carpenter
 * bees' bores in dead wood) and the colony's own bees round them near the camera (guards on the landing, the traffic,
 * the curtain's shimmering wave, the waggle dancers: `bee-colony-bees.ts`). Used by the town's renderer and the wild's
 * props, each in its own frame (the homes given in that frame).
 */
import {BufferGeometry, Color, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, Object3D, SphereGeometry, type Material} from "three";
import {beeFlies, type BeeHome} from "@/ark-scene/bee-colonies";
import {COLONY_BEES, colonyBee, combFace} from "@/ark-scene/bee-colony-bees";
import {merge, paint, place, propMaterial} from "@/ark-scene/props/kit";
import {hiveBox, hollow} from "@/ark-scene/props/shapes";

/** How near the camera a home's own bees are drawn (m): the traffic and guards, the curtain, the dancers. */
export const COLONY_REACH = {bees: 40, curtain: 32, dancers: 16};

/**
 * A giant honey bees' comb under its curtain: one flat, vertical sheet, half an ellipse hung from its top edge (`half`
 * either side, `drop` deep), both faces a golden-brown carpet of bees several deep (a lens, thickest where they
 * cluster low in the middle: `combFace`), its face +z. Lumpy with bodies; the comb's pale wax only at the very top.
 */
export function openCombGeometry(half: number, drop: number): BufferGeometry {
    const sheet = new SphereGeometry(1, 48, 24, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    const position = sheet.getAttribute("position");
    for (let i = 0; i < position.count; i++) {
        const across = position.getX(i);
        const down = -position.getY(i);
        const side = Math.sign(position.getZ(i)) || 1;
        // (The carpet of bodies: a fine lumpiness over the lens.)
        const lumps = 0.006 * Math.sin(across * 57 + down * 23) * Math.sin(down * 61 - across * 19);
        position.setXYZ(i, across * half, -down * drop, side * (combFace(across, down) + (Math.abs(position.getZ(i)) > 0.02 ? lumps : 0)));
    }
    sheet.computeVertexNormals();
    return paint(sheet, new Color("#a8782c"), (y, i, x) => {
        // (Bodies packed head up: amber and dark bands down the carpet, broken up bee by bee.)
        const mottle = 0.7 + 0.22 * Math.sin(y * 140 + Math.sin(x * 37) * 3) + 0.14 * Math.sin(x * 211 + y * 23) * Math.sin(y * 173 - x * 41) + 0.06 * ((i * 7) % 3);
        // (The top edge where the comb is fixed: old wax, darker.)
        return y > -0.04 ? 0.55 : mottle;
    });
}

/** A stingless bees' entrance: a short tube of resin and wax out of a small hole, its axis along +z. */
export function resinTubeGeometry(): BufferGeometry {
    const tube = new CylinderGeometry(0.024, 0.036, 0.1, 10, 1, true);
    tube.rotateX(Math.PI / 2);
    const mouth = new SphereGeometry(0.018, 8, 6);
    mouth.scale(1, 1, 0.3);
    return merge([paint(place(tube, 0, 0, 0.05), new Color("#6b4a26"), (y, i) => 0.85 + 0.2 * ((i % 5) / 5)), paint(place(mouth, 0, 0, 0.1), new Color("#120c07")), hollow(0.06)]);
}

/** A worker as the colony's own bees are drawn: amber and dark bands, a little larger than life (22 mm), its head to +z. */
export function colonyBeeGeometry(): BufferGeometry {
    const body = new SphereGeometry(0.0055, 6, 4);
    body.scale(1, 0.85, 2);
    const wings = new SphereGeometry(0.004, 5, 3);
    wings.scale(1.4, 0.12, 1.1);
    return merge([paint(body, new Color("#a8711e"), (_, i, __, z) => (Math.sin(z * 900) > 0.2 ? 0.3 : 1) * (0.9 + (i % 3) * 0.05)), paint(place(wings, 0, 0.0045, -0.002), new Color("#8f969c"))]);
}

/** The homes' shapes (their frame), the colony's bees, and the per-frame update. */
export type BeeHomesDrawn = {group: Group; update: (eye: {x: number; y: number; z: number}, epoch: number, hours: number) => void; dispose: () => void};

/**
 * The homes drawn: `hives` (an apiary's boxes: foot and turn) and the homes' combs and mouths, in one frame; the
 * colony's bees round each home near `eye` (same frame) each frame.
 */
export function drawBeeHomes(homes: readonly BeeHome[], hives: ReadonlyArray<{x: number; y: number; z: number; rot: number}>, options: {material?: Material} = {}): BeeHomesDrawn {
    const group = new Group();
    group.name = "bee-homes";
    const material = options.material ?? propMaterial();
    const own = !options.material;
    const geometries: BufferGeometry[] = [];
    const add = (geometry: BufferGeometry, x: number, y: number, z: number, turn: number, shadow = false) => {
        geometries.push(geometry);
        const mesh = new Mesh(geometry, material);
        mesh.position.set(x, y, z);
        mesh.rotation.y = turn;
        mesh.castShadow = shadow;
        mesh.receiveShadow = true;
        mesh.name = "bee-home";
        group.add(mesh);
    };
    if (hives.length) {
        const box = hiveBox();
        geometries.push(box);
        const set = new InstancedMesh(box, material, hives.length);
        set.name = "bee-hives";
        const m = new Matrix4();
        const o = new Object3D();
        hives.forEach((h, i) => {
            o.position.set(h.x, h.y, h.z);
            o.rotation.set(0, h.rot, 0);
            o.updateMatrix();
            set.setMatrixAt(i, m.copy(o.matrix));
        });
        set.castShadow = true;
        set.receiveShadow = true;
        group.add(set);
    }
    for (const home of homes) {
        const door = home.entrances[0];
        if (!door) continue;
        const turn = Math.atan2(door.nx, door.nz);
        if (home.form === "open_comb") for (const comb of home.combs ?? []) add(openCombGeometry(comb.half, comb.drop), comb.x, comb.y, comb.z, Math.atan2(comb.nx, comb.nz), true);
        else if (home.form === "cavity") add(hollow(0.06, true), door.x, door.y, door.z, turn);
        else if (home.form === "resin_hollow") add(resinTubeGeometry(), door.x - door.nx * 0.1, door.y, door.z - door.nz * 0.1, turn);
    }
    // The colony's own bees: one set for every home, filled each frame for the homes near the camera.
    const most = homes.reduce((s, h) => {
        const c = COLONY_BEES[h.form];
        return s + c.guards + c.traffic + c.curtain + c.dancers;
    }, 0);
    const beeGeometry = colonyBeeGeometry();
    geometries.push(beeGeometry);
    const bees = new InstancedMesh(beeGeometry, material, Math.max(most, 1));
    bees.name = "bee-colonies";
    bees.count = 0;
    bees.frustumCulled = false;
    group.add(bees);
    const o = new Object3D();
    const update = (eye: {x: number; y: number; z: number}, epoch: number, hours: number) => {
        let n = 0;
        if (!Number.isNaN(eye.x)) {
            for (const home of homes) {
                const at = home.combs?.[0] ?? home.entrances[0];
                if (!at) continue;
                const d = Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z);
                if (d > COLONY_REACH.bees) continue;
                const c = COLONY_BEES[home.form];
                const day = beeFlies(home.slug, hours);
                const roles: Array<["guard" | "traffic" | "curtain" | "dancer", number]> = [
                    ["guard", c.guards],
                    ["traffic", day ? c.traffic : 0],
                    ["curtain", d < COLONY_REACH.curtain ? c.curtain : 0],
                    ["dancer", day && d < COLONY_REACH.dancers ? c.dancers : 0]
                ];
                for (const [role, count] of roles) {
                    for (let i = 0; i < count; i++) {
                        const b = colonyBee(home, role, i, epoch);
                        o.position.set(b.x + b.nx * b.lift * 0.025, b.y, b.z + b.nz * b.lift * 0.025);
                        // (On the comb a bee's head is up the comb, its back to the camera's side: pitched to the face.)
                        if (role === "curtain" || role === "dancer") o.rotation.set(-Math.PI / 2 + b.lift * 0.9, b.yaw, Math.PI, "YXZ");
                        else o.rotation.set(0, b.yaw, 0);
                        o.updateMatrix();
                        bees.setMatrixAt(n++, o.matrix);
                    }
                }
            }
        }
        if (n !== bees.count || n) {
            bees.count = n;
            bees.instanceMatrix.needsUpdate = true;
        }
    };
    return {
        group,
        update,
        dispose: () => {
            for (const g of geometries) g.dispose();
            if (own) material.dispose();
        }
    };
}
