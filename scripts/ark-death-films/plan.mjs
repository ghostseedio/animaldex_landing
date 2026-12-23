/**
 * The death films' rules (pure: tested in Node). From a scouted pass of the event (who was where, doing what, frame by
 * frame) to the film's shots: the victim, the approach, the catch, the end. Nothing here decides what happened: it only
 * chooses which seconds of the scene's own act are shown, and how near.
 */
export const FPS = 30;
export const ASPECT = 9 / 16;
/** The opening over the prey's shoulder, and the hunter's own shot after it (s); the steepest hunter it can take in. */
export const OVER_S = 1.7, APPROACH_S = 1.6, OVER_SLOPE = 0.22;
/** The snatch is slowed to this much of its own speed. */
export const SLOW = 1 / 3;
/** The blows shown before a lost fight's loser falls (s). */
export const FIGHT_S = 2.6;
export const MIN_S = 6;
export const MAX_S = 10;
const FELL = /^(lie|dead|carcass)$/;
const FIGHT = /fight|clash|butt|spar|wrestle|grapple/;

/** The telling moments of a scouted pass (clip seconds): `scout` = [{t, cast: {id: {x,y,z,yaw,length,act}}}]. */
export function momentsOf(play, scout) {
    const v = (k) => scout[k]?.cast[play.victim];
    const b = (k) => (play.by ? scout[k]?.cast[play.by] : null);
    const at = (k) => (k < 0 ? null : scout[k].t);
    const first = (test, from = 0) => { for (let k = from; k < scout.length; k++) if (test(k)) return k; return -1; };
    const end = scout.at(-1)?.t ?? 0;
    // (The opening, both in one picture from the first frame: over the prey's shoulder to the hunter behind it. The latest
    // OVER_S before the approach in which the hunter stands no higher than the lens can take in with the prey.)
    const overAt = (close) => {
        const last = close - Math.round((APPROACH_S + OVER_S) * FPS);
        let best = null;
        for (let i = Math.max(last - 8 * FPS, 0); i <= last; i += 3) {
            let worst = 0;
            for (let j = i; j <= i + OVER_S * FPS; j += 6) {
                const p = v(j), q = b(j);
                if (!p || !q || !p.act || !p.shown || q.shown === false) { worst = Infinity; break; }
                const gap = Math.hypot(p.x - q.x, p.z - q.z);
                worst = Math.max(worst, Math.abs(q.y - p.y) / Math.max(gap, 0.01), gap > 40 * (q.length || 0.1) ? 1 : 0);
            }
            if (worst <= OVER_SLOPE && (!best || worst + (last - i) * 0.0015 < best.score)) best = {t: at(i), score: worst + (last - i) * 0.0015};
        }
        return best?.t ?? null;
    };
    // (When the hunter is near enough to share the picture for good: a heron ten metres up makes specks of them both.)
    const closeAt = (key) => {
        let i = key;
        while (i > 0) {
            const p = v(i - 1), q = b(i - 1);
            if (!p || !q || Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > 2.6 * Math.max(p.length ?? 0, q.length ?? 0)) break;
            i--;
        }
        return i;
    };
    if (play.kind === "eaten") {
        const k = first((i) => FELL.test(v(i)?.act ?? "") || (v(i)?.act && v(i).hidden));
        const up = k >= 0 && scout.slice(k, k + 1.5 * FPS).some((_, n) => (b(k + n)?.y ?? 0) - (b(k)?.y ?? 0) > (b(k)?.length ?? 1));
        return {key: at(k), close: at(closeAt(k)), over: overAt(closeAt(k)), up, end};
    }
    if (play.kind === "old" || play.kind === "unknown" || play.kind === "starved") {
        const weak = first((i) => /weaken|lie/.test(v(i)?.act ?? ""));
        const down = first((i) => FELL.test(v(i)?.act ?? ""), Math.max(weak, 0));
        return {weak: at(weak), key: at(down), end};
    }
    if (play.kind === "fight" || play.kind === "hurt") {
        const from = first((i) => FIGHT.test(v(i)?.act ?? "") && FIGHT.test(b(i)?.act ?? ""));
        const to = from < 0 ? -1 : first((i) => !FIGHT.test(v(i)?.act ?? ""), from);
        const meet = first((i) => /display/.test(v(i)?.act ?? "") && /display/.test(b(i)?.act ?? ""));
        return {meet: at(meet), key: at(from), fled: at(to), end};
    }
    if (play.kind === "escaped") {
        // (The miss: where the two come nearest while the prey is on the move.)
        let best = -1, gap = Infinity;
        for (let i = 0; i < scout.length; i++) {
            const p = v(i), q = b(i);
            if (!p?.act || !q?.act) continue;
            const d = Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
            if (d < gap - 0.02) { gap = d; best = i; }
        }
        return {key: at(best), close: best < 0 ? null : at(closeAt(best)), over: best < 0 ? null : overAt(closeAt(best)), end};
    }
    const k = first((i) => FELL.test(v(i)?.act ?? "") || /fall|swat/.test(v(i)?.act ?? ""));
    return {key: at(k), end};
}

