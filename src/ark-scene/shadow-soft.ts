/**
 * SHADOWS lane (2026-12-01): the sun's shadow as a real one falls. Three's PCFSoft is a fixed blur of about a texel and a
 * half: every edge as soft as every other, a giraffe's head as sharp as its hooves. The sun is a disc half a degree
 * across, so a shadow is sharp where the thing that casts it touches the ground and softer the further it is from it
 * (contact hardening). This patches three's shadow chunk once, for every material that takes the sun's shadow:
 *
 * - `shadowRadius` > 1.5 (the high tier: `ArkLighting.fitShadow`): percentage-closer soft shadows. A blocker search over
 *   the widest penumbra drawn, then a filter as wide as the sun's disc makes it at that distance (`shadowRadius` is
 *   the penumbra in texels per unit of the map's depth), PCFSoft's own smooth kernel where it is under a texel and a
 *   half. Lit (no blocker) and full shade (all blockers) end early.
 * - 1.1 < `shadowRadius` <= 1.5 (the medium tier): PCFSoft as before.
 * - Both fade out over the last 6% of the box, so a shadow never ends in a straight line or pops as the box moves.
 * - Any other light (three's default radius 1): untouched.
 */
import {Matrix4, ShaderChunk, Vector2, type Texture} from "three";

/** The widest penumbra drawn, in texels (the blocker search's radius too). */
export const PCSS_MAX_TEXELS = 6;

/** A Vogel (golden-angle) disc of n points, radius 1. */
function vogel(n: number): string {
    const points: string[] = [];
    for (let i = 0; i < n; i++) {
        const r = Math.sqrt((i + 0.5) / n);
        const a = i * 2.399963229728653;
        points.push(`vec2(${(r * Math.cos(a)).toFixed(5)}, ${(r * Math.sin(a)).toFixed(5)})`);
    }
    return points.join(", ");
}

const ARK_SOFT_SHADOW = `
const vec2 arkShadowDisc[16] = vec2[](${vogel(16)});
float arkPcfSoft( sampler2D shadowMap, vec2 shadowMapSize, vec4 shadowCoord ) {
	vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
	float dx = texelSize.x;
	float dy = texelSize.y;
	vec2 uv = shadowCoord.xy;
	vec2 f = fract( uv * shadowMapSize + 0.5 );
	uv -= f * texelSize;
	return (
		texture2DCompare( shadowMap, uv, shadowCoord.z ) +
		texture2DCompare( shadowMap, uv + vec2( dx, 0.0 ), shadowCoord.z ) +
		texture2DCompare( shadowMap, uv + vec2( 0.0, dy ), shadowCoord.z ) +
		texture2DCompare( shadowMap, uv + texelSize, shadowCoord.z ) +
		mix( texture2DCompare( shadowMap, uv + vec2( -dx, 0.0 ), shadowCoord.z ), texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, 0.0 ), shadowCoord.z ), f.x ) +
		mix( texture2DCompare( shadowMap, uv + vec2( -dx, dy ), shadowCoord.z ), texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, dy ), shadowCoord.z ), f.x ) +
		mix( texture2DCompare( shadowMap, uv + vec2( 0.0, -dy ), shadowCoord.z ), texture2DCompare( shadowMap, uv + vec2( 0.0, 2.0 * dy ), shadowCoord.z ), f.y ) +
		mix( texture2DCompare( shadowMap, uv + vec2( dx, -dy ), shadowCoord.z ), texture2DCompare( shadowMap, uv + vec2( dx, 2.0 * dy ), shadowCoord.z ), f.y ) +
		mix( mix( texture2DCompare( shadowMap, uv + vec2( -dx, -dy ), shadowCoord.z ), texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, -dy ), shadowCoord.z ), f.x ),
			 mix( texture2DCompare( shadowMap, uv + vec2( -dx, 2.0 * dy ), shadowCoord.z ), texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, 2.0 * dy ), shadowCoord.z ), f.x ), f.y )
	) * ( 1.0 / 9.0 );
}
float arkSoftShadow( sampler2D shadowMap, vec2 shadowMapSize, float spread, vec4 shadowCoord ) {
	vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
	// (A turn of the disc per pixel, interleaved gradient noise: a few rings of grain, never bands.)
	float turn = 6.28318530718 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
	mat2 spin = mat2( cos( turn ), sin( turn ), -sin( turn ), cos( turn ) );
	float found = 0.0;
	float depth = 0.0;
	for ( int i = 0; i < 16; i += 2 ) {
		float d = unpackRGBAToDepth( texture2D( shadowMap, shadowCoord.xy + spin * arkShadowDisc[ i ] * ${PCSS_MAX_TEXELS.toFixed(1)} * texelSize ) );
		if ( d < shadowCoord.z ) { found += 1.0; depth += d; }
	}
	if ( found < 0.5 ) return arkPcfSoft( shadowMap, shadowMapSize, shadowCoord );
	float penumbra = clamp( ( shadowCoord.z - depth / found ) * spread, 0.0, ${PCSS_MAX_TEXELS.toFixed(1)} );
	if ( penumbra < 1.5 ) return arkPcfSoft( shadowMap, shadowMapSize, shadowCoord );
	float lit = 0.0;
	for ( int i = 0; i < 16; i ++ ) lit += texture2DCompare( shadowMap, shadowCoord.xy + spin * arkShadowDisc[ i ] * penumbra * texelSize, shadowCoord.z );
	return lit / 16.0;
}
`;

