/**
 * The hour's grade on the low tier (lane LOOK brief 4, coordinator 70, 2026-12-04: phones' first impression). Low has
 * no post chain: only the grade's white balance went into the lights' colours (`lighting.ts`), where the tone curve
 * muted it, and its colour, contrast and split tones not at all: a golden hour on a phone read as a flat olive-brown
 * wash where medium shows warm light against cool shade.
 *
 * Here the whole grade runs where each material tone-maps: three's `tonemapping_fragment`, which only the low tier
 * compiles (it draws straight to the screen, `TONE_MAPPING` defined; medium and high tone-map in their output pass and
 * grade in theirs). A few multiply-adds per pixel, no pass, no target: on the colour just tone-mapped (0-1, linear),
 * near enough to the picture's sRGB by a square root (and back by its square), the same steps as `GRADE_GLSL` (the
 * brightest things, a lamp, keep their colour). A material without the uniform (a custom shader's own) reads zeros:
 * untouched. */

import {ShaderChunk, ShaderLib, UniformsLib} from "three";
import type {ArkGrade} from "@/ark-scene/grade";

/** `vec4 arkLowGrade[3]`: [0] white balance, saturation; [1] highlights, contrast; [2] shadows, lift. Zeros: no grade. */
export const ARK_LOW_GRADE = {value: new Float32Array(12)};

const PATCHED = "/* ark-low-grade */";

export const LOW_GRADE_GLSL = `
	if ( arkLowGrade[ 0 ].w > 0.0 ) {
		vec3 arkC = sqrt( max( gl_FragColor.rgb, 0.0 ) );
		float arkL = dot( arkC, vec3( 0.2126, 0.7152, 0.0722 ) );
		arkC *= mix( arkLowGrade[ 0 ].rgb, vec3( 1.0 ), smoothstep( 0.65, 0.95, arkL ) );
		arkL = dot( arkC, vec3( 0.2126, 0.7152, 0.0722 ) );
		arkC = mix( vec3( arkL ), arkC, arkLowGrade[ 0 ].w );
		arkC = ( arkC - 0.5 ) * arkLowGrade[ 1 ].w + 0.5;
		arkC += arkLowGrade[ 1 ].rgb * smoothstep( 0.45, 1.0, arkL );
		arkC += arkLowGrade[ 2 ].rgb * ( 1.0 - smoothstep( 0.0, 0.45, arkL ) );
		arkC += ( 1.0 - arkC ) * arkLowGrade[ 2 ].w;
		arkC = clamp( arkC, 0.0, 1.0 );
		gl_FragColor.rgb = arkC * arkC;
	}`;

/** Once per page: the tone-mapping chunk grades, and every built-in material's uniforms carry the shared grade. */
function install() {
    if (ShaderChunk.tonemapping_fragment.includes(PATCHED)) return;
    // (Each piece on its own lines: a directive must start a line.)
    ShaderChunk.tonemapping_pars_fragment = `${ShaderChunk.tonemapping_pars_fragment}\nuniform vec4 arkLowGrade[ 3 ];\n`;
    ShaderChunk.tonemapping_fragment = `${PATCHED}\n#if defined( TONE_MAPPING )\n\tgl_FragColor.rgb = toneMapping( gl_FragColor.rgb );\n${LOW_GRADE_GLSL}\n#endif\n`;
    // (A typed array is shared, not copied, when three clones a built-in material's uniforms.)
    for (const shader of Object.values(ShaderLib) as Array<{uniforms?: Record<string, {value: unknown}>}>) {
        if (shader.uniforms) shader.uniforms.arkLowGrade = ARK_LOW_GRADE;
    }
    // (And the scene's own materials that take the fog's uniforms: the ground, the water.)
    (UniformsLib.fog as Record<string, {value: unknown}>).arkLowGrade = ARK_LOW_GRADE;
}

install();

/** This hour's grade for the low tier (`on`: the low tier is drawing), or none. */
export function setLowGrade(grade: ArkGrade | null) {
    if (!grade) {
        ARK_LOW_GRADE.value.fill(0);
        return;
    }
    // (A warm balance squared: low has no bloom and no sun glow, which on medium add the low sun's warm light; with the
    // grade's own, a phone's golden hour measured R/G 0.84 to medium's 1.14 over the island, still an olive wash. A cool
    // one, the blue hour's, as it is: squared it went past medium's.)
    const [r, g, b] = grade.balance;
    const k = 1 + Math.min(Math.max((r - b) / 0.2, 0), 1);
    ARK_LOW_GRADE.value.set([r ** k, g ** k, b ** k, grade.saturation, ...grade.high, grade.contrast, ...grade.low, grade.lift]);
}
