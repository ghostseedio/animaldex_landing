/**
 * WEBGPU (RIG-FIX for coordinator 70, 12-05: "near-black hard shadows"): the library trees' material (`asset-trees.ts`
 * windMaterial: every decor and forest-fill tree, wild and town) in TSL, port "vegetation:asset-tree". Unported, its
 * leaves' cut-out (pass 3's atlas) never ran: every leaf card drew whole, and cast whole, one solid shadow per crown
 * where WebGL casts dappled light (the golden house_fields' oak).
 * - begin_vertex: the sway (the asset's weights in COLOR_1), the gusts, each leaf's flutter fading out 25 → 70 m →
 *   positionNode (the tree's own frame: its place and axes from the instance texture, `rig/instance-data.ts`).
 * - LEAF_TEX_VERTEX: the leaf's atlas cell from the code in the vertex colour's alpha → a varying.
 * - clipping_planes_fragment: the atlas alpha's cut (and the near trees' near fade) → colorNode's discard; the same
 *   cut in the shadow pass → `shadowNode` (`shadows.ts` cutoutShadow; WebGL's leafDepthMaterial, which stays GLSL:
 *   the caster is drawn as itself there, its sway with it).
 * - color_fragment: the leaf picture's shade, the bark's lift, grain, plates and cracks, moss at the foot, the
 *   conifers' needles; the near trees' close bark colour and lichen → colorNode (the vertex colour applied here: the
 *   material's own vertex-colour step turned off; its alpha is the leaf code, never opacity).
 * - normal_fragment_begin, normal_fragment_maps and the near bump: a back face lit as the front; the bark's relief, each
 *   leaf's fold, curl and veins from its picture, and the near trees' close bark → normalNode (stage 2: the values the
 *   colour works out handed on as properties, their screen derivatives taken as WebGL's).
 * - lights_fragment_end: the sky's light through a crown seen from below and the sun's through a leaf, plus the
 *   conifers' extra sky → emissiveNode (the same sum: BRDF_Lambert(diffuse) × light, added to the outgoing light); the
 *   sky's light is the scene's hemisphere light plus the image-based light from straight up (stage 2: WebGL's
 *   getIBLIrradiance(up), the scene's environment at its roughest level × π × its intensity).
 */
import {Discard, Fn, If, abs, atan2, attribute, cameraPosition, cameraViewMatrix, clamp, cos, cross, dFdx, dFdy, diffuseColor, distance, dot, faceDirection, float, floor, int, inverseSqrt, length, mat3, max, min, mix, modelWorldMatrix, normalView, normalize, pmremTexture, positionGeometry, positionView, property, reference, select, sign, sin, smoothstep, sqrt, step, texture, transformedNormalView, uniform, uniformArray, varying, vec2, vec3, vec4, vertexColor} from "three/tsl";
import {Color, Vector4, type HemisphereLight, type MeshStandardNodeMaterial, type Node, type Object3D, type ShaderNodeObject, type Texture} from "three/webgpu";
import {registerGpuPort} from "@/ark-scene/gpu/ports";
import {arkTime, arkWind, sunColour, sunDirectionWorld} from "@/ark-scene/gpu/webgpu/uniforms";
import {arkNoise} from "@/ark-scene/gpu/webgpu/noise";
import {cutoutShadow} from "@/ark-scene/gpu/webgpu/shadows";
import {instanceLists} from "@/ark-scene/gpu/webgpu/ports/rig/instance-data";
import {gustAt, gustiness, nearFadeDiscard} from "@/ark-scene/gpu/webgpu/ports/vegetation/foliage";
import {treeFoot} from "@/ark-scene/gpu/webgpu/ports/vegetation/tree-foot";
import {LEAF_CELLS, LEAF_CUT, leafAtlasTexture, leafCellUniform} from "@/ark-scene/leaf-atlas";

type N = ShaderNodeObject<Node>;
export type AssetTreePortOptions = {doubleSided: boolean; near: boolean; conifer: boolean};

/** A node built with the builder in hand (r170 calls a Fn without inputs with the builder first). */
const built = <B>(f: (builder: B) => unknown): N => (Fn(f as never) as unknown as () => N)();
const TAU = 6.2831853;

