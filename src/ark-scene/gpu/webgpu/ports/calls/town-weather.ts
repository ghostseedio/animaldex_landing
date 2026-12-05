/**
 * CALLS → WebGPU: the town's shared material kit (`islands/town/render/materials.ts` townWeather / patchTownShader,
 * inventory C1) in TSL, "calls:town-weather".
 * - Soak and cloud shade: colour factors on whatever the material already draws (another port's colour, or three's own
 *   colour × map; its vertex colours and instance colours stay three's own step), so the port composes with LOOK's
 *   town foliage and leaves and with the town's other ports, before or after them.
 * - Wet roughness: on whatever roughness the material already has.
 * - The cutaway (`TOWN_CUT`): a cone from the camera to the followed animal dropped, in the colour step.
 * - The street lamps: the nearest one or two lamps from the lamp map as direct lights through the material's own BRDF
 *   (`townLampLights`, a LightingNode added to the material's lights, as the GLSL's RE_Direct): nothing by day.
 */
import {Discard, Fn, If, cameraPosition, cameraViewMatrix, clamp, distance, dot, float, floor, int, ivec2, materialColor, materialRoughness, max, min, mix, normalWorld, normalize, positionWorld, reference, smoothstep, textureLoad, vec2, vec3, vec4} from "three/tsl";
import {DataTexture, LightingNode, NodeMaterial, RGBAFormat, UnsignedByteType, type Material, type Node, type ShaderNodeObject} from "three/webgpu";
import {TOWN_CUT, TOWN_CUT_RADIUS, TOWN_LAMP_HEIGHT, TOWN_LAMP_REACH, TOWN_LAMP_TEXELS, TOWN_LIGHT} from "@/ark-scene/islands/town/render/materials";
import {arkEnv, arkTime, arkWind} from "@/ark-scene/gpu/webgpu/uniforms";
import {arkFbm} from "@/ark-scene/gpu/webgpu/noise";

type N = ShaderNodeObject<Node>;

export type TownWeatherParams = {soak: number; wetRoughness: number; lamps: boolean; cloud: boolean; colour?: boolean; roughness?: boolean};

const cut = reference("value", "vec4", TOWN_CUT) as unknown as N;
const lampRect = reference("value", "vec4", TOWN_LIGHT.lampRect) as unknown as N;
const lampOrigin = reference("value", "vec2", TOWN_LIGHT.origin) as unknown as N;
const lampOn = reference("value", "float", TOWN_LIGHT.lampOn) as unknown as N;
const lampColour = reference("value", "color", TOWN_LIGHT.lampColour) as unknown as N;
const lampPower = reference("value", "float", TOWN_LIGHT.lampPower) as unknown as N;

/**
 * The lamp map as the node renderer reads it: one texture of the port's own, the town's map (`TOWN_LIGHT.lampMap`, made
 * after the materials and dropped with the town) copied in when it changes, so no material's binding ever swaps its
 * texture (r170: a texture swapped after a second material was built left that material unlit). Zero: no lamps.
 */
const LAMP_TEXELS = TOWN_LAMP_TEXELS;
const lampData = new Uint8Array(LAMP_TEXELS * LAMP_TEXELS * 4);
const LAMPS = new DataTexture(lampData, LAMP_TEXELS, LAMP_TEXELS, RGBAFormat, UnsignedByteType);
LAMPS.needsUpdate = true;
let lampsFrom: DataTexture | null = null;
let lampsVersion = -1;
function syncLamps() {
    const map = TOWN_LIGHT.lampMap.value;
    if (map === lampsFrom && (!map || map.version === lampsVersion)) return;
    lampsFrom = map;
    lampsVersion = map?.version ?? -1;
    lampData.fill(0);
    const image = map?.image as {data?: ArrayLike<number>; width?: number; height?: number} | undefined;
    if (image?.data && image.width && image.height) {
        // (Row by row: a smaller map keeps its own rows; the shaders read cells below `lampRect.w` only.)
        const w = Math.min(image.width, LAMP_TEXELS), h = Math.min(image.height, LAMP_TEXELS);
        const source = image.data as Uint8Array;
        for (let j = 0; j < h; j++) lampData.set(source.subarray(j * image.width * 4, (j * image.width + w) * 4), j * LAMP_TEXELS * 4);
    }
    LAMPS.needsUpdate = true;
}

