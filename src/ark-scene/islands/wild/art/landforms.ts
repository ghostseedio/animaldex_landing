/**
 * WORLD-ART: the hero landforms (the owner: "use tripo for any land maybe or where you think it could improve
 * graphics"; "i want map to feel big"). Tripo text-to-model meshes made into the rock library's files
 * (`scripts/ark-assets/tripo_rock.py`: vertex colours, foot at y 0, three LODs, in public/ark/assets/v1/rocks/), placed
 * by band over the whole island, pure (seeded by cell), and drawn instanced, each kind's near pieces at lod0 and the
 * rest at lod1, turned and sized by a die, seated on the lowest ground under their footprint (never floating).
 *
 * `landformPieces()` lists every piece with its footprint radius and height, for WORLD-WILD's colliders and the heap's
 * counts. The ice floes are the snow kit's (`art/snow-render.ts`), drawn from the same library files.
 *
 * x east, z south, y up, metres; v3 only.
 */

import {BufferGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, type PerspectiveCamera, Quaternion, Vector3} from "three";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import {MeshoptDecoder} from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type {ArkSceneModule, ArkSceneModuleContext} from "@/ark-scene/scene-modules";
import {ASSET_BASE} from "@/ark-scene/tree-pick";
import {arkWildWorld} from "@/ark-scene/world";
import {onWildLayout, wildV3} from "@/ark-scene/islands/wild/layout";
import {sampleWildGround} from "@/ark-scene/islands/wild/ground";
import {habitatBandOf, type HabitatBand} from "@/ark-scene/islands/wild/habitat";
import {hash} from "@/ark-scene/islands/wild/art/jungle-plants";
import kit from "@/ark-scene/islands/wild/art/landform-assets.json";

/** A library piece: its file id, its height as made (m), its footprint's half-width at that height (m). */
type KitAsset = {height: number; radius: number};
export const LANDFORM_ASSETS = (kit as unknown as {assets: Record<string, KitAsset>}).assets;

/** Where each piece grows: by band, how many a hectare, its size range (a factor on the made size), how deep it sinks. */
type Rule = {asset: string; bands: readonly HabitatBand[]; perHa: number; size: readonly [number, number]; sink: number; /** Made standing, laid on its side. */ lie?: boolean; test?: (s: ReturnType<typeof sampleWildGround>) => boolean};
const RULES: readonly Rule[] = [
    {asset: "outcrop-a", bands: ["snowfield", "glacier", "scree", "alpine", "tundra"], perHa: 2.5, size: [0.8, 1.6], sink: 0.25},
    {asset: "outcrop-b", bands: ["snowfield", "scree", "alpine", "polar_shore"], perHa: 2, size: [0.8, 1.5], sink: 0.25},
    {asset: "snow-boulder-a", bands: ["snowfield", "tundra", "polar_shore", "alpine"], perHa: 4, size: [0.6, 1.4], sink: 0.12},
    {asset: "glacier-block-a", bands: ["glacier", "ice"], perHa: 8, size: [0.7, 1.3], sink: 0.15},
    {asset: "glacier-block-b", bands: ["glacier"], perHa: 4, size: [0.7, 1.2], sink: 0.15},
    // (Sea stacks stand in the shallows off the coast: sea 1–7 m deep, within 40 m of the land.)
    {asset: "sea-stack-a", bands: ["sea"], perHa: 0.5, size: [1, 1.6], sink: 0.12, test: (s) => s.height < -1 && s.height > -7 && s.inland > -40},
    {asset: "mesa-arch-a", bands: ["desert"], perHa: 0.5, size: [0.7, 1.1], sink: 0.08},
    {asset: "lava-rock-a", bands: ["volcanic", "caldera"], perHa: 8, size: [0.6, 1.6], sink: 0.2},
    {asset: "driftwood-a", bands: ["seashore", "polar_shore"], perHa: 3, size: [1.6, 2.6], sink: 0.1, lie: true, test: (s) => s.height > 0.25 && s.height < 1.6}
];

export type LandformPiece = {asset: string; x: number; y: number; z: number; yaw: number; scale: number; radius: number; height: number; lie: boolean};

let pieces: LandformPiece[] | null = null;

/** Every hero piece on the island (v3; none on v2). */
export function landformPieces(): LandformPiece[] {
    if (pieces) return pieces;
    if (!wildV3()) return [];
    const out: LandformPiece[] = [];
    const STEP = 20;
    const area = (STEP * STEP) / 10000;
    for (let i = -45; i < 45; i++) {
        for (let k = -45; k < 45; k++) {
            const cx = (i + 0.5) * STEP;
            const cz = (k + 0.5) * STEP;
            const s0 = sampleWildGround(cx, cz);
            const band0 = habitatBandOf(s0, cx, cz);
            RULES.forEach((rule, r) => {
                const asset = LANDFORM_ASSETS[rule.asset];
                if (!asset || !band0 || !rule.bands.includes(band0)) return;
                const expected = rule.perHa * area;
                const n = Math.floor(expected) + (hash(i * 13.1 + k * 7.7 + r * 3.3) < expected - Math.floor(expected) ? 1 : 0);
                for (let c = 0; c < n; c++) {
                    const x = (i + hash(i * 5.1 + k * 2.9 + r + c * 0.31)) * STEP;
                    const z = (k + hash(i * 3.7 + k * 6.3 + r + c * 0.53)) * STEP;
                    const s = sampleWildGround(x, z);
                    if (habitatBandOf(s, x, z) !== band0 || (rule.test && !rule.test(s))) continue;
                    if (rule.bands[0] !== "sea" && (s.fresh > 0.2 || s.height < 0.2)) continue;
                    const scale = rule.size[0] + (rule.size[1] - rule.size[0]) * hash(i * 1.9 + k * 8.3 + r * 0.7 + c);
                    // (Laid down, its length is its footprint and its girth its height.)
                    const radius = (rule.lie ? asset.height / 2 : asset.radius) * scale;
                    // (Seated on the lowest ground under its footprint, sunk a share of its height: never floating.)
                    let low = s.height;
                    for (let q = 0; q < 6; q++) low = Math.min(low, sampleWildGround(x + Math.cos(q * 1.047) * radius * 0.8, z + Math.sin(q * 1.047) * radius * 0.8).height);
                    const height = (rule.lie ? asset.radius * 2 : asset.height) * scale;
                    // (Nothing overlapping a piece already placed.)
                    if (out.some((p) => Math.hypot(p.x - x, p.z - z) < (p.radius + radius) * 0.9)) continue;
                    out.push({asset: rule.asset, x, y: low - rule.sink * height + (rule.lie ? asset.radius * scale : 0), z, yaw: hash(i + k * 0.37 + r * 1.3 + c) * Math.PI * 2, scale, radius, height, lie: Boolean(rule.lie)});
                }
            });
        }
    }
    return (pieces = out);
}