/**
 * `uniform vec4 arkLeafCells[]`: each cell's rect in the atlas (constant), one array node per material. (RIG-FIX, 12-05,
 * "street trees bare at night": one node shared by every tree material read zeros in the builds after the first
 * shot's, so every leaf took the atlas's empty corner and was cut.)
 */
const leafCells = (): N => {
    const flat = leafCellUniform();
    return uniformArray(LEAF_CELLS.map((_, i) => new Vector4(flat[i * 4], flat[i * 4 + 1], flat[i * 4 + 2], flat[i * 4 + 3])) as never, "vec4") as unknown as N;
};

/** `hemisphereLights[0].skyColor`: the scene's sky fill (its colour × intensity), as WebGL's light uniforms. */
const fillOf = new WeakMap<object, HemisphereLight | null>();
const skyFill = new Color(0, 0, 0);
const hemiSky = uniform(skyFill).onRenderUpdate(((frame: {scene?: Object3D | null}) => {
    const value = skyFill;
    const scene = frame.scene;
    if (!scene) return value;
    let light = fillOf.get(scene);
    if (light === undefined || (light && light.parent !== scene)) {
        light = (scene.children.find((child) => (child as HemisphereLight).isHemisphereLight) as HemisphereLight | undefined) ?? null;
        fillOf.set(scene, light);
    }
    if (light && light.visible) value.copy(light.color).multiplyScalar(light.intensity);
    else value.setRGB(0, 0, 0);
    return value;
}) as never) as unknown as N;