/** A texel of the lamp map (no sampler; level 0, as a level given would draw a sampled read). */
const lampTexel = (at: N): N => {
    const node = textureLoad(LAMPS, at) as unknown as {onRenderUpdate: (f: () => void) => unknown};
    node.onRenderUpdate(syncLamps);
    return node as unknown as N;
};

/** `townCloudShade`: the wild ground's drifting cloud shadows (the same noise and clock). */
export const townCloudShade = (world: N): N => float(1).sub(smoothstep(0.5, 0.85, arkFbm(world.xz.mul(0.011).sub(arkWind.mul(arkTime).mul(0.016)))).mul(0.2));

/** The cutaway's discard (call inside a fragment Fn). */
export function townCutDiscard(): void {
    const world = positionWorld as unknown as N;
    const ax = cut.xyz.sub(cameraPosition);
    const t = dot(world.sub(cameraPosition), ax).div(max(dot(ax, ax), 1e-4));
    const near = distance(world, cameraPosition.add(ax.mul(t)));
    If(cut.w.greaterThan(-1e4).and(world.y.greaterThan(cut.w.add(0.04))).and(t.greaterThan(0)).and(t.lessThan(1.02)).and(near.lessThan(mix(TOWN_CUT_RADIUS.camera, TOWN_CUT_RADIUS.animal, clamp(t, 0, 1)))), () => {
        Discard();
    });
}

/** Lamp i's place and share from the four map cells round this point (at most two distinct lamps meet there). */
type LampBuilder = {context: {lightingModel: {direct: (input: object, stack: unknown, builder: unknown) => void}; reflectedLight: unknown}; stack: unknown};
// (A Fn called with no inputs is handed the builder first.)
const townLamp = (Fn as unknown as (f: (builder: LampBuilder) => void) => () => N)((builder) => {
    If(lampOn.greaterThan(0.001), () => {
        const world = positionWorld as unknown as N;
        const local = world.xz.sub(lampOrigin);
        const cell = local.sub(lampRect.xy).div(lampRect.z).mul(lampRect.w).sub(0.5);
        const base = floor(cell);
        const frac = cell.sub(base);
        const side = int(lampRect.w.add(0.5));
        const lampA = vec3(0, 0, 0).toVar();
        const lampB = vec3(0, 0, 0).toVar();
        const wA = float(0).toVar();
        const wB = float(0).toVar();
        for (let k = 0; k < 4; k++) {
            const ox = k % 2, oy = Math.floor(k / 2);
            const t = ivec2(base).add(ivec2(ox, oy));
            const inside = t.x.greaterThanEqual(0).and(t.y.greaterThanEqual(0)).and(t.x.lessThan(side)).and(t.y.lessThan(side));
            const texel = lampTexel(clamp(t, ivec2(0, 0), ivec2(side.sub(1), side.sub(1))));
            If(inside.and(texel.a.greaterThan(0)), () => {
                const w = (ox === 1 ? frac.x : float(1).sub(frac.x)).mul(oy === 1 ? frac.y : float(1).sub(frac.y)).mul(texel.a);
                const middle = vec2(t).add(0.5).div(lampRect.w).mul(lampRect.z).add(lampRect.xy).add(lampOrigin);
                const at = vec3(middle.x.add(texel.r.mul(2).sub(1).mul(TOWN_LAMP_REACH)), texel.b.mul(TOWN_LAMP_HEIGHT), middle.y.add(texel.g.mul(2).sub(1).mul(TOWN_LAMP_REACH))).toVar();
                If(wA.equal(0).or(distance(at, lampA).lessThan(0.4)), () => {
                    If(wA.equal(0), () => {
                        lampA.assign(at);
                    });
                    wA.addAssign(w);
                }).ElseIf(wB.equal(0).or(distance(at, lampB).lessThan(0.4)), () => {
                    If(wB.equal(0), () => {
                        lampB.assign(at);
                    });
                    wB.addAssign(w);
                });
            });
        }
        for (const [lamp, share] of [[lampA, wA], [lampB, wB]] as const) {
            If(share.greaterThan(0), () => {
                const toLamp = lamp.sub(world);
                const d2 = dot(toLamp, toLamp);
                // A pool about 12 m across, fading out by 15 m (the map has nothing past 16 m).
                const fade = float(1).sub(smoothstep(90, 220, d2));
                builder.context.lightingModel.direct({
                    lightDirection: normalize(cameraViewMatrix.mul(vec4(toLamp, 0)).xyz),
                    lightColor: lampColour.mul(lampOn.mul(lampPower).mul(share).mul(fade).div(d2.add(3))),
                    reflectedLight: builder.context.reflectedLight
                }, builder.stack, builder);
            });
        }
    });
});