/**
 * The film's shots in order. `who`: the animals held in the picture; `on`: whose face or side the camera takes; `fill`:
 * how much of the frame's width they take; `turn`: the bearing off its front (rad) or off the pair's line; `polar`:
 * from straight above. Null: the act the film needs did not happen in the pass (no film: the words are shown).
 */
export function shotsOf(play, m) {
    const V = play.victim, B = play.by;
    if (m.key === null || m.key === undefined) return null;
    const cut = (list) => {
        const out = list.map((s) => ({...s, from: Math.max(0, s.from), to: Math.min(m.end, s.to)})).filter((s) => s.to - s.from >= 0.4);
        return out.length ? out : null;
    };
    const k = m.key;
    // (The two in one picture from when they are near, a second and a half before at most and a fifth of a second at least.)
    const near = Math.min(Math.max(m.close ?? k - 0.7, k - 1.5), k - 0.2);
    const snatch = Math.max(near - 0.25, k - 0.5);
    const opening = m.over != null
        ? {name: "both", from: m.over, to: m.over + OVER_S, who: [V, B], on: V, over: true, line: true, fill: 0.8, turn: Math.PI, polar: 1.5}
        : {name: "victim", from: snatch - APPROACH_S - 1.6, to: snatch - APPROACH_S, who: [V], on: V, fill: 0.72, turn: 0.75, polar: 1.42};
    if (play.kind === "eaten") return cut([
        opening,
        {name: "approach", from: snatch - APPROACH_S, to: snatch, who: [B], on: B, fill: 0.8, turn: 0.55, polar: 1.4},
        // (The snatch: under half a second in life, so slowed; framed on the prey with room for the hunter to come in.)
        {name: "snatch", from: snatch, to: k + 0.25, who: [V], with: B, on: V, line: true, room: 1, slow: SLOW, fill: 0.8, turn: Math.PI / 2, polar: 1.36, push: 0},
        // (A hunter that hops up with its catch and lands again is out of a still picture: straight to where it eats.)
        ...(m.up ? [] : [{name: "catch", from: k + 0.25, to: k + 1.5, who: [V, B], on: V, line: true, fill: 0.86, turn: Math.PI / 2, polar: 1.36}]),
        {name: "end", from: k + 1.5, to: k + (m.up ? 4.4 : 3.6), who: [B], with: V, on: B, fill: 0.86, turn: 0.7, polar: 1.42}
    ]);
    if (play.kind === "old" || play.kind === "unknown" || play.kind === "starved") {
        const weak = m.weak ?? k - 3;
        return cut([
            // (Once it is down from its web or its perch and stands: a glide in to the spot has no ground to stand on.)
            {name: "alive", from: Math.max(weak + 1.3, k - 2.8), to: k - 0.3, who: [V], on: V, fill: 0.74, turn: 0.6, polar: 1.4},
            {name: "down", from: k - 0.3, to: k + 4.6, who: [V], on: V, fill: 0.8, turn: 1.15, polar: 1.22, push: 0.12}
        ]);
    }
    if (play.kind === "fight" || play.kind === "hurt") return cut([
        {name: "one", from: k - 3.4, to: k - 2.2, who: [V], on: V, fill: 0.8, turn: 0.5, polar: 1.44},
        {name: "other", from: k - 2.2, to: k - 1, who: [B], on: B, fill: 0.8, turn: -0.5, polar: 1.44},
        {name: "fight", from: k - 1, to: k + FIGHT_S, who: [V, B], on: V, line: true, fill: 0.9, turn: Math.PI / 2, polar: 1.4, push: 0.1},
        // (A death: the loser falls, from the layer's own dying act; a hurt one is let go.)
        play.kind === "fight"
            ? {name: "fall", from: k + FIGHT_S, to: k + FIGHT_S + 4, who: [V], on: V, fill: 0.84, turn: 0.9, polar: 1.3}
            : {name: "away", from: Math.max((m.fled ?? k + FIGHT_S) - 0.5, k + FIGHT_S), to: Math.max((m.fled ?? k + FIGHT_S) - 0.5, k + FIGHT_S) + 2.3, who: [V, B], on: V, line: true, fill: 0.84, turn: Math.PI / 2, polar: 1.3}
    ]);
    if (play.kind === "escaped") return cut([
        opening,
        {name: "approach", from: snatch - APPROACH_S, to: snatch, who: [B], on: B, fill: 0.8, turn: 0.55, polar: 1.4},
        {name: "miss", from: snatch, to: k + 0.35, who: [V], with: B, on: V, line: true, room: 1, slow: SLOW, fill: 0.8, turn: Math.PI / 2, polar: 1.36, push: 0},
        {name: "past", from: k + 0.35, to: k + 1, who: [V, B], on: V, line: true, fill: 0.86, turn: Math.PI / 2, polar: 1.34},
        {name: "away", from: k + 1, to: k + 3.2, who: [V], with: B, on: V, room: 0.6, fill: 0.6, turn: 2.2, polar: 1.2}
    ]);
    return cut([
        {name: "host", from: k - 4, to: k - 2.5, who: B ? [B] : [V], on: B ?? V, fill: 0.86, turn: 0.6, polar: 1.42},
        {name: "victim", from: k - 2.5, to: k - 0.8, who: [V], on: V, fill: 0.5, turn: 0.8, polar: 1.36},
        // (The blow: held on the one that gives it; the small one is a speck beside it, seen close just before.)
        {name: "swat", from: k - 0.8, to: k + 2.3, who: B ? [B] : [V], on: B ?? V, fill: 0.86, turn: 0.6, polar: 1.15, push: 0}
    ]);
}

