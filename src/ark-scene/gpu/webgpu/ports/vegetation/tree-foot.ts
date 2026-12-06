/**
 * LOOK (2026-12-06, coordinator 70): the buttressed trees' foot skirts on the node build (`tree-foot-skirt.ts`), one
 * texel an instance in a float texture of the drawn mesh's own (`asset-trees.ts` writes `userData.arkFoot`, four floats
 * an instance in its drawn order, and moves `arkFootVersion`): the near level and lod0 share a geometry but not their
 * instances' order, so the list is the mesh's, not the geometry's (`rig/instance-data.ts` keeps the geometry's).
 */
import {DataTexture, FloatType, NearestFilter, RGBAFormat, type Node} from "three/webgpu";
import {instanceIndex, int, ivec2, textureLoad, type ShaderNodeObject} from "three/tsl";

const WIDTH = 1024;
type Drawn = {userData: {arkFoot?: Float32Array; arkFootVersion?: number}};
type Kept = {texture: DataTexture; version: number};
const byMesh = new WeakMap<object, Kept>();
/** (A mesh with no skirts written: one zero texel, every instance's foot left as it is.) */
const EMPTY = new DataTexture(new Float32Array(4), 1, 1, RGBAFormat, FloatType);
EMPTY.needsUpdate = true;

function syncFoot(mesh: Drawn): DataTexture {
    const data = mesh.userData.arkFoot;
    if (!data) return EMPTY;
    const count = data.length / 4;
    const rows = Math.ceil(count / WIDTH);
    let kept = byMesh.get(mesh);
    if (!kept || kept.texture.image.height < rows) {
        kept?.texture.dispose();
        const texture = new DataTexture(new Float32Array(WIDTH * rows * 4), WIDTH, rows, RGBAFormat, FloatType);
        texture.magFilter = NearestFilter;
        texture.minFilter = NearestFilter;
        texture.generateMipmaps = false;
        texture.flipY = false;
        kept = {texture, version: -1};
        byMesh.set(mesh, kept);
    }
    const version = mesh.userData.arkFootVersion ?? 0;
    if (kept.version !== version) {
        (kept.texture.image.data as unknown as Float32Array).set(data);
        kept.texture.needsUpdate = true;
        kept.version = version;
    }
    return kept.texture;
}

/** This instance's skirt (vec4: slope along x, slope along z, the ground at the origin, the band's top; model units). */
export function treeFoot(): ShaderNodeObject<Node> {
    const i = int(instanceIndex);
    const row = i.div(WIDTH);
    return textureLoad(EMPTY, ivec2(i.sub(row.mul(WIDTH)), row)).onObjectUpdate(((frame: {object: unknown}) => syncFoot(frame.object as Drawn)) as never) as never;
}
