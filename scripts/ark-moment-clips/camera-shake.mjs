/**
 * LONGFORM-1's camera shake check (scripts/ark-story-director/stage.mjs), for the moment clips' own camera (CLIP-VOICES,
 * owner 2026-12-20: "ensure no shaking in videos"). Pure.
 *
 * Each frame's camera as the scene really placed it (`clip-entry.ts` frame().cam: eye x, y, z, its forward x, y, z, and
 * the distance asked for). A frame is a jerk when the view's second difference is over 0.012: its heading or its pitch
 * (rad), or its eye's position relative to the distance it films from. More than 4% of frames jerking is a shaking camera.
 * A cut (a FRIENDS film's beat: `cuts`, frame indexes where a new angle starts) is not a jerk: the frames on either side
 * of it are left out.
 */
const JERK = 0.012;
const SHARE = 0.04;

const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** {frames, jerks, share, shaky, worst}; null when fewer than 10 frames carry a camera. */
export function cameraShake(cams, cuts = []) {
    const skip = new Set();
    for (const cut of cuts) for (let k = cut - 1; k <= cut + 2; k++) skip.add(k);
    let n = 0;
    let jerks = 0;
    let worst = 0;
    for (let i = 2; i < cams.length; i++) {
        const a = cams[i - 2];
        const b = cams[i - 1];
        const c = cams[i];
        if (!a || !b || !c || skip.has(i) || skip.has(i - 1)) continue;
        n += 1;
        const yaw = (v) => Math.atan2(v[3], v[5]);
        const pitch = (v) => Math.asin(Math.max(-1, Math.min(1, v[4])));
        const dYaw = Math.abs(angle(yaw(c) - yaw(b)) - angle(yaw(b) - yaw(a)));
        const dPitch = Math.abs(pitch(c) - 2 * pitch(b) + pitch(a));
        const scale = Math.max(b[6] || Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1, 0.05);
        const dEye = Math.hypot(c[0] - 2 * b[0] + a[0], c[1] - 2 * b[1] + a[1], c[2] - 2 * b[2] + a[2]) / scale;
        const m = Math.max(dYaw, dPitch, dEye);
        worst = Math.max(worst, m);
        if (m > JERK) jerks += 1;
    }
    if (n < 10) return null;
    const share = jerks / n;
    return {frames: n, jerks, share: Math.round(share * 1000) / 1000, shaky: share > SHARE, worst: Math.round(worst * 10000) / 10000};
}
