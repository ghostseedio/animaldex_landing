/**
 * WEBGPU: the renderer core in the node build. Its ports (`gpu/ports.ts`, names `core:*`) and the fixes three r170's
 * node renderer needs to draw the scene the WebGL renderer draws.
 */
import {AnalyticLightNode, DirectionalLight, InstancedBufferGeometry, WebGPURenderer, type Material, type Object3D, type Scene} from "three/webgpu";
import {registerGpuPort} from "@/ark-scene/gpu/ports";
import {bindArkFogScene} from "@/ark-scene/gpu/webgpu/fog";
import {sunColour, sunDirectionWorld} from "@/ark-scene/gpu/webgpu/uniforms";

/**
 * r170: a light whose shadow is turned off (the scene's lights do, `lighting.ts` stepShadowMap) has its shadow disposed
 * at every material's setup after, though the first left nothing to dispose (`null.dispose`, the material never built),
 * and one turned on again reused the disposed shadow. Its shadow let go once, and made anew when it is on again.
 */
type LightNodeShadow = {light: {castShadow: boolean}; shadowNode: {dispose: () => void} | null; shadowColorNode: unknown; baseColorNode: unknown; colorNode: unknown};
const lightProto = AnalyticLightNode.prototype as unknown as {setup: (this: LightNodeShadow, builder: unknown) => unknown};
const lightSetup = lightProto.setup;
lightProto.setup = function (this: LightNodeShadow, builder: unknown) {
    if (!this.light.castShadow && this.shadowNode !== null) {
        this.shadowNode.dispose();
        this.shadowNode = null;
        this.shadowColorNode = null;
        if (this.baseColorNode) this.colorNode = this.baseColorNode;
    }
    return lightSetup.call(this, builder);
};

/**
 * An instanced geometry's `instanceCount` is Infinity until set (three's default); the WebGL renderer draws as many as
 * its instanced attributes hold, r170's node renderer passed Infinity to the draw (a thrown draw). The same limit here.
 */
Object.defineProperty(InstancedBufferGeometry.prototype, "instanceCount", {
    configurable: true,
    get(this: InstancedBufferGeometry & {arkInstanceCount?: number}) {
        const asked = this.arkInstanceCount ?? Infinity;
        if (asked !== Infinity) return asked;
        let most = Infinity;
        for (const name in this.attributes) {
            const attribute = this.attributes[name] as {isInstancedBufferAttribute?: boolean; meshPerAttribute?: number; count: number};
            if (attribute.isInstancedBufferAttribute) most = Math.min(most, attribute.count * (attribute.meshPerAttribute ?? 1));
        }
        return most === Infinity ? 0 : most;
    },
    set(this: InstancedBufferGeometry & {arkInstanceCount?: number}, value: number) {
        this.arkInstanceCount = value;
    }
});

/**
 * A look not ported yet (a GLSL ShaderMaterial) is not drawn by the node renderer (three would draw an empty material
 * instead, or fail on its attributes): left out, each counted once (`arkGpuUnported`), until its lane's port takes its place.
 */
const unported = new Set<string>();
const renderer = Object.getPrototypeOf(WebGPURenderer.prototype) as {_renderObjectDirect: (object: Object3D, material: Material, ...rest: unknown[]) => unknown};
const renderDirect = renderer._renderObjectDirect;
renderer._renderObjectDirect = function (this: unknown, object: Object3D, material: Material, ...rest: unknown[]) {
    const m = material as Material & {isShaderMaterial?: boolean; isNodeMaterial?: boolean};
    if (m.isShaderMaterial && !m.isNodeMaterial) {
        if (!unported.has(m.name || object.name || m.uuid)) unported.add(m.name || object.name || m.uuid);
        return;
    }
    return renderDirect.call(this, object, material, ...rest);
};
/** The looks the node renderer leaves out (not ported yet), by name. */
export const arkGpuUnported = (): string[] => Array.from(unported).sort();
(globalThis as {__arkGpuUnported?: () => string[]}).__arkGpuUnported = arkGpuUnported;

/** The sun: the scene's first shadow-casting directional light (`lighting.ts`), read at each render. */
let sun: DirectionalLight | null = null;
let sceneNow: Scene | null = null;
const findSun = () => {
    if (sun && sun.parent) return sun;
    sun = null;
    sceneNow?.traverse((object) => {
        if (!sun && (object as DirectionalLight).isDirectionalLight && object.castShadow) sun = object as DirectionalLight;
    });
    return sun;
};
/** The sun as the core finds it (null before the scene has one). */
export const currentSun = (): DirectionalLight | null => findSun();
sunDirectionWorld.onRenderUpdate(() => {
    const light = findSun();
    const value = sunDirectionWorld.value;
    if (light) value.copy(light.position).sub(light.target.position).normalize();
    return value;
});
sunColour.onRenderUpdate(() => {
    const light = findSun();
    const value = sunColour.value;
    // (As the WebGL shaders' directionalLights[0].color: the colour times the intensity.)
    if (light) value.copy(light.color).multiplyScalar(light.intensity);
    return value;
});

registerGpuPort("core:scene", (scene) => {
    sceneNow = scene as Scene;
    sun = null;
    bindArkFogScene(scene as Scene);
});
