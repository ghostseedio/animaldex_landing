/**
 * Lane LOOK, item 2 (coordinator 70, 2026-12-04): the colour grade follows the hour, as a film's grade follows the light:
 * a cool, soft dawn; the day exactly as it was graded before (`DAY`: animal colours true at noon); a warm golden hour;
 * the blue hour after sunset; a deep blue night (a little less colour, as the eye sees by moonlight). Keyed by the sun's
 * height (`daylightAt`), morning and evening apart, and eased toward neutral under cloud. Never a fixed "pretty" look.
 *
 * Medium and high: the post chain's grade pass reads the shared `ARK_GRADE` (`post.ts`). Low has no pass: there the
 * grade's white balance goes into the lights' colours (`lighting.ts`, `gradeInLights`), which is most of what a grade
 * does to a lit picture, and the air (`air.ts`) carries the hour into the distance on every tier.
 */

import type {ArkDaylight} from "@/lib/ark-daylight";

type Rgb = [number, number, number];

export type ArkGrade = {
    /** White balance: the picture multiplied by it. */
    balance: Rgb;
    saturation: number;
    contrast: number;
    /** Added in the highlights, and in the shadows. */
    high: Rgb;
    low: Rgb;
    /** The blacks lifted toward white by this share (a misty morning's softness). */
    lift: number;
};

/** The day's grade: the post chain's grade as it was before this lane (warm highlights, cool shadows, a touch more colour). */
export const DAY: ArkGrade = {balance: [1, 1, 1], saturation: 1.1, contrast: 1.04, high: [0.028, 0.012, -0.022], low: [-0.012, 0, 0.018], lift: 0};
// (Bolder, coordinator 70 12-04, "read at a glance": golden-hour photographs and game grades shift red about +0.08 to +0.12
// and blue down as much; the shadows of a low sun are warm where its light bounces, purple where the sky lights them.)
/** The golden hour (the sun 6-10° up): amber, long warm light, warm shadows, more colour. */
const GOLDEN: ArkGrade = {balance: [1.11, 1.01, 0.84], saturation: 1.24, contrast: 1.07, high: [0.07, 0.03, -0.045], low: [0.022, 0.004, -0.012], lift: 0};
/** The sun on the horizon: orange to pink, the shadows going purple. */
const SUNSET: ArkGrade = {balance: [1.1, 0.95, 0.9], saturation: 1.28, contrast: 1.06, high: [0.07, 0.01, 0.01], low: [0.006, -0.012, 0.035], lift: 0};
/** Dawn: cool pastel, soft (lower contrast, a lifted, misty black). */
const DAWN: ArkGrade = {balance: [0.95, 0.99, 1.08], saturation: 1.0, contrast: 0.96, high: [0.035, 0.022, 0.035], low: [0, 0.012, 0.03], lift: 0.032};
/** The blue hour: a blue world (bright things, the lamps, keep their own colour: `GRADE_GLSL`). */
const BLUE_HOUR: ArkGrade = {balance: [0.82, 0.92, 1.2], saturation: 1.06, contrast: 1.04, high: [0.01, 0, 0.03], low: [-0.01, 0, 0.045], lift: 0};
/** Night: moonlit blue, a little less colour (as the eye sees by moonlight), readable. */
const NIGHT: ArkGrade = {balance: [0.8, 0.92, 1.2], saturation: 0.8, contrast: 1.07, high: [0, 0.01, 0.035], low: [-0.01, 0, 0.035], lift: 0};
const OVERCAST: ArkGrade = {balance: [0.99, 1, 1.02], saturation: 1.0, contrast: 1.0, high: [0, 0, 0], low: [0, 0, 0.008], lift: 0.01};

/** The keys by the sun's height (degrees), as `daylightAt` keys its light. */
const MORNING: Array<[number, ArkGrade]> = [[-14, NIGHT], [-5, BLUE_HOUR], [3, DAWN], [25, DAY]];
const EVENING: Array<[number, ArkGrade]> = [[-14, NIGHT], [-5, BLUE_HOUR], [0.5, SUNSET], [7, GOLDEN], [25, DAY]];

const smooth = (t: number) => {
    const c = Math.min(Math.max(t, 0), 1);
    return c * c * (3 - 2 * c);
};
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export function mixGrade(a: ArkGrade, b: ArkGrade, t: number): ArkGrade {
    const n = (x: number, y: number) => x + (y - x) * t;
    return {balance: mixRgb(a.balance, b.balance, t), saturation: n(a.saturation, b.saturation), contrast: n(a.contrast, b.contrast), high: mixRgb(a.high, b.high, t), low: mixRgb(a.low, b.low, t), lift: n(a.lift, b.lift)};
}

/** The grade for an hour and the weather's cloud (0-1). */
export function gradeAt(day: ArkDaylight, cloud = 0): ArkGrade {
    const keys = day.hours < 12 ? MORNING : EVENING;
    const e = day.elevation;
    let grade = keys[0][1];
    if (e >= keys[keys.length - 1][0]) grade = keys[keys.length - 1][1];
    else {
        for (let i = 0; i < keys.length - 1; i++) {
            if (e >= keys[i][0] && e < keys[i + 1][0]) {
                grade = mixGrade(keys[i][1], keys[i + 1][1], smooth((e - keys[i][0]) / (keys[i + 1][0] - keys[i][0])));
                break;
            }
        }
    }
    // Under cloud the light is flat and a little cool, whatever the hour (most of the way, never all: night stays night).
    const overcast = smooth((cloud - 0.25) / 0.6) * 0.6;
    return overcast > 0 ? mixGrade(grade, OVERCAST, overcast) : grade;
}

/**
 * The grade's uniform, shared with the post chain's grade pass (a typed array: ShaderPass clones its uniforms, and a
 * typed array stays shared): `vec4 arkGrade[3]`: [0] balance, saturation; [1] high, contrast; [2] low, lift.
 */
export const ARK_GRADE = {value: new Float32Array([...DAY.balance, DAY.saturation, ...DAY.high, DAY.contrast, ...DAY.low, DAY.lift])};

export function setGrade(grade: ArkGrade) {
    ARK_GRADE.value.set([...grade.balance, grade.saturation, ...grade.high, grade.contrast, ...grade.low, grade.lift]);
}

/** The grade, on the sRGB picture (the post chain's grade pass). `c` the colour, `l` its luminance. */
export const GRADE_GLSL = `
    // (The brightest things, a lamp or a lit window, keep their own colour: the white balance is the scene's light.)
    l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c *= mix(arkGrade[ 0 ].rgb, vec3(1.0), smoothstep(0.65, 0.95, l));
    l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l), c, arkGrade[ 0 ].w);
    c = (c - 0.5) * arkGrade[ 1 ].w + 0.5;
    c += arkGrade[ 1 ].rgb * smoothstep(0.45, 1.0, l);
    c += arkGrade[ 2 ].rgb * (1.0 - smoothstep(0.0, 0.45, l));
    c += (1.0 - c) * arkGrade[ 2 ].w;`;

/**
 * Whether the grade's white balance goes into the lights (the low tier, which has no grade pass). Set by the post chain
 * as it builds its tier (`post.ts`); read by the lighting at its next hour (`lighting.ts`).
 */
export const GRADE_IN_LIGHTS = {on: false};
