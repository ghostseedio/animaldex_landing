/**
 * LOOK's ports, registered in the WebGPU build (`gpu/webgpu/register.ts` imports this file). Each name is called where
 * its material (or object) is made (`gpuPort` / `gpuObject`, `gpu/ports.ts`); parity notes per port in its own file.
 */
import {LinearSRGBColorSpace, NoToneMapping, type Points, type ShaderMaterial} from "three/webgpu";
import {gpuService, registerGpuPort, registerGpuService, type NodePostFactory} from "@/ark-scene/gpu/ports";
import {ARK_GRADE} from "@/ark-scene/grade";
import type {GradeNode, GtaoNode, LightShaftNode, LowPictureNode, PhotoDofNode, PhotoFilterNode} from "@/ark-scene/gpu/webgpu/post-chain";
import {ARK_PHOTO} from "@/ark-scene/photo-filters";
import {ARK_LOW_GRADE} from "@/ark-scene/grade-low";
import {arkFogScene, setArkFogNode} from "@/ark-scene/gpu/webgpu/fog";
import {lookAirFog} from "@/ark-scene/gpu/webgpu/ports/look/air";
import {lookAnimal, lookFeatherLight, lookPetCoat, lookPetCoatRoughness, type AnimalLookPort, type AnimalRigHooks} from "@/ark-scene/gpu/webgpu/ports/look/animal-look";
import {lookPetPaint, lookPetPaintRoughness, paintMarks} from "@/ark-scene/gpu/webgpu/ports/look/pet-paint";
import {materialRoughness, property, renderOutput, uniform, vec4} from "three/tsl";
import {arkDaylight, arkRim} from "@/ark-scene/gpu/webgpu/uniforms";
import {lookDefines} from "@/ark-scene/animal-look";
import {keyLitBy, registerArkKeyLight, type ArkKeyLightInput, type ArkKeyLightTerms} from "@/ark-scene/gpu/webgpu/lights";
import type {AnimalMaterialOptions} from "@/ark-scene/animal-material";
import {lookFoliage} from "@/ark-scene/gpu/webgpu/ports/look/foliage";
import {gradePass, lowGrade, photoDof, photoFilter} from "@/ark-scene/gpu/webgpu/ports/look/grade";
import {lookGtao} from "@/ark-scene/gpu/webgpu/ports/look/gtao";
import {lookReef} from "@/ark-scene/gpu/webgpu/ports/look/reef";
import {lookLightShafts} from "@/ark-scene/gpu/webgpu/ports/look/light-shafts";
import {lookReflect, lookReflectNormal} from "@/ark-scene/gpu/webgpu/ports/look/reflect";
import {lookLowGradeOutput} from "@/ark-scene/gpu/webgpu/ports/look/low-grade-output";
import {standInFor} from "@/ark-scene/gpu/webgpu/ports/look/from-shader";
import {lookJungleDim, lookJungleHaze, lookJungleMist, lookJungleShafts} from "@/ark-scene/gpu/webgpu/ports/look/jungle";
import {lookLandform, lookLandformFoam} from "@/ark-scene/gpu/webgpu/ports/look/landform";
import {lookFireflies, lookSmallLife, lookSnowFalling} from "@/ark-scene/gpu/webgpu/ports/look/points";
import {lookRubble} from "@/ark-scene/gpu/webgpu/ports/look/rubble";
import {lookSandstone} from "@/ark-scene/gpu/webgpu/ports/look/sandstone";
import {lookScrub} from "@/ark-scene/gpu/webgpu/ports/look/scrub";
import {lookRainbow, lookSunGlow} from "@/ark-scene/gpu/webgpu/ports/look/sky-billboards";
import {lookCloudDome, lookDayDome, lookNightDome} from "@/ark-scene/gpu/webgpu/ports/look/sky-domes";
import {lookSky} from "@/ark-scene/gpu/webgpu/ports/look/sky-haze";
import {lookSnowFloe} from "@/ark-scene/gpu/webgpu/ports/look/snow-floe";
import {lookLeaves, lookTownFoliage} from "@/ark-scene/gpu/webgpu/ports/look/town-leaves";

type Node = Parameters<typeof lookFoliage>[0];

/** A ShaderMaterial look: its node stand-in, shaded by `look`. */
const shader = (look: (m: ReturnType<typeof standInFor>) => void) => (source: object) => {
    const m = standInFor(source as ShaderMaterial);
    look(m);
    return m;
};

