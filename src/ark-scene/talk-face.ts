/**
 * TALKING ANIMALS (lane C34-TALES, owner 12-12: "jungle-book-like storytelling … a bear mid-arguing with the leopard …
 * in their own voices"): the face and gesture performance layer of a spoken scene. Pure: from a scene's lines (who says
 * what, when, with which emotion) and each speaker's voice envelope, each animal's face and attention per frame.
 *
 * What it drives, all through channels the scene already has:
 *  - the jaw (or the beak's lower half) from the voice itself: `arkLook.w` packed as the jaw's 8th style (`talkChannel`,
 *    after the six chews and the trunk; `animal-material.ts` JAW_VERTEX holds the jaw open by the gain, no rhythm);
 *  - the lids (`packSleep`'s eyes, the lids an asleep animal closes): blinks, a slow unimpressed half-lid, a squint;
 *  - attention: whom the head looks at (the speaker looks at whom it talks to, the listener at the speaker, glances away,
 *    a double-take). Only a TARGET: lane C34-ANIM's head-look solver turns it into the head's turn; the films' harness
 *    turns it into the dev look (`forceLook`) until that lands;
 *  - head gestures as small additive pitch/yaw (a nod, a toss, a shake, a sulk's dropped head) and body cues (a paw
 *    lift, a wing flap, a rear-up) passed on as cues for the body layer.
 *
 * Expressive, never cartoon-broken: every amount is clamped to what a real head and jaw do (a jaw at most 0.45 rad in
 * the shader, a nod a tenth of a radian, a head toss 0.2), and an animal at rest stays in its own natural pose.
 *
 * Nothing in the live world calls this: it is the films' layer (the face hook is development only, `__arkDebug`).
 */

/** The jaw's style index for talking (after CHEW_STYLES' six and the trunk's 6). */
export const TALK_STYLE_INDEX = 7;

/** The talking jaw packed for `arkLook.w` (negative; 0 none). `open` 0..1 of the shader's full opening (0.45 rad). */
export function talkChannel(open: number): number {
    const g = Math.min(Math.max(open, 0), 1);
    if (g <= 0.001) return 0;
    return -(1 + TALK_STYLE_INDEX + g * 0.99);
}

/** How wide each kind's jaw opens when it talks (a share of the shader's full opening): a beak opens less than a bear's jaw. */
/** The cats (a short muzzle on a round head). */
export const FELID = /lion|tiger|leopard|jaguar|panther|cougar|lynx|ocelot|serval|caracal|cheetah|(^|-)cat$/;

/**
 * How far up a head may tilt in a talking scene (rad): a look up at a taller partner shows a muzzle's underside, where a
 * model's face is thinnest (the leopard's read melted, round 2); a cat's least.
 */
export function chinCap(slug: string): number {
    return FELID.test(slug) ? 0.08 : 0.25;
}

export function talkGape(plan: string | null | undefined, slug: string): number {
    if (/parrot|macaw|cockatoo|toucan|hornbill|pelican/.test(slug)) return 0.75;
    if (plan === "bird" || plan === "flying_bird" || plan === "walking_bird") return 0.55;
    if (/crocodile|alligator|caiman|gharial/.test(slug)) return 0.5;
    if (plan === "reptile" || plan === "snake" || plan === "turtle" || plan === "frog" || plan === "amphibian") return 0.45;
    // (a cat's face is a short muzzle on a round head: a full drop slides its chin off the face (the leopard's, round 2);
    // talking, it opens a little, and the camera keeps to its three-quarter side)
    if (FELID.test(slug)) return 0.4;
    // (a mustelid's mouth is small under a long snout: wide, or it doesn't read at all (the honey badger's, round 2))
    if (/badger|otter|wolverine|weasel|stoat|marten|ferret|mink|polecat/.test(slug)) return 1;
    if (/hippo|bear|wolf|hyena|dog/.test(slug)) return 1;
    return 0.8;
}

export type EnvelopeOptions = {
    /** Frames a second of the envelope and of the result. */
    fps: number;
    /** Below this level (0..1 of the line's own loudest) the mouth closes. */
    gate?: number;
    /** Opening and closing time constants (s): a jaw opens fast and closes a little slower. */
    attack?: number;
    release?: number;
    /** The kind's gape (`talkGape`). */
    gape?: number;
};

/**
 * The jaw's opening per frame (0..1) from a voice's loudness per frame (RMS, any scale). Normalised to the voice's own
 * loud speech (its 95th percentile), gated, eased in and out (attack/release), and given a syllable shape: the jaw
 * closes a little between syllables (a dip in loudness closes it more than a straight follow would), so it never hangs
 * open on a vowel like a puppet's flap.
 */
