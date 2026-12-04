/**
 * Photo mode's filters (lane LOOK brief 2, coordinator 70, 2026-12-04): a look laid over the picture as it is graded for its
 * hour, in the photo pass at the end of the post chain (`photo-post.ts`): so a black and white photo stays black and white
 * through everything drawn before it (the light shafts included).
 *
 * Free: Natural (the picture as it is), Golden, Black & White, Vivid. Pro: Film, Misty, Night Vision, and the photo without
 * the AnimalDex mark (`PHOTO_NO_MARK_PRO`). GROWTH's gate decides who has Pro (`pro-gate.ts`); this file only says which
 * filters need it.
 */

type Rgb = [number, number, number];

export type PhotoFilterId = "natural" | "golden" | "bw" | "vivid" | "film" | "misty" | "night";

export type PhotoFilter = {
    id: PhotoFilterId;
    /** Needs Pro. */
    pro: boolean;
    /** The picture multiplied by it (white balance). */
    balance: Rgb;
    saturation: number;
    /** 0 colour … 1 one colour (`tint` times the luminance). */
    mono: number;
    tint: Rgb;
    contrast: number;
    /** The blacks lifted toward white by this share. */
    lift: number;
    /** Film grain's strength (0 none). */
    grain: number;
    /** The corners darkened by this share. */
    vignette: number;
    /** Exposure added, in stops. */
    stops: number;
};

const BASE: Omit<PhotoFilter, "id" | "pro"> = {balance: [1, 1, 1], saturation: 1, mono: 0, tint: [1, 1, 1], contrast: 1, lift: 0, grain: 0, vignette: 0, stops: 0};

export const PHOTO_FILTERS: readonly PhotoFilter[] = [
    {...BASE, id: "natural", pro: false},
    // A warm late light whatever the hour: amber balance, a little more colour, soft corners.
    {...BASE, id: "golden", pro: false, balance: [1.1, 1.0, 0.8], saturation: 1.12, contrast: 1.05, vignette: 0.14},
    {...BASE, id: "bw", pro: false, mono: 1, contrast: 1.14, grain: 0.025, vignette: 0.12},
    {...BASE, id: "vivid", pro: false, saturation: 1.38, contrast: 1.1},
    // Film: softer contrast, lifted blacks, slightly warm and less saturated, grain.
    {...BASE, id: "film", pro: true, balance: [1.04, 1.0, 0.94], saturation: 0.86, contrast: 0.9, lift: 0.045, grain: 0.07, vignette: 0.18},
    // Misty: the air thick and pale, the colours quiet, cool.
    {...BASE, id: "misty", pro: true, balance: [0.97, 1.0, 1.05], saturation: 0.78, contrast: 0.82, lift: 0.13, vignette: 0.06},
    // Night vision: the light amplified and green, grain, a dark ring (as a scope's), for the nocturnal ones.
    {...BASE, id: "night", pro: true, mono: 1, tint: [0.42, 1.0, 0.46], contrast: 1.18, grain: 0.1, vignette: 0.5, stops: 1.6}
];

/** The photo without the AnimalDex mark needs Pro. */
export const PHOTO_NO_MARK_PRO = true;

export function photoFilter(id: string | null | undefined): PhotoFilter {
    return PHOTO_FILTERS.find((filter) => filter.id === id) ?? PHOTO_FILTERS[0];
}

/**
 * The photo pass's uniform (a typed array: the pass's clone keeps it shared): `vec4 arkPhoto[4]`: [0] balance, saturation;
 * [1] tint, mono; [2] contrast, lift, grain, vignette; [3] gain (exposure, on the encoded picture), grain seed, 0, 0.
 */
export const ARK_PHOTO = {value: new Float32Array(16)};

/** Sets the filter and the photo's own exposure (stops, -2 … +2); `seed` moves the grain (a new one per capture). */
export function setPhotoLook(filter: PhotoFilter, stops = 0, seed = 0) {
    // (Stops on the encoded picture: a gain of 2^(stops / 2.2) is about a stop's change to the eye.)
    const gain = Math.pow(2, (filter.stops + stops) / 2.2);
    ARK_PHOTO.value.set([...filter.balance, filter.saturation, ...filter.tint, filter.mono, filter.contrast, filter.lift, filter.grain, filter.vignette, gain, seed % 1000, 0, 0]);
}
setPhotoLook(PHOTO_FILTERS[0]);

/** The filter on the encoded picture: `c` the colour, `l` a float, `vUv` the picture's coordinate. */
export const PHOTO_GLSL = `
    c *= arkPhoto[ 3 ].x;
    c *= arkPhoto[ 0 ].rgb;
    l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l), c, arkPhoto[ 0 ].w);
    c = mix(c, vec3(l) * arkPhoto[ 1 ].rgb, arkPhoto[ 1 ].w);
    c = (c - 0.5) * arkPhoto[ 2 ].x + 0.5;
    c += (1.0 - c) * arkPhoto[ 2 ].y;
    vec2 arkGrainAt = gl_FragCoord.xy + arkPhoto[ 3 ].y * 17.0;
    float arkGrain = fract(sin(dot(arkGrainAt, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    c += arkGrain * arkPhoto[ 2 ].z * (0.5 + 0.5 * (1.0 - l));
    vec2 arkCorner = (vUv - 0.5) * vec2(1.1, 1.0);
    c *= 1.0 - arkPhoto[ 2 ].w * smoothstep(0.25, 0.8, length(arkCorner));`;
