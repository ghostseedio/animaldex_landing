/**
 * WEBGPU (PERF for coordinator 70, 12-06): the scene's PointsMaterial clouds (the scent trail, the layers' plankton
 * and glow, a recipe's mix, a brood's specks). The shim gives them r170's PointsNodeMaterial, which WebGPU draws a
 * pixel wide whatever its `size`, with its map read at a uv the points do not have. Each such cloud is drawn instead
 * by a stand-in: an instanced quad per point over the cloud's own arrays (`ports/look/points.ts` quadsFor), as WebGL
 * draws the PointsMaterial:
 *
 * - `size` in drawing-buffer pixels, or with `sizeAttenuation` (a perspective camera) in metres: WebGL's
 *   `size * (height / 2) / depth` pixels, `size / projection[1][1]` metres across in view space;
 * - the map at the point's coordinate (`gl_PointCoord`, its y down: the quad's corner, y up, is `1 - y`), times the
 *   colour, the vertex colours (rgb, or rgba) and the opacity, read live from the cloud's material;
 * - no map: a square, as WebGL's points are;
 * - placed through `positionNode` (the corner offset in view space), so the Ark's air fogs it as the rest when the
 *   cloud's material is fogged.
 *
 * The cloud stays in the scene (its visibility, its draw range, its matrices); `core.ts` draws the stand-in in its
 * place with the cloud's world matrix, made again when its map, attenuation or vertex colours change.
 */
import {cameraProjectionMatrix, cameraViewMatrix, cameraWorldMatrix, attribute, materialReference, uniform, modelWorldMatrix, modelWorldMatrixInverse, positionGeometry, screenSize, texture, varying, vec2, vec4} from "three/tsl";
import {MeshBasicNodeMaterial, type BufferAttribute, type Mesh, type Node, type Points, type PointsNodeMaterial, type ShaderNodeObject, type Texture} from "three/webgpu";
import {quadsFor} from "@/ark-scene/gpu/webgpu/ports/look/points";

type N = ShaderNodeObject<Node>;
type Cloud = PointsNodeMaterial & {map: Texture | null; sizeAttenuation: boolean; vertexColors: boolean; size: number; alphaTest: number};
type Made = {mesh: Mesh; key: string};

const made = new WeakMap<Points, Made>();
/** The renderer's pixel ratio (a size without attenuation is CSS pixels × it). */
const pixelRatio = uniform(1).onRenderUpdate(({renderer}) => (renderer as unknown as {getPixelRatio: () => number}).getPixelRatio()) as unknown as N;

/** Whether a material is a plain PointsMaterial the stand-in draws (not a port's own point nodes). */
export function isPlainCloud(material: unknown): material is Cloud {
    const m = material as Cloud & {isPointsNodeMaterial?: boolean; positionNode?: unknown; vertexNode?: unknown; colorNode?: unknown; fragmentNode?: unknown; outputNode?: unknown};
    return Boolean(m?.isPointsNodeMaterial) && !m.positionNode && !m.vertexNode && !m.colorNode && !m.fragmentNode && !m.outputNode;
}

const keyOf = (points: Points, m: Cloud): string => {
    const colour = points.geometry.getAttribute("color") as BufferAttribute | undefined;
    return [m.map?.uuid ?? "-", m.sizeAttenuation ? 1 : 0, m.vertexColors && colour ? colour.itemSize : 0, m.fog ? 1 : 0, m.alphaTest, m.blending, m.transparent ? 1 : 0, m.depthWrite ? 1 : 0, m.depthTest ? 1 : 0, points.geometry.getAttribute("position")?.array.length ?? 0].join("|");
};

function build(points: Points, m: Cloud): Mesh {
    const colour = points.geometry.getAttribute("color") as BufferAttribute | undefined;
    const tinted = m.vertexColors && colour ? colour.itemSize : 0;
    const mesh = quadsFor(points, tinted ? ["color"] : []);
    const material = new MeshBasicNodeMaterial({transparent: m.transparent, depthWrite: m.depthWrite, depthTest: m.depthTest, blending: m.blending, side: m.side});
    material.fog = m.fog;
    material.alphaTest = m.alphaTest;
    material.name = `${m.name || "points"}:sized`;
    mesh.material = material;
    (mesh as Mesh & {matrixAutoUpdate: boolean}).matrixAutoUpdate = false;
    const size = materialReference("size", "float", m) as unknown as N;
    const corner = positionGeometry.xy;
    // The point's place in view space, and its half-width there.
    const centre = cameraViewMatrix.mul(modelWorldMatrix.mul(vec4(attribute("aCentre", "vec3"), 1)));
    const depth = centre.z.negate();
    const p11 = cameraProjectionMatrix.element(1 as never).y;
    // (WebGL: gl_PointSize = size × pixelRatio, × (CSS height / 2) / depth with attenuation, in drawing-buffer pixels;
    // a metre at depth d is projection[1][1] × buffer height / (2d) of them. Half the point across, in metres.)
    const half = m.sizeAttenuation ? size.div(p11.mul(2)) : size.mul(pixelRatio).mul(depth).div(p11.mul(screenSize.y));
    const world = cameraWorldMatrix.mul(vec4(centre.xy.add(corner.mul(half)), centre.z, 1));
    material.positionNode = modelWorldMatrixInverse.mul(vec4(world.xyz, 1)).xyz;
    const vCorner = varying(corner, "vPointCorner") as unknown as N;
    let rgba: N = vec4(materialReference("color", "color", m), materialReference("opacity", "float", m)) as unknown as N;
    if (tinted) {
        const vColour = varying(attribute("color", tinted === 4 ? "vec4" : "vec3"), "vPointColour") as unknown as N;
        rgba = (tinted === 4 ? rgba.mul(vColour) : vec4(rgba.rgb.mul(vColour), rgba.a)) as N;
    }
    if (m.map) rgba = rgba.mul(texture(m.map, vec2(vCorner.x, vCorner.y).add(1).mul(0.5))) as N;
    material.colorNode = rgba;
    return mesh;
}

/**
 * The stand-in drawn in a plain cloud's place, its world matrix and drawn count the cloud's own this frame (null: the
 * cloud is not one).
 */
export function sizedPointsFor(points: Points, material: unknown): Mesh | null {
    if (!isPlainCloud(material)) return null;
    const key = keyOf(points, material);
    let entry = made.get(points);
    if (!entry || entry.key !== key) {
        if (entry) {
            entry.mesh.geometry.dispose();
            (entry.mesh.material as MeshBasicNodeMaterial).dispose();
        }
        entry = {mesh: build(points, material), key};
        made.set(points, entry);
    }
    const mesh = entry.mesh;
    mesh.matrixWorld.copy(points.matrixWorld);
    mesh.renderOrder = points.renderOrder;
    // (quadsFor's sync: the arrays' versions and the drawn count, the cloud's draw range.)
    mesh.onBeforeRender(null as never, null as never, null as never, null as never, null as never, null as never);
    return mesh;
}
