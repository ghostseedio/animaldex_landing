/**
 * Lane LOOK brief 3 item 4: the gusts' CPU twin of `ARK_GUST_GLSL` (`glsl.ts`), for the trees' sway on the CPU
 * (`tree-assets.ts` treeSway: an animal on a branch moves with it). No imports: the page's first JavaScript may reach it.
 */
/** A gust's share at a point (0 between gusts, 1 in one) times the wind's gustiness, as the shader's arkGustAt * arkGustiness. */
export function arkGustShare(x: number, z: number, windX: number, windY: number, time: number): number {
    const blow = Math.hypot(windX, windY);
    const dx = windX / Math.max(blow, 1e-3);
    const dz = windY / Math.max(blow, 1e-3);
    const along = x * dx + z * dz;
    const across = x * -dz + z * dx;
    const g = 0.5 + 0.5 * Math.sin(along * 0.08 - time * 0.62832 + 1.7 * Math.sin(across * 0.031) + 0.9 * Math.sin(along * 0.023 + across * 0.017));
    const t = Math.min(Math.max((blow - 0.5) / 1.1, 0), 1);
    return g * g * g * (0.1 + 0.9 * t * t * (3 - 2 * t));
}
