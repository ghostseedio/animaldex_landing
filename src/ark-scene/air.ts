/**
 * Lane LOOK, item 1 (coordinator 70, 2026-12-04; the owner: "ways to see the volcano in the background, gorgeous
 * sunsets... how do they do it in typical games?"): aerial perspective. The air between the eye and a far landform
 * scatters light into the view, so a far ridge is paler and takes the air's colour, and ridges behind ridges read as
 * layered silhouettes: soft blue at noon, dusky purple against an orange sky at sunset, near black under the moon.
 *
 * Done in three's fog chunk, so every fogged material has it on every tier with no extra pass (the low tier has none):
 * before the scene's linear fog (which stays as it was, the far horizon's and the streaming edge's), the light the air
 * adds along the view ray is mixed in:
 *  - how much: the ray's optical depth through air whose density falls off with height (an exponential atmosphere,
 *    integrated along the ray: valleys and the sea's surface hazier than a summit), from `start` metres out, so an
 *    animal a few tens of metres away is untouched;
 *  - its colour: the sky's (the haze colour of the hour, leaning to the zenith's blue), plus the sun's light scattered
 *    forward toward the eye (a lobe round the sun's direction: the air glows round a low sun).
 * Every colour and amount follows the scene's real clock and sun (`lighting.ts` sets it from `daylightAt`, the
 * weather's cloud). `airAt` is the pure part.
 */

import {Color, ShaderChunk, ShaderLib, UniformsLib} from "three";
import type {ArkDaylight} from "@/lib/ark-daylight";

/**
 * The air's uniform, shared by every material (a typed array, so three's uniform cloning keeps it shared):
 * `vec4 arkAir[6]`: [0] the sky's haze (linear rgb), strength (0: off); [1] the sun's scattered light (linear rgb),
 * density at the base (per metre); [2] the sun's direction, the density's falloff height (m); [3] the start (m), the base
 * height (m), the most the air may cover (0-1), unused; [4] and [5] the sky's haze, and the haze with the sun's light
 * full on it, as they are on the screen (tone mapped and encoded here, once, for the tier drawn straight to the screen:
 * three mixes fog in after a material's tone mapping, and doing it per pixel cost a fifth of a millisecond a layer).
 * [6] and [7]: the low mist's (item 7, `mist.ts` stepMist writes them): its colour, its amount (0: off); its base height,
 * thickness (m), density at the base (per metre), start (m).
 */
export const ARK_AIR = {value: new Float32Array(32)};

export type ArkAir = {
    sky: [number, number, number];
    sun: [number, number, number];
    strength: number;
    density: number;
    falloff: number;
    start: number;
    most: number;
};

/** The air's density at sea level: half the light from a point 800 m away along the sea's surface is the air's. */
export const AIR_HALF_METRES = 800;
/** The density falls by e every this many metres up (a scale height, shortened to the island's size). */
export const AIR_FALLOFF = 110;
/** Within this distance the air adds nothing (an animal close by keeps its own colours). */
export const AIR_START = 60;

const smooth = (e0: number, e1: number, x: number) => {
    const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
    return t * t * (3 - 2 * t);
};
const scratch = new Color();
const linear = (hex: string): [number, number, number] => {
    scratch.set(hex);
    return [scratch.r, scratch.g, scratch.b];
};
const mix3 = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * The air for an hour (`daylightAt`) and the weather's cloud (0-1): its colours in linear light, as the fog's are.
 *
 * The sky's haze is the hour's haze colour (`fog`) leaning to the zenith's blue: a little at noon (soft blue), more as
 * the sun goes down (the air away from a low sun is lit by the blue sky alone: purple-blue against the orange), and a
 * shade under the sky's brightness, so a ridge in it is a silhouette a step darker than the sky behind it. The sun's
 * part is its light's colour, strongest with the sun low (the long path through the air) and none with it set; under
 * cloud the sun's part goes and the haze greys.
 */