/** The street lamps as one LightingNode (built into each lamp-lit material's lights). */
class TownLampLightNode extends LightingNode {
    static get type() {
        return "TownLampLightNode";
    }
    setup() {
        (townLamp() as unknown as {append: () => void}).append();
    }
}

/**
 * The street lamps on `material` (a lit node material): added to its lights at each build. Kept in `userData` (a
 * material's clone keeps it: the town's batch, sided and plain copies), read by one wrap of NodeMaterial.setupLights.
 * PERF's shared extra-lights hook takes this over (the same LightingNode) when it lands.
 */
export function townLampLights(material: Material): void {
    material.userData.arkTownLamps = true;
    installLightsHook();
}

let hooked = false;
function installLightsHook() {
    if (hooked) return;
    hooked = true;
    const proto = NodeMaterial.prototype as unknown as {setupLights: (builder: unknown) => unknown};
    const setupLights = proto.setupLights;
    proto.setupLights = function (this: Material, input: unknown) {
        const builder = input as {renderer: {lighting: {createNode: (lights: unknown[]) => unknown}}};
        const lights = setupLights.call(this, input) as {getLights: () => unknown[]} | null;
        if (!this.userData?.arkTownLamps || !lights) return lights;
        // (A node of its own per build: one shared by several materials lit only the first built.)
        return builder.renderer.lighting.createNode([...lights.getLights(), new TownLampLightNode()]);
    };
}

/** The kit's colour factor (soak and cloud shade), or null where the material does its own colour. */
export const townTint = (params: TownWeatherParams): N | null =>
    params.colour === false ? null : float(1).sub(arkEnv.wetness.mul(params.soak)).mul(params.cloud ? townCloudShade(positionWorld as unknown as N) : float(1));

/** The kit's wet roughness over `r` (faces turned to the sky soak most; walls run wet too, a little less). */
export const townWetRoughness = (r: N, params: TownWeatherParams): N =>
    mix(r, min(r, params.wetRoughness), arkEnv.wetness.mul(mix(0.6, 1, smoothstep(-0.1, 0.7, (normalWorld as unknown as N).y))));

/**
 * What the kit found on a material it shaded (its params, the colour and roughness nodes before it): a port that
 * patches the material after the kit (the building surfaces, `town-buildings.ts`) shades under the kit, as the GLSL's
 * patches run in that order, and puts the kit back on top.
 */
export type TownWeatherRecord = {params: TownWeatherParams; colorNode: N | null; roughnessNode: N | null};
const records = new WeakMap<object, TownWeatherRecord>();
export const townWeatherOf = (material: object): TownWeatherRecord | null => records.get(material) ?? null;

/** "calls:town-weather": the town's weather, cloud shade, cutaway and lamps on a node material (in place). */
export function callsTownWeather(material: object, params: TownWeatherParams): void {
    const m = material as NodeMaterial & {colorNode: N | null; roughnessNode?: N | null; lights?: boolean; isMeshStandardNodeMaterial?: boolean};
    if (!(m as {isNodeMaterial?: boolean}).isNodeMaterial) return;
    records.set(m, {params, colorNode: m.colorNode, roughnessNode: m.roughnessNode ?? null});
    const colourSoFar = (m.colorNode ? vec4(m.colorNode) : vec4(materialColor as unknown as N)) as N;
    const tint = townTint(params);
    m.colorNode = (Fn(() => {
        townCutDiscard();
        return tint ? vec4(colourSoFar.rgb.mul(tint), colourSoFar.a) : colourSoFar;
    }) as unknown as () => N)();
    if (params.roughness !== false && "roughnessNode" in m) m.roughnessNode = townWetRoughness(float((m.roughnessNode ?? materialRoughness) as unknown as N), params);
    if (params.lamps && m.lights !== false) townLampLights(m);
    m.needsUpdate = true;
}