// Mesh materials (node materials already in this build): shaded in place.
registerGpuPort("look:foliage", (m) => lookFoliage(m as Node));
registerGpuPort("look:town-foliage", (m) => lookTownFoliage(m as Node));
registerGpuPort<{indoor: boolean}>("look:town-leaves", (m, p) => lookLeaves(m as Node, p));
registerGpuPort("look:scrub", (m) => lookScrub(m as Node));
registerGpuPort<{doubleSided: boolean}>("look:reef", (m, p) => lookReef(m as Node, p));
registerGpuPort<{uniforms: Record<string, {value: unknown}>}>("look:landform", (m, p) => lookLandform(m as Node, p));
registerGpuPort<{time: {value: number}}>("look:landform-foam", (m, p) => lookLandformFoam(m as never, p));
registerGpuPort<{uniforms: Record<string, {value: unknown}>}>("look:sandstone", (m, p) => lookSandstone(m as Node, p));
registerGpuPort<{uniforms: Record<string, {value: unknown}>}>("look:rubble", (m, p) => lookRubble(m as Node, p));
registerGpuPort("look:snow-floe", (m) => lookSnowFloe(m as Node));

// The animals' look (A5) on RIG-FIX's animal node material ("rig:animal" hands it on as "look:animal"): its hooks in
// `material.userData.arkRigNodes`, its uniforms in `material.userData.arkUniforms`. With the pass off: untouched.
// (The tier is read once, when the material is made: WebGL recompiles on a tier change, this does not yet.)
registerGpuPort<AnimalMaterialOptions>("look:animal", (target, options) => {
    const material = target as Node & {userData: Record<string, unknown>; map?: unknown};
    const nodes = material.userData.arkRigNodes as AnimalRigHooks | undefined;
    if (!nodes) return;
    const uniforms = material.userData.arkUniforms as Record<string, {value: unknown}>;
    const defines = lookDefines(material as never);
    type KeyLight = NonNullable<AnimalLookPort["keyLight"]>;
    const terms: KeyLight[] = [];
    // A9: a pet's own coat (ARK_PET_COAT, any look): the first albedo hook, as the GLSL's first step after the map.
    const coatSheen = options?.petCoat ? (property("float", "arkCoatSheen") as never) : null;
    if (options?.petCoat && coatSheen) {
        nodes.albedo.push(lookPetCoat(options.petCoat as never, {vary: nodes.vary, at: nodes.varyAt, minY: options.minY, maxY: options.maxY}, Boolean(material.map), coatSheen));
    }
    // Lane PET-LOOK: its photo's whole look, first of all.
    const paint = options?.petPaint && material.map ? paintMarks() : null;
    if (options?.petPaint && paint) nodes.albedo.unshift(lookPetPaint(options.petPaint, {vary: nodes.list("arkVary") as never, through: nodes.vary as never, spare: !options.reflect}, paint) as never);
    // B20: a reflection's normal is flipped in before the look reads it (the mirror draws back faces, lit outward).
    if (options?.reflect) lookReflectNormal(material as never);
    if ("ARK_LOOK" in defines) {
        const port = lookAnimal(material as never, nodes, uniforms as never, {
            tier: Math.max(0, Math.min(2, Number(defines.ARK_LOOK_TIER) || 0)) as 0 | 1 | 2,
            shell: "ARK_SHELL" in defines,
            sexCoat: Boolean(options?.sexCoat),
            petCoat: Boolean(options?.petCoat),
            paint: paint as never,
            map: (material.map ?? null) as never
        }, {rim: arkRim as never, daylight: arkDaylight as never});
        if (port.keyLight) terms.push(port.keyLight);
    }
    // B20: the reflection itself, after every other posed hook (the mirror takes the finished point).
    if (options?.reflect) lookReflect(material as never, nodes as never, options.reflect);
    // (A black coat's gloss, on the roughness the look left: the GLSL's ROUGHNESS, after LOOK_ROUGHNESS.)
    if (coatSheen) {
        const node = material as unknown as {roughnessNode: unknown};
        node.roughnessNode = lookPetCoatRoughness(((node.roughnessNode as never) ?? materialRoughness) as never, coatSheen);
    }
    if (paint) {
        const node = material as unknown as {roughnessNode: unknown};
        node.roughnessNode = lookPetPaintRoughness(((node.roughnessNode as never) ?? materialRoughness) as never, paint.sheen);
    }
    // A8's train sheen and light through the vanes (ARK_FEATHER, with a map; the look pass on or off, as the GLSL).
    if (options?.feather && material.map) {
        const feather = uniform(options.feather);
        terms.push((light) => lookFeatherLight(feather as never, light));
    }
    // (The key light's extra terms, summed (the look's coat and edges, the feather light), by the core's lighting hook.)
    if (terms.length === 0) return;
    animalKeyLight.set(material, (light) => {
        const parts = terms.map((term) => term(light));
        return {specular: parts.map((p) => p.specular).reduce((x, y) => x.add(y)), diffuse: parts.map((p) => p.diffuse).reduce((x, y) => x.add(y))};
    });
    keyLitBy(material as never, "look:animal");
});