registerGpuPort<AssetTreePortOptions>("vegetation:asset-tree", (target, options) => {
    const material = target as MeshStandardNodeMaterial & {shadowNode?: unknown};
    if (material.userData.arkAssetTreePorted) return material;
    material.userData.arkAssetTreePorted = true;
    const {near, conifer} = options;
    const list = instanceLists() as unknown as (name: string) => N;
    const wind = arkWind as unknown as N;
    const time = arkTime as unknown as N;
    const weights = attribute("color_1", "vec4") as unknown as N;
    const atlas = leafAtlasTexture();

    // MARK: The leaf's atlas cell (LEAF_TEX_VERTEX: the code in the vertex colour's alpha; 255 none)
    const code = floor(attribute("color", "vec4").w.mul(255).add(0.5));
    const cell = floor(code.div(16));
    const corner = code.sub(cell.mul(16));
    const cv = floor(corner.div(3));
    const cells = leafCells();
    const rect = cells.element(int(min(cell, LEAF_CELLS.length - 1)));
    const leafTex = varying(vec3(rect.xy.add(vec2(corner.sub(cv.mul(3)), cv).mul(0.5).mul(rect.zw)), select(code.lessThan(254.5), float(1), float(0)))) as unknown as N;
    const leafy = varying(smoothstep(0.02, 0.1, weights.z)) as unknown as N;
    const local = varying(positionGeometry) as unknown as N;
    const texel = () => texture(atlas, leafTex.xy) as unknown as N;
    const isLeaf = () => step(0.5, leafTex.z);
    // (What the colour works out and the normal reads: the leaf's texel, the bark's relief, the near bark's height and share.)
    const leafP = property("vec4", "arkLeafTexel") as unknown as N;
    const reliefP = property("float", "arkBarkRelief") as unknown as N;
    const barkHP = property("float", "arkBarkH") as unknown as N;
    const barkNearP = property("float", "arkBarkNear") as unknown as N;

    // MARK: Position (begin_vertex)
    material.positionNode = built((builder: {object?: {isInstancedMesh?: boolean}}) => {
        const instanced = builder.object?.isInstancedMesh === true;
        const p = vec3(positionGeometry).toVar() as unknown as N;
        if (instanced) {
            // LOOK 12-06: a buttressed foot on a slope (`tree-foot-skirt.ts`): its lowest band taken down to the ground
            // under it where that is lower (the downhill fins no longer hang); zeros (every other tree) leave it be.
            const foot = treeFoot() as unknown as N;
            const ground = foot.x.mul(p.x).add(foot.y.mul(p.z)).add(foot.z);
            p.y.assign(select(p.y.lessThan(foot.w), min(p.y, ground), p.y));
        }
        const root = instanced ? list("arkM3").xyz : (vec3(0) as unknown as N);
        const gust = length(wind);
        const along = wind.div(max(gust, 1e-3));
        const phase = weights.y.mul(TAU);
        const wave = sin(time.mul(1.24617).add(phase).add(root.x.mul(0.19)).add(root.z.mul(0.15))).add(sin(time.mul(2.59705).add(phase.mul(1.7)).add(root.x.mul(0.4))).mul(0.4));
        const treeGust = gustAt(root.xz, wind, time).mul(gustiness(wind));
        const bend = weights.x.mul(max(p.y, 0).mul(0.06).add(0.25));
        p.xz.addAssign(along.mul(wave.mul(0.65).add(0.35).add(treeGust.mul(0.9))).mul(bend).mul(0.09).mul(gust));
        const leaf = weights.w.mul(TAU);
        const own = instanced ? vec4(list("arkM0").xyz.mul(positionGeometry.x).add(list("arkM1").xyz.mul(positionGeometry.y)).add(list("arkM2").xyz.mul(positionGeometry.z)).add(root), 1) : vec4(positionGeometry, 1);
        const seenFrom = modelWorldMatrix.mul(own).xyz;
        const nearLeaf = float(1).sub(smoothstep(25, 70, distance(seenFrom, cameraPosition)));
        p.addAssign(vec3(sin(time.mul(7.1).add(leaf)), sin(time.mul(6.30413).add(leaf.mul(1.3))).mul(0.6), cos(time.mul(6.70206).add(leaf))).mul(weights.z.mul(0.025).mul(gust.add(0.4)).mul(nearLeaf)));
        return p;
    }) as never;

    // MARK: Colour (clipping_planes_fragment's cut, color_fragment)
    material.vertexColors = false;
    material.colorNode = built((builder: {material: {color: Color}; geometry: {hasAttribute: (n: string) => boolean}}) => {
        const leafTexel = texel();
        leafP.assign(leafTexel);
        reliefP.assign(0);
        barkHP.assign(0);
        barkNearP.assign(0);
        const texd = isLeaf();
        If(texd.greaterThan(0.5).and(leafTexel.a.lessThan(LEAF_CUT)), () => {
            Discard();
        });
        if (near) nearFadeDiscard();
        const leafyF = max(leafy, texd);
        const vc = builder.geometry.hasAttribute("color") ? (vertexColor(0) as unknown as N).rgb : (vec3(1) as unknown as N);
        const c = vec3(uniform(builder.material.color as never)).mul(vc).toVar() as unknown as N;
        c.mulAssign(mix(1, leafTexel.r.mul(2), texd));
        const wood = float(1).sub(leafyF);
        const grain = arkNoise(vec2(atan2(local.z, local.x).mul(5), local.y.mul(1.6))).mul(0.6).add(arkNoise(local.xz.mul(9).add(local.y.mul(2))).mul(0.4));
        const lift = mix(1.55, 1, smoothstep(0.05, 0.14, dot(c, vec3(0.3, 0.59, 0.11))));
        c.mulAssign(mix(1, lift.mul(grain.mul(0.44).add(0.78)), wood));
        const away = length(positionView);
        if (near) {
            // The close bark: darker furrows, lighter ridges, a few lichen flecks (within 3 m).
            const around0 = atan2(local.z, local.x);
            const barkH = arkNoise(vec2(around0.mul(26), local.y.mul(3.2))).mul(0.7).add(arkNoise(vec2(around0.mul(70), local.y.mul(11))).mul(0.3)).sub(smoothstep(0.82, 0.95, arkNoise(vec2(around0.mul(9), local.y.mul(14)))).mul(0.5));
            const barkNear = wood.mul(float(1).sub(smoothstep(1.2, 3.2, away)));
            const lichen = smoothstep(0.84, 0.93, arkNoise(local.xz.mul(95).add(local.y.mul(60)))).mul(smoothstep(0.4, 0.7, arkNoise(local.xz.mul(6).add(local.y.mul(3)))));
            const bark = mix(c.mul(clamp(barkH, 0, 1).mul(0.62).add(0.62)), vec3(0.3, 0.34, 0.25), lichen.mul(0.35));
            c.assign(mix(c, bark, barkNear));
            barkHP.assign(barkH);
            barkNearP.assign(barkNear);
        }
        {
            // p2 (town2): bark plates, cracks and lenticels at every distance, faded out by 120 m.
            const around = atan2(local.z, local.x);
            const wrap = smoothstep(-1.5707963, -3.1415927, around);
            const plates = vec2(around.mul(11), local.y.mul(1.25));
            const platesW = vec2(around.add(TAU).mul(11), local.y.mul(1.25));
            const furrow = mix(arkNoise(plates), arkNoise(platesW), wrap);
            const fineN = mix(arkNoise(plates.mul(vec2(2.7, 3.4)).add(7.1)), arkNoise(platesW.mul(vec2(2.7, 3.4)).add(7.1)), wrap);
            const crack = smoothstep(0.78, 0.92, mix(arkNoise(vec2(around.mul(4), local.y.mul(9))), arkNoise(vec2(around.add(TAU).mul(4), local.y.mul(9))), wrap));
            const ridge = smoothstep(0.28, 0.72, furrow.mul(0.72).add(fineN.mul(0.28)));
            const pale = smoothstep(0.05, 0.14, dot(c, vec3(0.3, 0.59, 0.11)));
            const lenticel = smoothstep(0.66, 0.8, mix(arkNoise(vec2(around.mul(7), local.y.mul(16))), arkNoise(vec2(around.add(TAU).mul(7), local.y.mul(16))), wrap));
            const foot = float(1).sub(smoothstep(0.3, 1.6, local.y));
            const seen = wood.mul(float(1).sub(smoothstep(45, 120, away)));
            const darkBark = ridge.mul(0.82).add(0.42).mul(float(1).sub(crack.mul(0.5)));
            const paleBark = float(1).sub(lenticel.mul(0.5)).mul(mix(1, ridge.mul(0.4).add(0.45), foot));
            c.mulAssign(mix(1, mix(darkBark, paleBark, pale), seen));
            // Within ~30 m, as relief on the shading normal (below).
            reliefP.assign(mix(ridge.sub(crack.mul(0.6)), foot.mul(ridge).sub(lenticel.mul(0.3)), pale).mul(wood).mul(float(1).sub(smoothstep(14, 32, away))));
        }
        // Moss on the roots and the trunk's foot, in patches.
        const moss = wood.mul(float(1).sub(smoothstep(0.25, 1.1, local.y))).mul(smoothstep(0.4, 0.68, arkNoise(local.xz.mul(7).add(local.y.mul(4)))));
        c.assign(mix(c, vec3(0.075, 0.115, 0.03).mul(grain.mul(0.4).add(0.8)), moss.mul(0.75)));
        if (conifer) {
            const grey = dot(c, vec3(0.3, 0.59, 0.11));
            const needle = mix(vec3(grey), c, 0.55).mul(vec3(1.22, 1.1, 0.68));
            c.assign(mix(c, needle.mul(1.35), leafyF));
        }
        // (The colour's alpha carried the leaf code: every tree is opaque.)
        return vec4(c, 1);
    }) as never;

    // MARK: The shadow: the same cut (leafDepthMaterial's)
    material.shadowNode = cutoutShadow(Fn(() => select(isLeaf().greaterThan(0.5), texel().a, float(1)))(), float(LEAF_CUT)) as never;

    // MARK: Normal (normal_fragment_begin, normal_fragment_maps, the near bump)
    // The face's normal turned to the camera (DOUBLE_SIDED's; a front face's own on a single-sided tree), bumped as WebGL
    // does, then times faceDirection: three multiplies by it again, the flips cancel.
    material.normalNode = Fn(() => {
        const n = normalize(normalView.mul(faceDirection)).toVar();
        const rdx = dFdx(positionView);
        const rdy = dFdy(positionView);
        // p2 (town2): the bark's relief (three's surface-gradient bump).
        const q1 = cross(rdy, n);
        const q2 = cross(n, rdx);
        const qdet = dot(rdx, q1);
        const qgrad = sign(qdet).mul(dFdx(reliefP).mul(q1).add(dFdy(reliefP).mul(q2))).mul(0.03);
        n.assign(normalize(abs(qdet).mul(n).sub(qgrad)));
        // Pass 3: each leaf's fold, curl and veins from its picture (perturbNormal2Arb, the frame from the atlas position's
        // screen derivatives: a mirrored card turns its frame with it).
        const lst0 = dFdx(leafTex.xy);
        const lst1 = dFdy(leafTex.xy);
        const lq1p = cross(rdy, n);
        const lq0p = cross(n, rdx);
        const lT = lq1p.mul(lst0.x).add(lq0p.mul(lst1.x));
        const lB = lq1p.mul(lst0.y).add(lq0p.mul(lst1.y));
        const ldet = max(dot(lT, lT), dot(lB, lB));
        const lscale = select(ldet.equal(0), float(0), inverseSqrt(ldet));
        const lxy = leafP.yz.mul(2).sub(1).mul(0.9);
        const lmap = vec3(lxy, sqrt(max(0, float(1).sub(dot(lxy, lxy)))));
        const lbent = normalize(mat3(lT.mul(lscale), lB.mul(lscale), n).mul(lmap));
        n.assign(normalize(mix(n, lbent, isLeaf().mul(step(1e-8, ldet)))));
        if (near) {
            // The close bark's relief, only close up.
            const r1 = cross(rdy, n);
            const r2 = cross(n, rdx);
            const det = dot(rdx, r1);
            const grad = sign(det).mul(dFdx(barkHP).mul(r1).add(dFdy(barkHP).mul(r2))).mul(0.035);
            n.assign(normalize(mix(n, normalize(abs(det).mul(n).sub(grad)), barkNearP)));
        }
        return n.mul(faceDirection);
    })() as never;

    // MARK: Light through the leaves (lights_fragment_end), as an emissive term of the same size
    material.emissiveNode = built((builder: {environmentNode?: {isTextureNode?: boolean; value?: Texture | null} | null; scene: object}) => {
        const leafyF = max(leafy, isLeaf());
        const normal = transformedNormalView;
        const up = cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz.normalize();
        // (The side the camera sees: light from beyond it comes through. vViewPosition = −positionView.)
        const seenSide = select(dot(normal, positionView.negate()).lessThan(0), normal.negate(), normal);
        const down = clamp(dot(seenSide, up).negate(), 0, 1);
        // The sky overhead: its hemisphere light, plus the image-based light from straight up (getIBLIrradiance(up)).
        const env = builder.environmentNode;
        const overhead = env?.isTextureNode && env.value ? (pmremTexture(env.value, vec3(0, 1, 0), float(1)) as unknown as N).rgb.mul(Math.PI).mul(reference("environmentIntensity", "float", builder.scene)) : null;
        const sky = overhead ? (hemiSky as unknown as N).add(overhead) : (hemiSky as unknown as N);
        const sunView = cameraViewMatrix.mul(vec4(sunDirectionWorld, 0)).xyz.normalize();
        const through = (sunColour as unknown as N).mul(clamp(dot(seenSide.negate(), sunView), 0, 1)).mul(0.25);
        const lambert = diffuseColor.rgb.mul(1 / Math.PI);
        let light = sky.mul(down.mul(0.55).add(0.2).mul(leafyF).add(float(1).sub(leafyF).mul(0.18))).add(through.mul(leafyF));
        if (conifer) {
            const nearBy = float(1).sub(smoothstep(6, 22, length(positionView)));
            light = light.add(sky.mul(vec3(0.95, 1, 0.78)).mul(leafyF).mul(down.mul(0.6).add(0.3)).mul(nearBy.mul(0.45).add(0.55)));
        }
        return lambert.mul(light);
    }) as never;
    return material;
});
