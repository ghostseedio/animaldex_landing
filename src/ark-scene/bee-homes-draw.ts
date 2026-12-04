/**
 * BEE HOMES drawn (the owner, 12-05: "do bees have hives?"): the homes' shapes (an apiary's Langstroth hives, the giant
 * honey bees' open comb under its curtain of bees, a cavity's mouth in a trunk, a stingless bees' resin tube, a carpenter
 * bees' bores in dead wood) and the colony's own bees round them near the camera (guards on the landing, the traffic,
 * the curtain's shimmering wave, the waggle dancers: `bee-colony-bees.ts`). Used by the town's renderer and the wild's
 * props, each in its own frame (the homes given in that frame).
 */
import {BufferGeometry, CircleGeometry, Color, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, Object3D, SphereGeometry, type Material} from "three";
import {beeFlies, rng, type BeeHome} from "@/ark-scene/bee-colonies";
import {COLONY_BEES, colonyBee, combFace} from "@/ark-scene/bee-colony-bees";
import {lumpy, merge, paint, place, propMaterial} from "@/ark-scene/props/kit";
import {hiveBox, hollow} from "@/ark-scene/props/shapes";

/** A vertex's shade, a little varied (as the props' shapes). */
const jitter = (i: number, k = 7) => 0.86 + ((i * k) % 11) / 55;

/** How near the camera a home's own bees are drawn (m): the traffic and guards, the curtain, the dancers. */
export const COLONY_REACH = {bees: 40, curtain: 32, dancers: 16};

/**
 * A giant honey bees' comb under its curtain: one flat, vertical sheet, half an ellipse hung from its top edge (`half`
 * either side, `drop` deep), both faces a carpet of bees several deep (a lens, thickest where they cluster low in the
 * middle: `combFace`), its face +z. White here: the bees themselves are `combCurtainMaterial`'s pattern; the comb's old
 * wax at the very top darker, and broad, soft swells where the carpet is thicker.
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
    return paint(sheet, new Color("#ffffff"), (y, _, x) => (y > -0.04 ? 0.5 : 0.9 + 0.1 * Math.sin(x * 9 + y * 5) * Math.sin(y * 7 - x * 4)));
}

/**
 * The curtain's bees as a pattern on the comb (the coordinator, 12-05: "golden-amber to tan, glossy, packed shoulder to
 * shoulder... a dense scaly texture, not specks on brown, shimmering"): workers about 7.5 mm across and 12 mm long, head
 * up, in offset rows with no ground between them; each amber with dark bands on its abdomen and its folded wings' grey
 * sheen, each its own glint (a domed back) and a slow shimmer bee by bee. The bees drawn one by one (`colonyBee`) lie
 * over it and carry the wave. Apis dorsata workers: 16–18 mm, the largest honey bee (Oldroyd & Wongsiri 2006).
 */
export function combCurtainMaterial(): {material: Material; time: {value: number}} {
    const time = {value: 0};
    const material = propMaterial({
        roughness: 0.42,
        inject: {
            key: "bee-curtain",
            uniforms: {combTime: time},
            vertexPars: "varying vec3 vCombLocal;",
            vertex: "vCombLocal = transformed;",
            fragmentPars: "varying vec3 vCombLocal;\nuniform float combTime;",
            surface: `vec2 combP = vec2(vCombLocal.x / 0.0075, vCombLocal.y / 0.012);
float combRow = floor(combP.y);
combP.x += mod(combRow, 2.0) * 0.5;
vec2 combCell = vec2(floor(combP.x), combRow);
float combH = fract(sin(dot(combCell, vec2(12.9898, 78.233))) * 43758.5453);
vec2 combF = fract(combP) - 0.5 + (vec2(combH, fract(combH * 7.13)) - 0.5) * 0.14;
// (Each a little turned: a carpet of bodies, not woven rows.)
float combTurn = (fract(combH * 13.7) - 0.5) * 0.9;
combF = mat2(cos(combTurn), sin(combTurn), -sin(combTurn), cos(combTurn)) * combF;
float combR = length(combF * vec2(1.85, 1.05));
float combBody = 1.0 - smoothstep(0.8, 1.02, combR);
float combAbdomen = smoothstep(0.06, -0.1, combF.y);
float combBand = combAbdomen * step(0.55, sin(combF.y * 26.0 + combH * 2.0));
float combWing = combAbdomen * smoothstep(0.1, 0.24, abs(combF.x)) * 0.4;
vec3 combBee = mix(vec3(0.86, 0.52, 0.12), vec3(0.16, 0.08, 0.02), combBand * 0.6);
combBee = mix(combBee, vec3(0.55, 0.42, 0.24), combWing);
combBee *= 0.85 + 0.3 * combH;
combBee *= 0.93 + 0.07 * sin(combTime * 2.6 + combH * 40.0);
// (Past a pixel a bee, its average: no shimmering moire far off.)
float combFine = clamp(1.6 - 1.2 * max(fwidth(combP.x), fwidth(combP.y)), 0.0, 1.0);
diffuseColor.rgb *= mix(vec3(0.62, 0.36, 0.09), mix(vec3(0.3, 0.16, 0.04), combBee, combBody), combFine);`,
            normal: "normal = normalize(normal + vec3(combF.x * 1.1, combF.y * 0.7, 0.0) * combBody * combFine);"
        }
    });
    return {material, time};
}