/** LOOK_LIGHT (and A8's FEATHER_LIGHT) on an animal material: its terms, as its port made them. */
const animalKeyLight = new WeakMap<object, (light: ArkKeyLightInput) => ArkKeyLightTerms>();
registerArkKeyLight("look:animal", (material, light) => animalKeyLight.get(material)?.(light) ?? null);

// ShaderMaterial looks: a node stand-in each.
registerGpuPort<{haze: boolean}>("look:sky", (m, p) => lookSky(m as ShaderMaterial, p));
registerGpuPort("look:night-dome", shader(lookNightDome));
registerGpuPort("look:cloud-dome", shader(lookCloudDome));
registerGpuPort("look:day-dome", shader(lookDayDome));
registerGpuPort<{distance: number}>("look:sun-glow", (m, p) => shader((s) => lookSunGlow(s, p))(m));
registerGpuPort<{distance: number}>("look:rainbow", (m, p) => shader((s) => lookRainbow(s, p))(m));
registerGpuPort("look:jungle-shafts", shader(lookJungleShafts));
registerGpuPort("look:jungle-mist", shader(lookJungleMist));
registerGpuPort("look:jungle-haze", shader(lookJungleHaze));
registerGpuPort("look:jungle-dim", shader(lookJungleDim));

// Point clouds: instanced quads on their arrays.
registerGpuPort("look:fireflies", (p) => lookFireflies(p as Points));
registerGpuPort("look:small-life", (p) => lookSmallLife(p as Points));
registerGpuPort("look:snow-falling", (p) => lookSnowFalling(p as Points));

// The air, the low mist and the scene's fog: the scene's one fog node (`air.ts`, `mist.ts`). The mist is drawn on
// every tier here (WebGL left it off only where a material tone-maps itself, its low tier; this renderer never does).
setArkFogNode(lookAirFog({fog: () => (arkFogScene()?.fog as never) ?? null, mist: () => true}) as never);

// The hour's grade on medium and high: the post chain's pass after the output transform (`post-chain.ts`), on the shared
// ARK_GRADE the scene sets each frame, with post.ts's vignette. Registered, the chain grades and the lights stop
// carrying the hour's balance (`GRADE_IN_LIGHTS`), as on WebGL.
registerGpuService<GradeNode>("look:grade", (texel, uv) => gradePass(texel, uv, ARK_GRADE, 0.07));

// Photo mode (`post-chain.ts`): the depth of field (`photo-post.ts` DOF_FRAGMENT), the filter (PHOTO_GLSL, on the shared
// ARK_PHOTO), and on low the picture as the renderer's output would make it (tone map, the low grade, encoding).
registerGpuService<GtaoNode>("look:gtao", (colour, depth, camera) => lookGtao(colour, depth as never, camera));
// The light shafts (high; `light-shafts.ts`), after the grade, while the sun throws them (`post.ts` setShafts).
registerGpuService<LightShaftNode>("look:light-shafts", (picture, at, params) => lookLightShafts(picture as never, at as never, params as never));
registerGpuService<PhotoDofNode>("look:photo-dof", (colour, depth, uv, params) => photoDof(colour as never, depth as never, uv, params));
registerGpuService<PhotoFilterNode>("look:photo-filter", (texel, uv) => photoFilter(texel, uv, ARK_PHOTO));
registerGpuService<LowPictureNode>("look:low-picture", (linear) => {
    type Picture = ReturnType<LowPictureNode>;
    const mapped = renderOutput(linear as never, null as never, LinearSRGBColorSpace) as unknown as Picture;
    return renderOutput(vec4(lowGrade(mapped.rgb, ARK_LOW_GRADE), mapped.a) as never, NoToneMapping) as unknown as Picture;
});

// The low tier's grade, in the renderer's frame-buffer output (`low-grade-output.ts`): installed on the renderer the
// post chain is made for (post.ts makes it once, on every tier). (`gpu/webgpu/register.ts` imports the post chain first.)
const corePost = gpuService<NodePostFactory>("core:post");
if (corePost) {
    registerGpuService<NodePostFactory>("core:post", (renderer, scene, camera) => {
        lookLowGradeOutput(renderer as never);
        return corePost(renderer, scene, camera);
    });
}
