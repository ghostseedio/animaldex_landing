/**
 * LOOK's ports, registered in the WebGPU build (`gpu/webgpu/register.ts` imports this file). Each name is called where
 * its material (or object) is made (`gpuPort` / `gpuObject`, `gpu/ports.ts`); parity notes per port in its own file.
 */
import type {Points, ShaderMaterial} from "three/webgpu";
import {gpuService, registerGpuPort, registerGpuService, type NodePostFactory} from "@/ark-scene/gpu/ports";
import {ARK_GRADE} from "@/ark-scene/grade";
import type {GradeNode} from "@/ark-scene/gpu/webgpu/post-chain";
import {arkFogScene, setArkFogNode} from "@/ark-scene/gpu/webgpu/fog";
import {lookAirFog} from "@/ark-scene/gpu/webgpu/ports/look/air";
import {lookFoliage} from "@/ark-scene/gpu/webgpu/ports/look/foliage";
import {gradePass} from "@/ark-scene/gpu/webgpu/ports/look/grade";
import {lookLowGradeOutput} from "@/ark-scene/gpu/webgpu/ports/look/low-grade-output";
import {standInFor} from "@/ark-scene/gpu/webgpu/ports/look/from-shader";
import {lookJungleDim, lookJungleHaze, lookJungleMist, lookJungleShafts} from "@/ark-scene/gpu/webgpu/ports/look/jungle";
import {lookLandform, lookLandformFoam} from "@/ark-scene/gpu/webgpu/ports/look/landform";
import {lookFireflies, lookSmallLife, lookSnowFalling} from "@/ark-scene/gpu/webgpu/ports/look/points";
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
registerGpuPort<{uniforms: Record<string, {value: unknown}>}>("look:landform", (m, p) => lookLandform(m as Node, p));
registerGpuPort<{time: {value: number}}>("look:landform-foam", (m, p) => lookLandformFoam(m as never, p));
registerGpuPort<{uniforms: Record<string, {value: unknown}>}>("look:sandstone", (m, p) => lookSandstone(m as Node, p));
registerGpuPort("look:snow-floe", (m) => lookSnowFloe(m as Node));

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

// The low tier's grade, in the renderer's frame-buffer output (`low-grade-output.ts`): installed on the renderer the
// post chain is made for (post.ts makes it once, on every tier). (`gpu/webgpu/register.ts` imports the post chain first.)
const corePost = gpuService<NodePostFactory>("core:post");
if (corePost) {
    registerGpuService<NodePostFactory>("core:post", (renderer, scene, camera) => {
        lookLowGradeOutput(renderer as never);
        return corePost(renderer, scene, camera);
    });
}
