/**
 * WEBGPU core (SURFACES for coordinator 70, 12-06: gecko_wall "a uniform +6 offset", RIG-FIX's flip readiness report):
 * r170's `HemisphereLightNode` weighs sky against ground by `normalView · normalize(lightPosition)`, a normal in the
 * camera's frame against the light's place in the world's. WebGL (`getHemisphereLightIrradiance`) turns the light's
 * direction into the camera's frame first (its rotation only), as here. Where the camera looks level the two agree;
 * looking down they do not: the gecko's house wall, seen 19 degrees from above, took the fill a third sky and two
 * thirds ground instead of half and half. Measured with only the fill on it (pinned at 3, no sun, no environment):
 * WebGL 77.6/85.6/99.4, WebGPU 73.5/75.2/81.4, now 77.8/85.7/99.6. Every surface not square to the view's tilt had
 * it, by its own angle. (The wall's offset left, 5/5/7, is the environment light's: LOOK's PMREM, `env-rotation.ts`.)
 */
import * as webgpu from "three/webgpu";
import {HemisphereLight, HemisphereLightNode} from "three/webgpu";
import {cameraViewMatrix, vec4} from "three/tsl";

/** r170's `lightPosition` (exported by three/webgpu, not in its types): the light's place in the world. */
const lightPosition = (webgpu as unknown as {lightPosition: (light: unknown) => unknown}).lightPosition;

class ArkHemisphereLightNode extends HemisphereLightNode {
    constructor(light: HemisphereLight | null = null) {
        super(light as never);
        // (The light's direction (its place from the origin, as WebGL's) turned into the camera's frame: the view
        // matrix's rotation alone, w = 0. Its position node kept: `update` binds it to the light.)
        const self = this as unknown as {lightDirectionNode: unknown};
        self.lightDirectionNode = cameraViewMatrix.mul(vec4(lightPosition(light) as never, 0)).xyz.normalize();
    }
}

/** The renderer's light library: a hemisphere light lit by its direction in the camera's frame, as WebGL's. */
export function fixHemisphereLight(renderer: object): void {
    const library = (renderer as {library?: {lightNodes?: Map<unknown, unknown>}}).library;
    library?.lightNodes?.set(HemisphereLight, ArkHemisphereLightNode);
}