export function airAt(day: ArkDaylight, cloud = 0): ArkAir {
    const elevation = day.elevation;
    const low = 1 - smooth(2, 22, elevation);
    const night = day.night;
    const fog = linear(day.fog);
    const zenith = linear(day.zenith);
    // (Bolder, coordinator 70 12-04.) The evening's golden hour fills the air with amber, the sun's own light scattered in
    // it (the morning's stays cool: the dawn is pastel). With the sun on the horizon the air away from it goes the purple
    // of the sky alone, deep enough that far ridges stand as clear silhouettes.
    const purple: [number, number, number] = [0.32, 0.2, 0.46];
    const amber = mix3(fog, linear(day.light.color), 0.5);
    const golden = day.hours >= 12 ? smooth(2, 6, elevation) * (1 - smooth(12, 24, elevation)) : 0;
    const horizon = (1 - smooth(1, 6, elevation)) * smooth(-8, -2, elevation);
    let sky = mix3(fog, zenith, 0.28 + 0.32 * horizon * (1 - night) + 0.12 * night);
    sky = mix3(sky, amber, 0.5 * golden);
    sky = mix3(sky, mix3(sky, purple, 0.55), horizon * (1 - night));
    const bright = 0.95 - 0.45 * low * (1 - night) - 0.3 * night;
    sky = sky.map((c) => c * bright) as [number, number, number];
    const overcast = smooth(0.2, 0.9, cloud);
    if (overcast > 0) {
        const grey = 0.2126 * sky[0] + 0.7152 * sky[1] + 0.0722 * sky[2];
        sky = mix3(sky, [grey, grey, grey], 0.5 * overcast);
    }
    const sunUp = smooth(-4, 1, elevation);
    const sunColour = mix3(linear(day.light.color), fog, 0.3);
    const sunPart = sunUp * (0.15 + 0.65 * (1 - smooth(8, 40, elevation))) * (1 - 0.85 * overcast);
    return {
        sky,
        sun: sunColour.map((c) => c * sunPart) as [number, number, number],
        strength: 1,
        // (A clear midday's air is clearer than a low sun's: the haze thins to a little over half as the sun climbs.)
        // (A low sun's long path: the air is thicker toward evening and dawn, half again as dense with the sun on the horizon.)
        density: (Math.LN2 / AIR_HALF_METRES) * (1 - 0.45 * smooth(15, 45, elevation) * (1 - overcast)) * (1 + 0.6 * low * (1 - night)),
        falloff: AIR_FALLOFF,
        start: AIR_START,
        most: 0.9
    };
}

/** three's ACES filmic tone mapping (`tonemapping_pars_fragment`), then sRGB's encoding: a linear colour as the screen shows it. */
export function toScreen([r, g, b]: [number, number, number], exposure: number): [number, number, number] {
    const k = exposure / 0.6;
    const [x, y, z] = [r * k, g * k, b * k];
    const i = [0.59719 * x + 0.35458 * y + 0.04823 * z, 0.076 * x + 0.90834 * y + 0.01566 * z, 0.0284 * x + 0.13383 * y + 0.83777 * z];
    const f = i.map((v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081));
    const o = [1.60475 * f[0] - 0.53108 * f[1] - 0.07367 * f[2], -0.10208 * f[0] + 1.10813 * f[1] - 0.00605 * f[2], -0.00327 * f[0] - 0.07276 * f[1] + 1.07602 * f[2]];
    return o.map((v) => {
        const c = Math.min(Math.max(v, 0), 1);
        return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** 0.41666 - 0.055;
    }) as [number, number, number];
}

/**
 * Into the shared uniform (`strength` 0 turns the air off: under the sea, or a scene with no daylight). `exposure`: the
 * renderer's tone mapping exposure (the screen colours).
 */
export function setAir(air: ArkAir | null, sun: {x: number; y: number; z: number}, exposure: number, baseHeight = 0, balance: [number, number, number] = [1, 1, 1]) {
    const v = ARK_AIR.value;
    // (Development: __arkAirOff for a before and after, and the frame-time A/B, in one page.)
    if (!air || (process.env.NODE_ENV !== "production" && (globalThis as {__arkAirOff?: boolean}).__arkAirOff === true)) {
        v[3] = 0;
        return;
    }
    // (The screen colours are only read on the tier drawn straight to the screen, which has no grade pass: the hour's white
    // balance (`grade.ts`) goes into them, as it goes into that tier's lights.)
    const b = balance;
    const skyScreen = toScreen([air.sky[0] * b[0], air.sky[1] * b[1], air.sky[2] * b[2]], exposure);
    const sunScreen = toScreen([(air.sky[0] + air.sun[0]) * b[0], (air.sky[1] + air.sun[1]) * b[1], (air.sky[2] + air.sun[2]) * b[2]], exposure);
    v.set([air.sky[0], air.sky[1], air.sky[2], air.strength, air.sun[0], air.sun[1], air.sun[2], air.density, sun.x, sun.y, sun.z, air.falloff, air.start, baseHeight, air.most, 0, ...skyScreen, 0, ...sunScreen, 0]);
}

/**
 * Per vertex: the view ray in world space (camera to point, from the vertex's view-space position), and the air's mean
 * density along it. That mean depends on the two ends' heights only (an exponential atmosphere: the density's integral
 * over the climb, over the climb), so it is exact on flat ground and the sea and smooth everywhere else, and the pixel is
 * left one exp.
 */
const VERTEX_PARS = `
#ifdef USE_FOG
	uniform vec4 arkAir[ 8 ];
	varying vec4 vArkAirRay;
#endif`;
const VERTEX = `
#ifdef USE_FOG
	// (The view matrix is a rotation and a move: its rotation's inverse is its transpose, v * M.)
	vArkAirRay.xyz = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;
	{
		float arkAirH = max( arkAir[ 2 ].w, 1.0 );
		float arkAirY = cameraPosition.y - arkAir[ 3 ].y;
		float arkAirDy = vArkAirRay.y;
		float arkAirF0 = exp( - max( arkAirY, 0.0 ) / arkAirH );
		float arkAirF1 = exp( - max( arkAirY + arkAirDy, 0.0 ) / arkAirH );
		// (Never under its least: both ends under the base, the density is the base's.)
		vArkAirRay.w = abs( arkAirDy ) > 0.5 ? max( ( arkAirF0 - arkAirF1 ) * arkAirH / arkAirDy, min( arkAirF0, arkAirF1 ) ) : arkAirF0;
	}
#endif`;
const FRAGMENT_PARS = `
#ifdef USE_FOG
	uniform vec4 arkAir[ 8 ];
	varying vec4 vArkAirRay;
#endif`;
/**
 * Before the scene's fog: the air's light along the ray, in the space the fragment is in here (three mixes fog after tone
 * mapping and the output's encoding: on a tier drawn straight to the screen, the screen's, made on the CPU; into the post
 * chain, linear), so the air looks the same on every tier.
 */
