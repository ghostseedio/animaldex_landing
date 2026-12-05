/**
 * LOOK → WebGPU: the jungle and snow kits' plant material (`jungle-render.ts` plantMaterial, registered as
 * "look:foliage"), its onBeforeCompile patch in TSL. Parity, chunk by chunk:
 * - begin_vertex: each plant sways by `aBend`, out of step with its neighbours by where it stands → positionNode.
 *   (positionNode is the plant's own frame: r170 applies the instance matrix after it, as the GLSL. A node graph has
 *   no instanceMatrix[3], so the plant's place is read from the mesh's own instanceMatrix as one per-instance vec4,
 *   version-synced as three's InstanceNode does.)
 * - worldpos_vertex: vBark (round the stem by the plant's x/z, up it by world height plus a seed per plant; w the
 *   height above the stem's foot, 0 off the stems) → a varying, the height from positionWorld.
 * - color_fragment: bark (fissures, plates, lichen, a darker foot) on the stems; the canopy's 0.82 dimming → colorNode
 *   (vertex colours applied here, before the lichen's mix, so the material's own vertexColors step is turned off).
 * - normal_fragment_begin: the back face keeps the front's foliage normal → normalNode = normalView × faceDirection
 *   (three multiplies the node by faceDirection again: the flips cancel).
 * - emissivemap_fragment: the sky's fill and a rim (stems never a void) and the sun through the leaf → emissiveNode,
 *   from the core's sun uniforms (no directionalLights[0] in a node graph).
 */
import {
    Fn, abs, atan2, attribute, cameraViewMatrix, cos, diffuseColor, dot, faceDirection, float, fract, materialColor, max, mix,
    normalView, positionWorld, normalize, positionGeometry, positionView, pow, select, sin, smoothstep, transformedNormalView,
    varying, vec2, vec3, vec4, instancedBufferAttribute
} from "three/tsl";
import {InstancedInterleavedBuffer, type InstancedMesh, type MeshStandardNodeMaterial, type Object3D} from "three/webgpu";
import {arkDaylight, arkTime, sunColour, sunDirectionWorld} from "@/ark-scene/gpu/webgpu/uniforms";
import {arkNoise} from "@/ark-scene/gpu/webgpu/noise";

/** The GLSL patch's time window (`jungle-render.ts` WINDOW, s): the sway's periods divide it. */
const WINDOW = 600;
const W140 = (2 * Math.PI * 140) / WINDOW;
const W330 = (2 * Math.PI * 330) / WINDOW;
const W110 = (2 * Math.PI * 110) / WINDOW;

/**
 * One column of each of a mesh's instance matrices (0–2 its axes, scaled; 3 where it stands), per instance, kept in step
 * with the matrices. A node graph has no instanceMatrix[n]: the mesh's own instanceMatrix array is read again as an
 * interleaved per-instance buffer (one per mesh, shared by the columns).
 */
const buffers = new WeakMap<Object3D, InstancedInterleavedBuffer>();
type Vec4Node = ReturnType<typeof vec4>;
export const instanceColumnOf = (column: 0 | 1 | 2 | 3) => Fn((builder: {object: Object3D}) => {
    const object = builder.object as InstancedMesh;
    if (!object?.isInstancedMesh) return column === 3 ? vec4(0, 0, 0, 1) : vec4(column === 0 ? 1 : 0, column === 1 ? 1 : 0, column === 2 ? 1 : 0, 0);
    const buffer = buffers.get(object) ?? new InstancedInterleavedBuffer(object.instanceMatrix.array as Float32Array, 16, 1);
    buffers.set(object, buffer);
    const value = instancedBufferAttribute(buffer, "vec4", 16, column * 4);
    // (Re-uploaded when the instances move: the instanceMatrix's version, as three's own InstanceNode.)
    value.onObjectUpdate((frame) => {
        const mesh = frame.object as InstancedMesh | null;
        const b = mesh && buffers.get(mesh);
        if (mesh && b && b.version !== mesh.instanceMatrix.version) b.version = mesh.instanceMatrix.version;
    });
    return value;
}) as unknown as () => Vec4Node;

