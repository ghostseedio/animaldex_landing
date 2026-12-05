/**
 * WEBGPU: the scene's shared lighting hook. A node material's light sum is closed to ports (three r170 builds it from
 * the scene's lights at each material build); the WebGL looks added to it in `lights_fragment_*` chunks. Two ways in:
 *
 * - Extra lights (`registerArkLight` + `litBy`): light sources the scene draws in a shader, not as three lights (the
 *   town's street lamps, a burrow's glow): a LightingNode of their own added to the material's lights at each build,
 *   calling the lighting model's `direct` as three's lights do (so the material's own BRDF lights them).
 * - Key-light terms (`registerArkKeyLight` + `keyLitBy`): more of the key light (the sun or moon, the scene's shadow
 *   casting directional light) on a material, after three's own: a coat's second highlight, light through thin edges.
 *   As the GLSL's `directLight` after lights_fragment_begin: the light's colour with its shadow.
 *
 * A material names what lights it (`userData.arkLights` / `arkKeyLights`, strings: a material's clone keeps them, as the
 * town's batched and sided copies need); the hook makes the nodes and terms at each build of a material naming them.
 */
import {diffuseColor, lightTargetDirection, positionViewDirection, transformedNormalView} from "three/tsl";
import {DirectionalLightNode, NodeMaterial, type LightingNode, type Material, type Node, type ShaderNodeObject} from "three/webgpu";

type N = ShaderNodeObject<Node>;

/** What a key-light term is handed: in view space, the light's colour with its shadow, the surface's diffuse colour. */
export type ArkKeyLightInput = {lightDirection: N; lightColour: N; normal: N; viewDirection: N; diffuse: N};
/** A key-light term's light: added to the direct specular and diffuse light. */
export type ArkKeyLightTerms = {specular: N; diffuse: N};
export type ArkKeyLightTerm = (material: Material, light: ArkKeyLightInput) => ArkKeyLightTerms | null;

const extraLights = new Map<string, (material: Material) => LightingNode | null>();
const keyLights = new Map<string, ArkKeyLightTerm>();

/** An extra light by `name`: `make` gives the material's own LightingNode (a new one each build), or null for none. */
export function registerArkLight(name: string, make: (material: Material) => LightingNode | null): void {
    extraLights.set(name, make);
    installLightsHook();
}

/** `material` lit by the extra lights `names` too (registered before or after). */
export function litBy(material: Material, ...names: string[]): void {
    addNames(material, "arkLights", names);
    installLightsHook();
}

/** A key-light term by `name`: given the building material and the light, its extra light (null: none for it). */
export function registerArkKeyLight(name: string, term: ArkKeyLightTerm): void {
    keyLights.set(name, term);
    installKeyLightHook();
}

/** `material` lit by the key-light terms `names` too. */
export function keyLitBy(material: Material, ...names: string[]): void {
    addNames(material, "arkKeyLights", names);
    installKeyLightHook();
}

function addNames(material: Material, key: "arkLights" | "arkKeyLights", names: string[]): void {
    const had = (material.userData[key] as string[] | undefined) ?? [];
    const all = Array.from(new Set([...had, ...names]));
    if (all.length === had.length) return;
    material.userData[key] = all;
    material.needsUpdate = true;
}

let lightsHooked = false;
function installLightsHook(): void {
    if (lightsHooked) return;
    lightsHooked = true;
    const proto = NodeMaterial.prototype as unknown as {setupLights: (builder: unknown) => unknown};
    const setupLights = proto.setupLights;
    proto.setupLights = function (this: Material, input: unknown) {
        return withArkLights(this, setupLights.call(this, input) as LightsOfBuild | null, input as LightsBuilder);
    };
}

type LightsOfBuild = {getLights: () => LightingNode[]};
type LightsBuilder = {renderer: {lighting: {createNode: (lights: LightingNode[]) => unknown}}};
/** A build's lights (`lights`, the scene's) with `material`'s extra lights: a lights node of its own when it has any. */
export function withArkLights(material: Material, lights: LightsOfBuild | null, builder: LightsBuilder): unknown {
    const names = material.userData?.arkLights as string[] | undefined;
    if (!lights || !names?.length) return lights;
    const extra: LightingNode[] = [];
    for (const name of names) {
        const node = extraLights.get(name)?.(material);
        if (node) extra.push(node);
    }
    if (extra.length === 0) return lights;
    // (A lights node of its own per build: one shared by several materials lit only the first built.)
    return builder.renderer.lighting.createNode([...lights.getLights(), ...extra]);
}

/** The key light: set by the core (`core.ts`, the scene's shadow-casting directional light); null: any directional. */
let keyLightOf: () => unknown = () => null;
export function setArkKeyLight(find: () => unknown): void {
    keyLightOf = find;
}

let keyHooked = false;
function installKeyLightHook(): void {
    if (keyHooked) return;
    keyHooked = true;
    type Built = {material: Material; context: {reflectedLight: {directSpecular: N; directDiffuse: N}}};
    const proto = DirectionalLightNode.prototype as unknown as {setup: (this: {light: unknown; colorNode: N}, builder: Built) => unknown};
    const setup = proto.setup;
    proto.setup = function (builder: Built) {
        const result = setup.call(this, builder);
        const material = builder.material;
        const names = material?.userData?.arkKeyLights as string[] | undefined;
        if (!names?.length) return result;
        const key = keyLightOf();
        if (key && key !== this.light) return result;
        const input: ArkKeyLightInput = {
            lightDirection: lightTargetDirection(this.light as never) as unknown as N,
            lightColour: this.colorNode,
            normal: transformedNormalView as unknown as N,
            viewDirection: positionViewDirection as unknown as N,
            diffuse: (diffuseColor as unknown as N).rgb
        };
        const reflected = builder.context.reflectedLight;
        for (const name of names) {
            const terms = keyLights.get(name)?.(material, input);
            if (!terms) continue;
            reflected.directSpecular.addAssign(terms.specular);
            reflected.directDiffuse.addAssign(terms.diffuse);
        }
        return result;
    };
}

/** What lights `material` beyond the scene's lights, for its render objects' key (a shared build lit otherwise is another). */
export function arkLightsKey(material: object): string {
    const userData = (material as {userData?: Record<string, unknown>}).userData;
    const lights = userData?.arkLights as string[] | undefined;
    const key = userData?.arkKeyLights as string[] | undefined;
    return (lights?.length ? `|L${lights.join(",")}` : "") + (key?.length ? `|K${key.join(",")}` : "");
}