export function jawFromEnvelope(rms: readonly number[], o: EnvelopeOptions): number[] {
    const fps = o.fps;
    const gate = o.gate ?? 0.12;
    const aK = 1 - Math.exp(-1 / (fps * (o.attack ?? 0.03)));
    const rK = 1 - Math.exp(-1 / (fps * (o.release ?? 0.07)));
    const gape = o.gape ?? 1;
    const sorted = rms.filter((v) => v > 0).sort((a, b) => a - b);
    const ref = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] : 1;
    const out: number[] = [];
    let y = 0;
    for (let i = 0; i < rms.length; i++) {
        const v = ref > 0 ? Math.min(rms[i] / ref, 1.2) : 0;
        // (syllables: the change since the last frames; a falling level closes the jaw faster than it opened)
        const prev = i > 1 ? (ref > 0 ? rms[i - 2] / ref : 0) : v;
        const x = v < gate ? 0 : Math.min(1, ((v - gate) / (1 - gate)) ** 0.7 * (v < prev * 0.8 ? 0.7 : 1));
        y += (x - y) * (x > y ? aK : rK);
        out.push(+Math.min(1, y * gape).toFixed(3));
    }
    return out;
}

/** An emotion as the script tags it (ElevenLabs v3's own audio tags, read for the face too). */
export type Emotion = "neutral" | "smug" | "annoyed" | "indignant" | "surprised" | "scared" | "sly" | "laughing" | "sad" | "proud" | "deadpan" | "excited" | "sleepy" | "whisper";

export type Line = {
    who: string;
    /** To whom it is said (an animal id; null: to everyone). */
    to: string | null;
    t0: number;
    t1: number;
    emotion: Emotion;
    /** A gesture at the line's start, by name (`GESTURES`), or none. */
    gesture?: Gesture | null;
};

export type Gesture = "nod" | "shake" | "toss" | "lean_in" | "recoil" | "shrug" | "sulk" | "paw_lift" | "wing_flap" | "rear_up" | "tail_swish" | "ear_flick" | "bow" | "turn_away";

/** What the listener does at a line's emotion (a reaction a beat after the line begins, when it reads on a phone). */
const REACTION: Partial<Record<Emotion, "double_take" | "eye_roll" | "recoil" | "nod" | "lean_in">> = {
    surprised: "double_take",
    smug: "eye_roll",
    proud: "eye_roll",
    indignant: "recoil",
    scared: "lean_in",
    sly: "lean_in",
    sad: "nod",
    laughing: "eye_roll"
};

/** The lids an emotion holds (0 open … 1 shut): an unimpressed half-lid, a sly squint, wide (0) in surprise. */
const LIDS: Record<Emotion, number> = {neutral: 0.05, smug: 0.38, annoyed: 0.3, indignant: 0.12, surprised: 0, scared: 0, sly: 0.42, laughing: 0.45, sad: 0.32, proud: 0.25, deadpan: 0.5, excited: 0, sleepy: 0.62, whisper: 0.2};
/** The head's pitch an emotion holds (rad, + up): chin up in pride, down in a sulk. */
const PITCH: Record<Emotion, number> = {neutral: 0, smug: 0.1, annoyed: -0.03, indignant: 0.08, surprised: 0.06, scared: -0.06, sly: -0.07, laughing: 0.05, sad: -0.14, proud: 0.14, deadpan: 0, excited: 0.06, sleepy: -0.12, whisper: -0.08};

export type FaceFrame = {
    /** Jaw open 0..1 (`talkChannel`). */
    jaw: number;
    /** Lids 0 open … 1 shut. */
    lids: number;
    /** Whom it looks at (an animal id), or null: straight ahead (its body's own heading). */
    look: string | null;
    /** Added to the look (rad): + yaw to its left, + pitch up. */
    yaw: number;
    pitch: number;
    /** How much of the look the head takes (0..1). */
    weight: number;
    /** Body cues now (for the body layer): name, how far through (0..1) and how long its line is (s). */
    cue: {name: Gesture; u: number; line?: number} | null;
};

/** A stable 0..1 from a string and a number (blinks and glances, the same every render). */
function hash01(s: string, n: number): number {
    let h = 2166136261 ^ n;
    for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 16777619);
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    return ((h >>> 0) % 100000) / 100000;
}

/** A smooth bump 0→1→0 over [a, b] (sin²), 0 outside. */
function bump(t: number, a: number, b: number): number {
    if (t <= a || t >= b) return 0;
    const u = (t - a) / (b - a);
    const s = Math.sin(Math.PI * u);
    return s * s;
}

