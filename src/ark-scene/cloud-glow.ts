/**
 * LOOK 5 (lane ARK-FOOD for coordinator 70, LOOK brief 1 item 5): sunset light on the clouds.
 *
 * A low sun lights a cloud deck from below, through the most air: its light reaches their undersides orange, then, as
 * the sun goes under the horizon, the clouds still high enough to see it glow pink for some minutes (the afterglow),
 * until the Earth's shadow climbs past them (the sun some 6-7° under). Mid-morning to mid-afternoon there is none.
 * `cloudGlowAt(elevation)` is how strong it is (0-1) and its colour (sRGB, 0-1) for the sun's true elevation
 * (degrees, negative under the horizon), the same at dawn as at dusk. Pure.
 */
type Rgb = [number, number, number];
const STOPS: Array<{at: number; rgb: Rgb}> = [
    {at: -7, rgb: [0.62, 0.42, 0.62]},
    {at: -3.5, rgb: [0.96, 0.5, 0.6]},
    {at: 0, rgb: [1.0, 0.56, 0.42]},
    {at: 5, rgb: [1.0, 0.62, 0.36]},
    {at: 12, rgb: [1.0, 0.78, 0.55]}
];
const smooth = (x: number, a: number, b: number) => {
    const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
    return t * t * (3 - 2 * t);
};

export function cloudGlowAt(elevation: number): {strength: number; rgb: Rgb} {
    const strength = (1 - smooth(elevation, 2, 12)) * smooth(elevation, -7, -2.5);
    const e = Math.min(Math.max(elevation, STOPS[0].at), STOPS[STOPS.length - 1].at);
    let i = 0;
    while (i < STOPS.length - 2 && e > STOPS[i + 1].at) i++;
    const a = STOPS[i];
    const b = STOPS[i + 1];
    const t = (e - a.at) / (b.at - a.at);
    return {strength, rgb: [0, 1, 2].map((k) => a.rgb[k] + (b.rgb[k] - a.rgb[k]) * t) as Rgb};
}