/**
 * A paper wasps' comb (Polistes), hung from its top (0, 0, 0): a stalk `drop` × 0.4 long, then the comb `radius` across,
 * a shallow umbrella of grey paper, banded where the wasps brought fibre from different wood; its underside the open
 * cells (`paperCellsMaterial`).
 */
export function paperCombGeometry(radius: number, drop: number): BufferGeometry {
    const stalk = drop * 0.4;
    const deep = drop - stalk;
    const petiole = new CylinderGeometry(0.0022, 0.003, stalk, 6);
    const cap = new CylinderGeometry(radius * 0.95, radius, deep, 36, 2);
    // (The top rounds up to the stalk: an umbrella's crown.)
    const position = cap.getAttribute("position");
    for (let i = 0; i < position.count; i++) {
        const y = position.getY(i);
        if (y > 0) {
            const r = Math.hypot(position.getX(i), position.getZ(i)) / (radius * 0.95);
            position.setY(i, y + deep * 0.2 * (1 - r * r));
        }
    }
    cap.computeVertexNormals();
    return merge([
        paint(place(petiole, 0, -stalk / 2, 0), new Color("#7d776c")),
        paint(place(cap, 0, -stalk - deep / 2, 0), new Color("#a49d90"), (y, i, x, z) => (y < -stalk - deep * 0.45 ? 1 : 0.86 + 0.1 * Math.sin(Math.atan2(z, x) * 3 + Math.hypot(x, z) * 160) + 0.04 * ((i * 7) % 3)))
    ]);
}

/**
 * A paper comb's open cells, under it (the coordinator's wasp homes, 12-05): hexagons 5.5 mm across, dark inside, the
 * paper walls pale, the middle's older cells capped with white silk (pupae). A shader pattern on the comb's underside.
 */
export function paperCellsMaterial(): Material {
    return propMaterial({
        roughness: 0.95,
        inject: {
            key: "paper-cells",
            vertexPars: "varying vec3 vCellLocal;",
            vertex: "vCellLocal = transformed;",
            fragmentPars: "varying vec3 vCellLocal;",
            surface: `if (propN.y < -0.4) {
    vec2 cellP = vCellLocal.xz / 0.0055;
    vec2 cellR = vec2(1.0, 1.7320508);
    vec2 cellA = mod(cellP, cellR) - cellR * 0.5;
    vec2 cellB = mod(cellP - cellR * 0.5, cellR) - cellR * 0.5;
    vec2 cellG = dot(cellA, cellA) < dot(cellB, cellB) ? cellA : cellB;
    vec2 cellId = cellP - cellG;
    float cellD = max(dot(abs(cellG), vec2(0.5, 0.8660254)), abs(cellG.x));
    float cellIn = smoothstep(0.43, 0.36, cellD);
    float cellCap = step(0.55, fract(sin(dot(cellId, vec2(12.9898, 78.233))) * 43758.5453)) * step(length(vCellLocal.xz), 0.035);
    vec3 cellC = mix(vec3(0.9), mix(vec3(0.16, 0.14, 0.12), vec3(1.25, 1.22, 1.12), cellCap), cellIn);
    float cellFine = clamp(1.6 - 1.2 * max(fwidth(cellP.x), fwidth(cellP.y)), 0.0, 1.0);
    diffuseColor.rgb *= mix(vec3(0.62), cellC, cellFine);
} else if (propN.y < 0.5) {
    // (Its side: the outer walls of the outermost cells, a rib each, paper banded.)
    float ribU = atan(vCellLocal.z, vCellLocal.x) * length(vCellLocal.xz) / 0.0055;
    float rib = abs(fract(ribU) - 0.5) * 2.0;
    float ribFine = clamp(1.6 - 1.2 * fwidth(ribU), 0.0, 1.0);
    diffuseColor.rgb *= mix(1.0, 0.72 + 0.34 * smoothstep(0.0, 0.7, rib), ribFine);
}`
        }
    });
}

/**
 * A yellowjackets' entrance (Vespula: a nest underground, the only sign its hole): the hole about 3 cm across at the
 * ground (0, 0, 0), a bare, worn patch round it, the spoil the workers carried out heaped to one side (+z).
 */