const PCF_SOFT_OPEN = "#elif defined( SHADOWMAP_TYPE_PCF_SOFT )";
const VSM_OPEN = "#elif defined( SHADOWMAP_TYPE_VSM )";
const GET_SHADOW = "float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {";
const RETURN = "return mix( 1.0, shadow, shadowIntensity );";

/** Patch three's shadow chunk (once; a chunk not as expected is left as it is). Exported for the test. */
export function patchShadowChunk(chunk: string): string {
    if (chunk.includes("arkSoftShadow")) return chunk;
    const start = chunk.indexOf(PCF_SOFT_OPEN);
    const end = chunk.indexOf(VSM_OPEN, start);
    const at = chunk.indexOf(GET_SHADOW);
    const back = chunk.indexOf(RETURN, at);
    if (start < 0 || end < 0 || at < 0 || back < 0 || !(at < start && start < end && end < back)) return chunk;
    const soft = `${PCF_SOFT_OPEN}

			if ( shadowRadius > 1.5 ) shadow = arkSoftShadow( shadowMap, shadowMapSize, shadowRadius, shadowCoord );
			else shadow = arkPcfSoft( shadowMap, shadowMapSize, shadowCoord );
			// (SHADOWS lane: out over the box's last 6%, never a straight edge.)
			if ( shadowRadius > 1.1 ) {
				vec2 arkEdge = min( shadowCoord.xy, 1.0 - shadowCoord.xy );
				shadow = mix( 1.0, shadow, smoothstep( 0.0, 0.06, min( arkEdge.x, arkEdge.y ) ) );
			}

		`;
    return chunk.slice(0, at) + ARK_SOFT_SHADOW + "\n" + chunk.slice(at, start) + soft + chunk.slice(end);
}

ShaderChunk.shadowmap_pars_fragment = patchShadowChunk(ShaderChunk.shadowmap_pars_fragment);

/**
 * The penumbra's growth for the shader (`shadowRadius`), in texels per unit of the map's depth: the sun's disc (0.53°)
 * makes a shadow 0.93 cm wider for every metre between the caster and the ground. (1.2 cm with haze, and 12 texels at
 * most, blurred a tree's dappled shade into a grey wash and an animal's legs with it: the disc alone, 6 texels at most.)
 */
export function sunSpread(depthRange: number, mapSize: number, boxWidth: number): number {
    return (depthRange * 0.0093 * mapSize) / Math.max(boxWidth, 1e-3);
}

/**
 * SHADOWS lane (milestone 3, water): the sun's shadow map for a shader three does not light (the sea's and the fresh
 * water's `ShaderMaterial`). `lighting.ts` keeps it current (the map, its matrix, how much of the light in clear water
 * is the sun's); `arkSunLitAt(world)` is 1 in the sun, 0 in a caster's shadow, faded out at the box's edge and outside it.
 * In the water it darkens the light scattered in the water and the sun's glint (a swimmer's shadow on the surface; a
 * tree's shade on a pond), never the sky's reflection; the bed under shallows has its own shadow from the ground's
 * material.
 */
export const ARK_SUN_SHADOW = {
    arkSunShadowMap: {value: null as Texture | null},
    arkSunShadowMatrix: {value: new Matrix4()},
    arkSunShadowSize: {value: new Vector2(2048, 2048)},
    arkSunShadowStrength: {value: 0}
};

export const SUN_SHADOW_GLSL = `
#include <packing>
uniform sampler2D arkSunShadowMap;
uniform mat4 arkSunShadowMatrix;
uniform vec2 arkSunShadowSize;
uniform float arkSunShadowStrength;
float arkSunLitAt(vec3 world) {
    if (arkSunShadowStrength <= 0.0) return 1.0;
    vec4 c = arkSunShadowMatrix * vec4(world, 1.0);
    c.xyz /= c.w;
    if (c.x <= 0.0 || c.x >= 1.0 || c.y <= 0.0 || c.y >= 1.0 || c.z >= 1.0) return 1.0;
    vec2 t = 1.5 / arkSunShadowSize;
    float lit = 0.0;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) lit += step(c.z - 0.0004, unpackRGBAToDepth(texture2D(arkSunShadowMap, c.xy + vec2(float(i), float(j)) * t)));
    vec2 e = min(c.xy, 1.0 - c.xy);
    return mix(1.0, lit / 9.0, smoothstep(0.0, 0.06, min(e.x, e.y)));
}
`;