/** Where each of a mesh's instances stands (its matrix's last column). */
export const instanceOriginOf = instanceColumnOf(3);

export function lookFoliage(material: MeshStandardNodeMaterial): void {
    const bend = attribute("aBend", "float");
    const stem = attribute("aStem", "float");
    const origin = instanceOriginOf();

    // VERTEX: the sway, in the plant's own frame.
    const ph = origin.x.mul(0.37).add(origin.z.mul(0.23));
    const sw = sin(arkTime.mul(W140).add(ph)).mul(0.65).add(sin(arkTime.mul(W330).add(ph.mul(1.7))).mul(0.35));
    const b2 = bend.mul(bend);
    material.positionNode = vec3(
        positionGeometry.x.add(sw.mul(b2).mul(0.07)),
        positionGeometry.y.sub(abs(sw).mul(bend).mul(0.02)),
        positionGeometry.z.add(cos(arkTime.mul(W110).add(ph)).mul(b2).mul(0.05))
    );

    // (The bark's coordinates: x/z round the stem, the plant's seed, the height above the stem's foot.)
    const barkSeed = fract(origin.x.mul(0.137).add(origin.z.mul(0.291))).mul(40);
    const bark = varying(vec4(positionGeometry.x, barkSeed, positionGeometry.z, select(stem.greaterThan(0.5), abs(positionGeometry.y).add(0.001), float(0))), "vBark");

    // FRAGMENT: colour, bark on the stems, the canopy's dimming.
    const base = materialColor.rgb.mul(attribute("color", "vec3"));
    const bu = atan2(bark.z, bark.x).mul(3.5);
    const bv = positionWorld.y.add(bark.y);
    const crack = abs(arkNoise(vec2(bu, bv.mul(0.7))).sub(0.5)).mul(2);
    const crack2 = abs(arkNoise(vec2(bu.mul(2.3).add(3), bv.mul(2.5))).sub(0.5)).mul(2);
    const fissured = base.mul(float(1).sub(smoothstep(0.2, 0.03, crack).mul(0.65)).sub(smoothstep(0.14, 0.02, crack2).mul(0.3)));
    const plated = fissured.mul(arkNoise(vec2(bu.mul(0.9).add(7), bv.mul(3))).mul(0.45).add(0.8));
    const lichenN = arkNoise(vec2(bu.mul(0.6), bv.mul(3)).add(5)).mul(0.75).add(arkNoise(vec2(bu.mul(2.6), bv.mul(11))).mul(0.25));
    const lichen = smoothstep(0.69, 0.76, lichenN).mul(smoothstep(0.25, 0.9, bark.w));
    const lichened = mix(plated, vec3(0.24, 0.28, 0.16), lichen.mul(0.55));
    const barked = lichened.mul(mix(0.5, 1, smoothstep(0, 0.7, bark.w)));
    const coloured = select(bark.w.greaterThan(0), barked, base).mul(0.82);
    material.vertexColors = false;
    material.colorNode = vec4(coloured, materialColor.a);

    // The back face lit as the front (foliage normals).
    material.normalNode = normalView.mul(faceDirection);

    // The sky's fill and the rim; the sun through the leaf.
    const toEye = normalize(positionView.negate());
    const rim = float(1).sub(abs(dot(transformedNormalView, toEye)));
    const sunView = normalize(cameraViewMatrix.mul(vec4(sunDirectionWorld, 0)).xyz);
    const back = max(dot(normalize(positionView), sunView), 0);
    material.emissiveNode = diffuseColor.rgb
        .mul(arkDaylight.mul(rim.mul(rim).mul(0.2).add(0.1)))
        .add(diffuseColor.rgb.mul(sunColour).mul(pow(back, 4).mul(0.35).add(0.03)));
}
