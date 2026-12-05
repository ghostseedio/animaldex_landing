/**
 * LOOK → WebGPU: the v3 landforms (`landforms.ts` landformMaterial, "look:landform") and the surf round the sea stacks
 * (`landforms.ts` foamMaterial, "look:landform-foam").
 *
 * The landform's GLSL rewrote diffuseColor right after color_fragment (vertex colour × instance tint): sandstone's beds
 * and caprock or a plain body, with the vertex shading kept as detail, snow on the flats, the wet foot of a stack and
 * the foot blended into the ground's colour. r170 multiplies the instance colour AFTER colorNode, which would tint the
 * replaced colour again, so the port runs after three's own diffuse step instead (wrapping `setupDiffuseColor`): there
 * diffuseColor is exactly the GLSL's at that point.
 */
import {diffuseColor, dot, float, max, mix, modelWorldMatrix, normalGeometry, normalize, positionGeometry, reference, sin, smoothstep, step, uv, varying, vec3, vec4, attribute, clamp, select, materialOpacity} from "three/tsl";
import type {MeshBasicNodeMaterial, MeshStandardNodeMaterial, Node, NodeBuilder, ShaderNodeObject} from "three/webgpu";
import {instanceColumnOf} from "@/ark-scene/gpu/webgpu/ports/look/foliage";

type N = ShaderNodeObject<Node>;
type Uniforms = Record<string, {value: unknown}>;
const ref = (u: Uniforms, name: string, type: string) => reference("value", type, u[name]) as unknown as N;

/** "look:landform": `params.uniforms` is the GLSL's own uniforms object (uNotch, uMode, uFootH, uMade, uLuma, uSnow, uBody, uBand, uCap). */
export function lookLandform(material: MeshStandardNodeMaterial, params: {uniforms: Uniforms}): void {
    const u = params.uniforms;
    const notch = ref(u, "uNotch", "float"), mode = ref(u, "uMode", "float"), footH = ref(u, "uFootH", "float"), made = ref(u, "uMade", "float");
    const luma = ref(u, "uLuma", "float"), snow = ref(u, "uSnow", "float");
    const bodyColour = ref(u, "uBody", "color"), bandColour = ref(u, "uBand", "color"), capColour = ref(u, "uCap", "color");

    // VERTEX (in the piece's own frame, then by its instance and model matrices, as the GLSL's mat3s: not a normal matrix).
    const c0 = instanceColumnOf(0)().xyz, c1 = instanceColumnOf(1)().xyz, c2 = instanceColumnOf(2)().xyz, c3 = instanceColumnOf(3)().xyz;
    const p = positionGeometry;
    const placed = c0.mul(p.x).add(c1.mul(p.y)).add(c2.mul(p.z)).add(c3);
    const worldY = modelWorldMatrix.mul(vec4(placed, 1)).y;
    const n = normalGeometry;
    const up = normalize(modelWorldMatrix.mul(vec4(c0.mul(n.x).add(c1.mul(n.y)).add(c2.mul(n.z)), 0)).xyz).y;
    // (The wave-cut notch at the sea's level, on the stacks.)
    const k = float(1).sub(notch.mul(0.26).mul(smoothstep(-0.8, 0.2, worldY)).mul(float(1).sub(smoothstep(0.9, 2.4, worldY))));
    material.positionNode = vec3(p.x.mul(k), p.y, p.z.mul(k));
    const vFoot = varying(attribute("aFoot", "vec4"), "vFoot");
    const vH = varying(p.y.div(made), "vH");
    const vUp = varying(up, "vUp");
    const vWorldY = varying(worldY, "vWorldY");

    // FRAGMENT, after three's diffuse step.
    const base = material.setupDiffuseColor.bind(material);
    material.setupDiffuseColor = (builder: NodeBuilder) => {
        base(builder as never);
        const vColor = diffuseColor.rgb;
        const lum = dot(vColor, vec3(0.299, 0.587, 0.114));
        const detail = clamp(lum.div(luma).mul(0.45).add(0.55), 0.35, 1.5);
        // (Sandstone: horizontal beds of ochre and rust, a lighter caprock.)
        const w = vH.mul(made);
        const beds = sin(w.mul(0.9).add(sin(w.mul(0.23).add(1)).mul(1.6)).add(sin(w.mul(3.1)).mul(0.6))).mul(0.5).add(0.5);
        const sand = mix(mix(bodyColour, bandColour, smoothstep(0.7, 0.97, beds).mul(0.75)), capColour, smoothstep(0.84, 0.93, vH)).mul(detail);
        const body0 = select(mode.greaterThan(0.5).and(mode.lessThan(1.5)), sand, select(mode.greaterThan(1.5), bodyColour.mul(detail), vColor));
        const f = float(1).sub(smoothstep(0, max(footH, 0.001), vH)).mul(step(0.0005, footH)).mul(vFoot.a);
        const snowed = mix(body0, vec3(0.88, 0.91, 0.94), snow.mul(smoothstep(0.5, 0.78, vUp)));
        // (The wet foot: dark below the spray line.)
        const wet = snowed.mul(mix(1, 0.58, notch.mul(float(1).sub(smoothstep(0.3, 2.6, vWorldY)))));
        diffuseColor.assign(vec4(mix(wet, vFoot.rgb, f.mul(0.85)), diffuseColor.a));
    };
}

/** "look:landform-foam": the surf's lace round a stack, surging out and back (`params.time` the GLSL's uTime object). */
export function lookLandformFoam(material: MeshBasicNodeMaterial, params: {time: {value: number}}): void {
    const time = reference("value", "float", params.time) as unknown as N;
    const foam = uv();
    const a6 = foam.x.mul(6.2832);
    const surge = sin(time.mul(0.9).sub(foam.y.mul(5)).add(sin(a6.mul(3)).mul(1.5))).mul(0.5).add(0.5);
    const lace = sin(a6.mul(23).add(sin(a6.mul(7).add(time.mul(0.6))).mul(2)).add(foam.y.mul(9))).mul(0.5).add(0.5);
    const edge = smoothstep(0, 0.12, foam.y).mul(float(1).sub(smoothstep(surge.mul(0.35).add(0.35), 1, foam.y)));
    const opacity = (material.opacityNode as N | null) ?? materialOpacity;
    material.opacityNode = opacity.mul(0.55).mul(edge).mul(lace.mul(lace).mul(0.8).add(0.2)).mul(surge.mul(0.5).add(0.5));
}