export const AIR_FRAGMENT = `
#ifdef USE_FOG
	if ( arkAir[ 0 ].w > 0.0 ) {
		float arkAirD = length( vArkAirRay.xyz );
		float arkAirRun = arkAirD - arkAir[ 3 ].x;
		if ( arkAirRun > 0.0 ) {
			float arkAirAmount = arkAir[ 3 ].z * ( 1.0 - exp( - arkAir[ 1 ].w * arkAirRun * vArkAirRay.w ) );
			float arkAirMu = max( dot( vArkAirRay.xyz, arkAir[ 2 ].xyz ) / arkAirD, 0.0 );
			// (The forward lobe, mu^8: the air glows round the sun, not over the half of the view toward it.)
			float arkAirLobe = arkAirMu * arkAirMu;
			arkAirLobe *= arkAirLobe;
			arkAirLobe *= arkAirLobe;
			#ifdef TONE_MAPPING
			vec3 arkAirLight = mix( arkAir[ 4 ].rgb, arkAir[ 5 ].rgb, arkAirLobe );
			#else
			vec3 arkAirLight = linearToOutputTexel( vec4( arkAir[ 0 ].rgb + arkAir[ 1 ].rgb * arkAirLobe, 1.0 ) ).rgb;
			#endif
			gl_FragColor.rgb = mix( gl_FragColor.rgb, arkAirLight, arkAirAmount * min( arkAir[ 0 ].w, 1.0 ) );
		}
	}
	#ifndef TONE_MAPPING
	// Lane LOOK item 7 (mist.ts): the low mist, an exponential layer over its base, its thickness along the ray worked out
	// for the ray's two ends' heights (the high and medium tiers, into the post chain: linear light; off on the low tier).
	if ( arkAir[ 6 ].w > 0.0 ) {
		float arkMistRun = length( vArkAirRay.xyz ) - arkAir[ 7 ].w;
		if ( arkMistRun > 0.0 ) {
			float arkMistH = max( arkAir[ 7 ].y, 0.5 );
			float arkMistY0 = cameraPosition.y - arkAir[ 7 ].x;
			float arkMistDy = vArkAirRay.y;
			float arkMistF0 = exp( - max( arkMistY0, 0.0 ) / arkMistH );
			float arkMistF1 = exp( - max( arkMistY0 + arkMistDy, 0.0 ) / arkMistH );
			float arkMistMean = abs( arkMistDy ) > 0.05 ? max( ( arkMistF0 - arkMistF1 ) * arkMistH / arkMistDy, min( arkMistF0, arkMistF1 ) ) : arkMistF1;
			float arkMistAmount = arkAir[ 6 ].w * ( 1.0 - exp( - arkAir[ 7 ].z * arkMistRun * arkMistMean ) );
			gl_FragColor.rgb = mix( gl_FragColor.rgb, arkAir[ 6 ].rgb, arkMistAmount );
		}
	}
	#endif
#endif`;

const PATCHED = "/* ark-air */";

/** Once per page: three's fog chunks carry the air, and every built-in material's uniforms the shared `arkAir`. */
function install() {
    if (ShaderChunk.fog_fragment.includes(PATCHED)) return;
    // (Every piece on its own lines: three's chunks may carry no newline at either end, and a directive must start a line.)
    ShaderChunk.fog_pars_vertex = `${PATCHED}\n${ShaderChunk.fog_pars_vertex}\n${VERTEX_PARS}\n`;
    ShaderChunk.fog_vertex = `\n${ShaderChunk.fog_vertex}\n${VERTEX}\n`;
    ShaderChunk.fog_pars_fragment = `\n${ShaderChunk.fog_pars_fragment}\n${FRAGMENT_PARS}\n`;
    ShaderChunk.fog_fragment = `${PATCHED}\n${AIR_FRAGMENT}\n${ShaderChunk.fog_fragment}\n`;
    // (Custom materials that take the fog's uniforms from UniformsLib.fog get it there; the built-in ones from ShaderLib,
    // built from it before this ran. A material with fog and no arkAir reads zeros: the air off, the fog as it was.)
    (UniformsLib.fog as Record<string, {value: unknown}>).arkAir = ARK_AIR;
    for (const shader of Object.values(ShaderLib) as Array<{uniforms: Record<string, {value: unknown}>}>) {
        if (shader.uniforms && "fogColor" in shader.uniforms) shader.uniforms.arkAir = ARK_AIR;
    }
}

install();