/** Eased approach 0→1 over [a, a + d] (smoothstep). */
function ease(t: number, a: number, d: number): number {
    const u = Math.min(Math.max((t - a) / d, 0), 1);
    return u * u * (3 - 2 * u);
}

/** Blink times (s) of an animal over a scene: every 2.5-6 s (a mammal's rate on camera), plus one at each turn it takes. */
export function blinkTimes(id: string, duration: number, turns: readonly number[]): number[] {
    const out: number[] = [];
    let t = 0.6 + hash01(id, 0) * 1.5;
    let k = 1;
    while (t < duration) {
        out.push(t);
        t += 2.5 + hash01(id, k++) * 3.5;
    }
    for (const s of turns) if (!out.some((b) => Math.abs(b - s) < 0.6)) out.push(s + 0.05);
    return out.sort((a, b) => a - b);
}

/** How long a blink takes (s): closing fast, opening a little slower. */
export const BLINK_S = 0.16;

export type PerformInput = {
    cast: readonly string[];
    lines: readonly Line[];
    /** Each animal's jaw per frame (`jawFromEnvelope` of its own voice stem), at `fps`. */
    jaws: Readonly<Record<string, readonly number[]>>;
    fps: number;
    duration: number;
};

/**
 * The scene's faces at time `t` (s): each animal's jaw, lids, attention, head gesture and body cue.
 * - Speaking: it looks at whom it talks to, holds its emotion's lids and chin, and its line's gesture plays at the start.
 * - Listening: it looks at the speaker, reacts to the line's emotion a beat in (an eye-roll at a boast, a double-take at a
 *   surprise, a recoil at an outburst), and blinks as the turn passes to it.
 * - Between lines: it holds the last line's mood, eases back, and glances away now and then (a real animal's scan).
 */
