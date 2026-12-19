import type {ArkCameraView, ArkLocated} from "@/ark-scene/types";

/**
 * GROWTH v4 (coordinator 70: "the Grey Heron and the peafowl are still small in frame; enforce the subject filling
 * 30–50%"): how much of the picture an animal's body takes in a view, measured, not assumed. Pure.
 *
 * The body is a box: its length along its heading, a third of that across, its height; the box's corners projected
 * through the camera (vertical field of view `fov` degrees, `aspect` width over height). Its fill is the larger of
 * the share of the picture's width and of its height the corners span (an upright phone's picture: a long body by its
 * width, a tall one by its height), 1 or more when it does not fit, Infinity when part of it is behind the lens.
 */

type Body = Pick<ArkLocated, "x" | "y" | "z" | "length" | "height" | "yaw">;

/** The view's eye and its axes. */
function axes(view: ArkCameraView) {
    const sinP = Math.sin(view.polar);
    const eye = {x: view.target.x + view.distance * sinP * Math.sin(view.azimuth), y: view.target.y + view.distance * Math.cos(view.polar), z: view.target.z + view.distance * sinP * Math.cos(view.azimuth)};
    const d = Math.max(view.distance, 1e-6);
    const fwd = {x: (view.target.x - eye.x) / d, y: (view.target.y - eye.y) / d, z: (view.target.z - eye.z) / d};
    // right = fwd × up, up' = right × fwd
    let right = {x: -fwd.z, y: 0, z: fwd.x};
    const r = Math.hypot(right.x, right.z);
    right = r > 1e-6 ? {x: right.x / r, y: 0, z: right.z / r} : {x: 1, y: 0, z: 0};
    const up = {x: right.y * fwd.z - right.z * fwd.y, y: right.z * fwd.x - right.x * fwd.z, z: right.x * fwd.y - right.y * fwd.x};
    return {eye, fwd, right, up};
}

/** The picture's span of these bodies together: [x0, x1, y0, y1] in -1..1 of its width and height, or null (behind the lens). */
export function arkBodiesSpan(view: ArkCameraView, bodies: readonly Body[], aspect: number, fov: number): [number, number, number, number] | null {
    const {eye, fwd, right, up} = axes(view);
    const tan = Math.tan((fov * Math.PI) / 360);
    const wide = tan * Math.max(aspect, 0.1);
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const body of bodies) {
        const along = {x: Math.sin(body.yaw), z: Math.cos(body.yaw)};
        const half = Math.max(body.length, 0.001) / 2;
        const side = half / 3;
        const tall = Math.max(body.height, 0.001) / 2;
        for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) {
            const p = {x: body.x + along.x * half * a + along.z * side * b, y: body.y + tall * c, z: body.z + along.z * half * a - along.x * side * b};
            const v = {x: p.x - eye.x, y: p.y - eye.y, z: p.z - eye.z};
            const depth = v.x * fwd.x + v.y * fwd.y + v.z * fwd.z;
            // (Behind the lens, or within 2 cm of it; CLIP-MACRO: a tiny one's macro view is a centimetre or two off, so
            // the margin is a fifth of the view's distance there.)
            if (depth < Math.min(0.02, view.distance * 0.2)) return null;
            const sx = (v.x * right.x + v.y * right.y + v.z * right.z) / (depth * wide);
            const sy = (v.x * up.x + v.y * up.y + v.z * up.z) / (depth * tan);
            x0 = Math.min(x0, sx);
            x1 = Math.max(x1, sx);
            y0 = Math.min(y0, sy);
            y1 = Math.max(y1, sy);
        }
    }
    return Number.isFinite(x0) ? [x0, x1, y0, y1] : null;
}

/** The share of the picture these bodies take (the larger of width and height), Infinity when behind the lens. */
export function arkBodiesFill(view: ArkCameraView, bodies: readonly Body[], aspect: number, fov: number): number {
    const span = arkBodiesSpan(view, bodies, aspect, fov);
    if (!span) return Infinity;
    return Math.max((span[1] - span[0]) / 2, (span[3] - span[2]) / 2);
}

/** The subject's fill kept within these (GROWTH v4), everyone in the picture still within `ALL_MOST`. */
export const ARK_FILL_LEAST = 0.3;
export const ARK_FILL_MOST = 0.5;
export const ARK_FILL_ALL_MOST = 0.9;

/**
 * The scale on a view's distance that brings the subject's fill into [least, most] (1: it is already), never so near
 * that the others framed with it leave the picture (their span within `ALL_MOST`, and every corner on screen with a
 * margin). Fill goes as one over the distance near enough, so the scale is the fill's ratio, then checked.
 */
export function arkFillScale(view: ArkCameraView, subject: Body, all: readonly Body[], aspect: number, fov: number, band: {least?: number; most?: number} = {}): number {
    const least = band.least ?? ARK_FILL_LEAST;
    const most = band.most ?? ARK_FILL_MOST;
    const fill = arkBodiesFill(view, [subject], aspect, fov);
    if (!Number.isFinite(fill)) return 1.25;
    let scale = 1;
    if (fill < least) scale = fill / (least + 0.03);
    else if (fill > most) scale = fill / (most - 0.03);
    if (scale >= 1 || all.length < 2) return Math.min(Math.max(scale, 0.2), 4);
    // Nearer: no further than keeps everyone in (halving the gap until it does, a few times).
    for (let i = 0; i < 6 && scale < 1; i++) {
        const span = arkBodiesSpan({...view, distance: view.distance * scale}, all, aspect, fov);
        if (span && Math.max((span[1] - span[0]) / 2, (span[3] - span[2]) / 2) <= ARK_FILL_ALL_MOST && span[0] > -0.98 && span[1] < 0.98 && span[2] > -0.98 && span[3] < 0.98) break;
        scale = (scale + 1) / 2;
        if (scale > 0.97) scale = 1;
    }
    return Math.max(scale, 0.2);
}