/** The opening when both cannot be had in one picture: the prey alone. */
export const alone = (shot) => ({name: "victim", from: shot.from, to: shot.to, who: [shot.who[0]], on: shot.on, fill: 0.72, turn: 0.75, polar: 1.42});

/** Vertical field of view (degrees): a longer lens for the small, so the eye never sits in the grass at its feet. */
export const lensFor = (length) => (length < 0.12 ? 20 : length < 0.5 ? 24 : 30);

/** The camera's axes for a bearing and a height. */
export function axes(polar, azimuth) {
    const back = {x: Math.sin(polar) * Math.sin(azimuth), y: Math.cos(polar), z: Math.sin(polar) * Math.cos(azimuth)};
    const right = {x: Math.cos(azimuth), y: 0, z: -Math.sin(azimuth)};
    const up = {x: back.y * right.z - back.z * right.y, y: back.z * right.x - back.x * right.z, z: back.x * right.y - back.y * right.x};
    return {back, right, up};
}
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

/** Points of a body as drawn (its middle, its length along its heading, about half that tall). */
export function bodyPoints(a) {
    const L = a.length || 0.1, H = (a.height && a.height > 0 ? a.height : L * 0.5) / 2;
    const s = Math.sin(a.yaw ?? 0) * L * 0.5, c = Math.cos(a.yaw ?? 0) * L * 0.5;
    return [{x: a.x + s, y: a.y + H * 0.6, z: a.z + c}, {x: a.x - s, y: a.y, z: a.z - c}, {x: a.x, y: a.y + H, z: a.z}, {x: a.x, y: a.y - H, z: a.z}];
}