onWildLayout(() => {
    pieces = null;
});

const NEAR = 70;
const lieTurn = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);

/** The landforms' scene module: one instanced mesh a kind and LOD, the lod0 ones round the camera. */
export function createLandformModule(context: ArkSceneModuleContext): ArkSceneModule {
    const root = new Group();
    root.name = "wild-landforms";
    const on = arkWildWorld() && wildV3();
    const list = on ? landformPieces() : [];
    const material = new MeshStandardMaterial({vertexColors: true, roughness: 0.85, metalness: 0, flatShading: true});
    material.customProgramCacheKey = () => "ark-landform";
    type Kind = {near: InstancedMesh | null; far: InstancedMesh | null; pieces: LandformPiece[]};
    const kinds = new Map<string, Kind>();
    for (const p of list) (kinds.get(p.asset) ?? kinds.set(p.asset, {near: null, far: null, pieces: []}).get(p.asset)!).pieces.push(p);
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const last = new Vector3(Infinity, 0, Infinity);
    const place = (eye: Vector3) => {
        kinds.forEach((kind) => {
            if (!kind.near || !kind.far) return;
            let n = 0;
            let f = 0;
            for (const p of kind.pieces) {
                q.setFromAxisAngle(up, p.yaw);
                // (A piece laid down: tipped over about x, its foot at its place.)
                if (p.lie) q.multiply(lieTurn);
                m.compose(new Vector3(p.x, p.y, p.z), q, new Vector3(p.scale, p.scale, p.scale));
                if ((p.x - eye.x) ** 2 + (p.z - eye.z) ** 2 < (NEAR + p.radius) ** 2) kind.near.setMatrixAt(n++, m);
                else kind.far.setMatrixAt(f++, m);
            }
            kind.near.count = n;
            kind.far.count = f;
            kind.near.instanceMatrix.needsUpdate = true;
            kind.far.instanceMatrix.needsUpdate = true;
            kind.near.computeBoundingSphere();
            kind.far.computeBoundingSphere();
        });
    };
    if (on && list.length) {
        const loader = new GLTFLoader();
        loader.setMeshoptDecoder(MeshoptDecoder);
        const geometryOf = async (url: string): Promise<BufferGeometry | null> => {
            const gltf = await loader.loadAsync(url);
            let geometry: BufferGeometry | null = null;
            gltf.scene.traverse((object) => {
                if (!geometry && (object as Mesh).isMesh) geometry = (object as Mesh).geometry as BufferGeometry;
            });
            return geometry;
        };
        kinds.forEach((kind, asset) => {
            void Promise.all([geometryOf(`${ASSET_BASE}/rocks/${asset}.lod0.glb`), geometryOf(`${ASSET_BASE}/rocks/${asset}.lod1.glb`)])
                .then(([near, far]) => {
                    if (!near || !far) return;
                    kind.near = new InstancedMesh(near, material, kind.pieces.length);
                    kind.far = new InstancedMesh(far, material, kind.pieces.length);
                    for (const mesh of [kind.near, kind.far]) {
                        mesh.name = `landform:${asset}`;
                        mesh.castShadow = true;
                        mesh.receiveShadow = true;
                        root.add(mesh);
                    }
                    last.set(Infinity, 0, Infinity);
                })
                .catch(() => undefined);
        });
        context.scene.add(root);
    }
    return {
        name: "wild-landforms",
        root,
        setTier: () => {},
        setShadows: (shadows) => {
            kinds.forEach((kind) => {
                if (kind.near) kind.near.castShadow = shadows;
                if (kind.far) kind.far.castShadow = shadows;
            });
        },
        setSnapshot: () => {},
        setHours: () => {},
        setEnabled: (next) => {
            root.visible = next;
        },
        setReducedMotion: () => {},
        step: (_elapsed: number, camera: PerspectiveCamera) => {
            if (!on || !list.length) return;
            const eye = camera.position;
            if ((eye.x - last.x) ** 2 + (eye.z - last.z) ** 2 < 64) return;
            last.copy(eye);
            place(eye);
        },
        dispose: () => {
            kinds.forEach((kind) => {
                kind.near?.geometry.dispose();
                kind.far?.geometry.dispose();
            });
            material.dispose();
            root.removeFromParent();
        }
    };
}