export function groundNestGeometry(): BufferGeometry {
    const random = rng(7713);
    const apron = new CircleGeometry(0.2, 20);
    apron.rotateX(-Math.PI / 2);
    const position = apron.getAttribute("position");
    for (let i = 1; i < position.count; i++) {
        const k = 0.75 + random() * 0.4;
        position.setXYZ(i, position.getX(i) * k, 0, position.getZ(i) * k);
    }
    const spoil = new SphereGeometry(0.07, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    spoil.scale(1, 0.32, 0.7);
    lumpy(spoil, 0.18, random);
    const hole = new CircleGeometry(0.016, 12);
    hole.rotateX(-Math.PI / 2);
    const lip = new SphereGeometry(0.024, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2);
    lip.scale(1, 0.25, 1);
    return merge([
        paint(place(apron, 0, 0.004, 0), new Color("#6e5639"), (_, i, x, z) => (Math.hypot(x, z) < 0.06 ? 0.75 : 1) * jitter(i, 4)),
        paint(place(spoil, 0.02, 0.003, 0.13), new Color("#83694a"), (_, i) => jitter(i, 5)),
        paint(place(lip, 0, 0.002, 0), new Color("#5c4630"), (_, i) => jitter(i, 3)),
        paint(place(hole, 0, 0.0085, 0), new Color("#0b0806"))
    ]);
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
    return merge([paint(body, new Color("#d49a3a"), (_, i, __, z) => (Math.sin(z * 900) > 0.2 ? 0.35 : 1) * (0.9 + (i % 3) * 0.05)), paint(place(wings, 0, 0.0045, -0.002), new Color("#a39a8c"))]);
}

/**
 * The colony's own insects' colour on the bee's (amber with dark bands): yellowjackets yellow and black (Vespula), paper
 * wasps brown and yellow (Polistes); the bees as drawn.
 */
const TINTS: Partial<Record<BeeHome["form"], Color>> = {ground_nest: new Color(1.15, 1.35, 0.4), paper_comb: new Color(0.95, 0.78, 0.55)};
const WHITE = new Color(1, 1, 1);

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
    let curtain: ReturnType<typeof combCurtainMaterial> | null = null;
    let cells: Material | null = null;
    for (const home of homes) {
        const door = home.entrances[0];
        if (!door) continue;
        const turn = Math.atan2(door.nx, door.nz);
        if (home.form === "open_comb") {
            for (const comb of home.combs ?? []) {
                add(openCombGeometry(comb.half, comb.drop), comb.x, comb.y, comb.z, Math.atan2(comb.nx, comb.nz), true);
                (group.children[group.children.length - 1] as Mesh).material = (curtain ??= combCurtainMaterial()).material;
            }
        }
        else if (home.form === "paper_comb") {
            for (const comb of home.combs ?? []) {
                add(paperCombGeometry(comb.half, comb.drop), comb.x, comb.y, comb.z, Math.atan2(comb.nx, comb.nz), true);
                (group.children[group.children.length - 1] as Mesh).material = (cells ??= paperCellsMaterial());
            }
        } else if (home.form === "ground_nest") add(groundNestGeometry(), door.x, door.y, door.z, turn);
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
    const tint = new Color(1, 1, 1);
    const update = (eye: {x: number; y: number; z: number}, epoch: number, hours: number) => {
        let n = 0;
        if (curtain) curtain.time.value = epoch % 3600;
        if (!Number.isNaN(eye.x)) {
            for (const home of homes) {
                const at = home.combs?.[0] ?? home.entrances[0];
                if (!at) continue;
                const d = Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z);
                if (d > COLONY_REACH.bees) continue;
                const c = COLONY_BEES[home.form];
                const day = beeFlies(home.slug, hours);
                tint.copy(TINTS[home.form] ?? WHITE);
                const roles: Array<["guard" | "traffic" | "curtain" | "dancer", number]> = [
                    ["guard", c.guards],
                    ["traffic", day ? c.traffic : 0],
                    ["curtain", d < COLONY_REACH.curtain ? c.curtain : 0],
                    ["dancer", day && d < COLONY_REACH.dancers ? c.dancers : 0]
                ];
                for (const [role, count] of roles) {
                    for (let i = 0; i < count; i++) {
                        const b = colonyBee(home, role, i, epoch);
                        // (The curtain itself is the comb's pattern: its bees drawn one by one only as the wave flips them up.)
                        if (role === "curtain" && b.lift < 0.05) continue;
                        o.position.set(b.x + b.nx * b.lift * 0.025, b.y, b.z + b.nz * b.lift * 0.025);
                        // (On the comb a bee's head is up the comb, its back to the camera's side: pitched to the face.)
                        if (role === "curtain" || role === "dancer") o.rotation.set(-Math.PI / 2 + b.lift * 0.9, b.yaw, Math.PI, "YXZ");
                        // (A paper wasp on its comb's open cells hangs under it, back down.)
                        else if (role === "guard" && home.form === "paper_comb") o.rotation.set(0, b.yaw, Math.PI);
                        else o.rotation.set(0, b.yaw, 0);
                        o.updateMatrix();
                        bees.setColorAt(n, tint);
                        bees.setMatrixAt(n++, o.matrix);
                    }
                }
            }
        }
        if (n !== bees.count || n) {
            bees.count = n;
            bees.instanceMatrix.needsUpdate = true;
            if (bees.instanceColor) bees.instanceColor.needsUpdate = true;
        }
    };
    return {
        group,
        update,
        dispose: () => {
            for (const g of geometries) g.dispose();
            if (own) material.dispose();
            curtain?.material.dispose();
            cells?.dispose();
        }
    };
}