/** The middle and the frame height that hold these bodies at a fill, seen from a bearing. */
export function fit(bodies, polar, azimuth, fill) {
    const {right, up, back} = axes(polar, azimuth);
    const pts = bodies.flatMap(bodyPoints);
    const range = (axis) => { const d = pts.map((p) => dot(p, axis)); return [Math.min(...d), Math.max(...d)]; };
    const [r0, r1] = range(right), [u0, u1] = range(up), [b0, b1] = range(back);
    const least = Math.max(...bodies.map((b) => b.length || 0.05)) * 1.1;
    const height = Math.max((r1 - r0) / ASPECT / fill, (u1 - u0) / (fill * 0.8), least);
    const m = [(r0 + r1) / 2, (u0 + u1) / 2, (b0 + b1) / 2];
    const on = (k) => right[k] * m[0] + up[k] * m[1] + back[k] * m[2];
    return {target: {x: on("x"), y: on("y"), z: on("z")}, height};
}

/** Each quantity eased over the pass (a camera follows; it never jitters): a gaussian of `sigma` seconds. */
export function smooth(values, sigma) {
    const r = Math.ceil(sigma * FPS * 2.5);
    if (r < 1) return [...values];
    const w = Array.from({length: 2 * r + 1}, (_, i) => Math.exp(-(((i - r) / FPS) ** 2) / (2 * sigma * sigma)));
    return values.map((_, i) => {
        let a = 0, n = 0;
        for (let j = -r; j <= r; j++) {
            const v = values[Math.min(Math.max(i + j, 0), values.length - 1)];
            a += v * w[j + r];
            n += w[j + r];
        }
        return a / n;
    });
}

/** The bearing a shot asks for first: off its subject's front, or off the line between the two. */
export function askedBearing(shot, cast) {
    const s = cast[shot.on];
    const other = shot.who.find((id) => id !== shot.on) ?? shot.with;
    const o = shot.line && other ? cast[other] : null;
    const face = o && Math.hypot(o.x - s.x, o.z - s.z) > 0.02 ? Math.atan2(o.x - s.x, o.z - s.z) : s.yaw ?? 0;
    return face + shot.turn;
}

/** The camera's path for a shot at a chosen bearing and height: per frame a target, a distance and the lens. */
export function pathOf(shot, frames, azimuth, polar) {
    if (shot.over) return overPath(shot, frames, azimuth, polar);
    const bodies = (f) => shot.who.map((id) => f.cast[id]).filter((a) => a && a.x !== null);
    const fits = frames.map((f) => fit(bodies(f), polar, azimuth, shot.fill));
    const sigma = shot.who.length > 1 ? 0.28 : 0.2;
    const tx = smooth(fits.map((f) => f.target.x), sigma), ty = smooth(fits.map((f) => f.target.y), sigma), tz = smooth(fits.map((f) => f.target.z), sigma);
    // (`room`: at least this many of the one coming in.)
    const room = shot.room ? shot.room * Math.max(...frames.map((f) => { const c = f.cast[shot.with]; return Math.max(c?.length ?? 0, c?.height ?? 0); })) : 0;
    const h = smooth(fits.map((f) => Math.max(f.height, room)), 0.5);
    const longest = Math.max(...bodies(frames[0]).map((b) => b.length || 0.05), 0.02);
    const fov = lensFor(longest);
    return frames.map((_, i) => {
        const k = frames.length > 1 ? i / (frames.length - 1) : 0;
        const height = h[i] * (1 - (shot.push ?? 0.05) * k);
        return {target: {x: tx[i], y: ty[i], z: tz[i]}, distance: height / (2 * Math.tan((fov * Math.PI) / 360)), polar, azimuth: azimuth + 0.05 * (k - 0.5), fov};
    });
}