export function performAt(p: PerformInput, t: number): Record<string, FaceFrame> {
    const out: Record<string, FaceFrame> = {};
    const frame = Math.min(Math.max(Math.round(t * p.fps), 0), Number.MAX_SAFE_INTEGER);
    const now = p.lines.filter((l) => t >= l.t0 && t < l.t1);
    const last = [...p.lines].filter((l) => l.t0 <= t).sort((a, b) => b.t0 - a.t0)[0] ?? null;
    for (const id of p.cast) {
        const mine = now.find((l) => l.who === id) ?? null;
        const myLast = [...p.lines].filter((l) => l.who === id && l.t0 <= t).sort((a, b) => b.t0 - a.t0)[0] ?? null;
        const heard = now.find((l) => l.who !== id) ?? (last && last.who !== id && t - last.t1 < 1.2 ? last : null);
        const jaw = p.jaws[id]?.[frame] ?? 0;
        // Mood: its own line's while it speaks and a second and a half after; otherwise neutral (eased).
        const moodLine = mine ?? (myLast && t - myLast.t1 < 1.5 ? myLast : null);
        const mood: Emotion = moodLine?.emotion ?? "neutral";
        const moodK = mine ? ease(t, mine.t0, 0.25) : moodLine ? 1 - ease(t, moodLine.t1, 1.5) : 0;
        let lids = LIDS.neutral + (LIDS[mood] - LIDS.neutral) * moodK;
        let pitch = PITCH[mood] * moodK;
        let yaw = 0;
        let look: string | null = mine ? mine.to ?? p.cast.find((c) => c !== id) ?? null : heard ? heard.who : p.cast.find((c) => c !== id) ?? null;
        let weight = 0.9;
        let cue: FaceFrame["cue"] = null;
        // Its line's gesture: a head gesture drawn here, a body one passed on as a cue (over its first 0.9 s).
        if (mine?.gesture) {
            const g = mine.gesture;
            const u = (t - mine.t0) / 0.9;
            if (u >= 0 && u <= 1) {
                cue = {name: g, u, line: +(mine.t1 - mine.t0).toFixed(2)};
                if (g === "nod") pitch -= 0.1 * Math.sin(u * Math.PI * 2) * (1 - u);
                if (g === "shake") yaw += 0.16 * Math.sin(u * Math.PI * 4) * (1 - u * 0.6);
                if (g === "toss") pitch += 0.2 * bump(u, 0, 0.6);
                // (round 2: big enough to read on a phone at a single's distance; the body layer adds its crouch, flinch, bow)
                if (g === "recoil") pitch += 0.28 * bump(u, 0, 0.6);
                if (g === "bow") pitch -= 0.3 * bump(u, 0, 0.9);
                if (g === "shrug") {
                    pitch += 0.14 * bump(u, 0.05, 0.6);
                    yaw += 0.12 * Math.sin(u * Math.PI * 2) * (1 - u);
                }
            }
        }
        // (a lean in or a sulk is held through its line, in and out over 0.4 s)
        if (mine && (mine.gesture === "lean_in" || mine.gesture === "sulk")) {
            const hold = ease(t, mine.t0, 0.4) * (1 - ease(t, mine.t1 - 0.2, 0.4));
            pitch -= (mine.gesture === "sulk" ? 0.32 : 0.16) * hold;
        }
        // (a rear-up stands tall chin first, held through its line and a beat after: the body layer rears a bear or a
        // cat; a canid or a mustelid barely rises, so the raised head carries "as tall as I can")
        if (mine && (mine.gesture === "rear_up" || mine.gesture === "paw_lift")) {
            const hold = ease(t, mine.t0, 0.3) * (1 - ease(t, mine.t1 + 0.8, 0.5));
            pitch += 0.24 * hold;
        }
        // Listening: its reaction a beat into the other's line.
        if (!mine && heard) {
            const r = REACTION[heard.emotion];
            const at = heard.t0 + Math.min(0.7, (heard.t1 - heard.t0) * 0.35);
            if (r === "double_take") {
                // (looks away, then snaps back: away 0.35 s, back by 0.6 s, the lids wide)
                const away = bump(t, at, at + 0.6);
                yaw += (hash01(id, frame >> 8) > 0.5 ? 0.35 : -0.35) * (t < at + 0.3 ? away : away * 0.4);
                if (t > at && t < at + 1.2) lids = 0;
            } else if (r === "eye_roll") {
                // (head up and aside, lids half: the animal version of an eye-roll, read at a distance)
                const k = bump(t, at, at + 1.1);
                pitch += 0.13 * k;
                yaw += 0.18 * k;
                lids = Math.max(lids, 0.45 * k + lids * (1 - k));
            } else if (r === "recoil") pitch += 0.1 * bump(t, at, at + 0.7);
            else if (r === "nod") pitch -= 0.06 * Math.sin(Math.max(0, t - at) * 9) * bump(t, at, at + 0.9);
            else if (r === "lean_in") pitch -= 0.05 * ease(t, at, 0.4);
            if (heard.emotion === "laughing" || heard.emotion === "smug") cue ??= {name: "ear_flick", u: Math.min(1, Math.max(0, (t - at) / 0.4))};
        }
        // Between lines, nobody talking: a glance away now and then (a scan), never during a line.
        if (!now.length) {
            const slot = Math.floor(t / 2.2);
            if (hash01(id, 1000 + slot) > 0.6) {
                const a = slot * 2.2 + 0.3;
                const g = bump(t, a, a + 1.2);
                yaw += (hash01(id, 2000 + slot) > 0.5 ? 0.4 : -0.4) * g;
                weight = 0.9 - 0.3 * g;
                if (g > 0.6) look = null;
            }
        }
        // Blinks over the mood's lids.
        const turns = p.lines.filter((l) => l.who === id).map((l) => l.t0);
        for (const b of blinkTimes(id, p.duration, turns)) {
            if (t >= b && t < b + BLINK_S) {
                const u = (t - b) / BLINK_S;
                const shut = u < 0.4 ? u / 0.4 : 1 - (u - 0.4) / 0.6;
                lids = Math.max(lids, shut);
            }
        }
        out[id] = {jaw: +jaw.toFixed(3), lids: +Math.min(1, Math.max(0, lids)).toFixed(3), look, yaw: +yaw.toFixed(4), pitch: +pitch.toFixed(4), weight: +weight.toFixed(3), cue};
    }
    return out;
}

/**
 * The head's turn (yaw, pitch, rad; + yaw to its left, + pitch up) for an animal at `at` heading `yaw` (the scene's: its
 * forward is (sin yaw, cos yaw) on the ground) to look at `target`, within `limit` (rad). The films' stand-in for the
 * head-look solver (lane C34-ANIM) until its `lookAt` lands.
 */
export function headTurnTo(at: {x: number; y: number; z: number; yaw: number}, target: {x: number; y: number; z: number}, limit = {yaw: 1.2, up: 0.5, down: 0.5}): {yaw: number; pitch: number} {
    const dx = target.x - at.x;
    const dz = target.z - at.z;
    const want = Math.atan2(dx, dz);
    let d = want - at.yaw;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    // (the scene's heading turns from +z toward +x, which is toward the animal's own left (up × forward): a target at a
    // larger heading is to its left, "+ yaw" in the look)
    const yaw = Math.min(Math.max(d, -limit.yaw), limit.yaw);
    const pitch = Math.min(Math.max(Math.atan2(target.y - at.y, Math.hypot(dx, dz)), -limit.down), limit.up);
    return {yaw, pitch};
}