/**
 * Over the prey's shoulder: the prey large and near, the hunter behind it at about a quarter of the picture's height. The
 * lens is as long as that takes (a long lens draws the far one near), the prey a little to one side, the hunter to the other.
 */
function overPath(shot, frames, azimuth, polar) {
    const [V, B] = shot.who;
    const pick = (id, k) => smooth(frames.map((f) => f.cast[id][k]), 0.4);
    const v = {x: pick(V, "x"), y: pick(V, "y"), z: pick(V, "z")}, b = {x: pick(B, "x"), y: pick(B, "y"), z: pick(B, "z")};
    const tall = (id) => Math.max(...frames.map((f) => Math.max(f.cast[id].height || 0, (f.cast[id].length || 0.05) * 0.6)));
    const hv = tall(V) / 0.42, hb = tall(B) / 0.26;
    return frames.map((_, i) => {
        const gap = Math.hypot(v.x[i] - b.x[i], v.z[i] - b.z[i]);
        // (Frame heights hv at the prey and hb at the hunter: the eye stands where one lens gives both.)
        const d = Math.min(Math.max(gap / Math.max(hb / hv - 1, 0.05), hv * 1.8), hv * 9);
        const eye = {x: v.x[i] + d * Math.sin(polar) * Math.sin(azimuth), y: v.y[i] + d * Math.cos(polar), z: v.z[i] + d * Math.sin(polar) * Math.cos(azimuth)};
        const look = (o) => { const x = eye.x - o.x[i], y = eye.y - o.y[i], z = eye.z - o.z[i], r = Math.hypot(x, y, z); return {az: Math.atan2(x, z), po: Math.acos(y / r), r}; };
        const p = look(v), q = look(b);
        const turn = Math.atan2(Math.sin(q.az - p.az), Math.cos(q.az - p.az));
        // (Everything between the outer edges of the two, with a margin.)
        const edge = (one, h) => (h / 2) / one.r;
        const ev = edge(p, tall(V)), eb = edge(q, tall(B));
        const top = Math.min(p.po - ev, q.po - eb), foot = Math.max(p.po + ev, q.po + eb);
        const left = Math.min(-ev * 1.3, turn - eb * 1.3), right = Math.max(ev * 1.3, turn + eb * 1.3);
        const fov = Math.min(Math.max((foot - top) / shot.fill, (right - left) / shot.fill / ASPECT, 0.05), 0.75);
        const az = p.az + (left + right) / 2, po = (top + foot) / 2;
        const target = {x: eye.x - d * Math.sin(po) * Math.sin(az), y: eye.y - d * Math.cos(po), z: eye.z - d * Math.sin(po) * Math.cos(az)};
        return {target, distance: d, polar: po, azimuth: az, fov: (fov * 180) / Math.PI};
    });
}

/** How much a film of this mean light (0 to 255) is lifted (a gamma): none from LIGHT_LEAST up, at most to twice. */
export const LIGHT_LEAST = 62;
export function liftOf(light) {
    if (!(light < LIGHT_LEAST)) return 1;
    return Math.min(Math.log(Math.max(light, 1) / 255) / Math.log(LIGHT_LEAST / 255), 2);
}

/** An empty picture is not a film: at least this share of the looks must have the shot's animals in the frame. */
export const SEEN_LEAST = 0.85;
/** The least part of the picture an animal must fill to count as seen (a toad under the grass filled none of it). */
export const PIXELS_LEAST = 0.004;
/** `checks`: a look every ten frames, each [act, shown, x, y, depth, part of the picture] of the shot's animals (x, y: -1 to 1 across the frame). */
export function seenShare(checks) {
    const looks = checks.map((c) => (c.cast.length ? c.cast.filter(([, shown, x, y, , pixels]) => shown && x !== null && Math.abs(x) < 0.95 && Math.abs(y) < 0.95 && (pixels ?? 1) >= PIXELS_LEAST).length / c.cast.length : 0));
    return looks.length ? looks.reduce((sum, n) => sum + n, 0) / looks.length : 0;
}
