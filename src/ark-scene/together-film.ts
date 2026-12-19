/**
 * Friends together on film (lane FRIENDS-TOGETHER, capture; owner 2026-12-19: "be sure we can capture these moments using our
 * existing clip / video generation tools"; contract ~/AnimalDex-work/audits/friends-together/CONTRACT.md §2, §5). Pure: from
 * one cooperation moment's facts (the engine's chain: how, sense, vantage, signal, outcome) and where the scene draws the two
 * friends and the hunter at that moment, the film's beats and each animal's pose through it. The moment clips' page
 * (`scripts/ark-moment-clips/clip-entry.ts`, `together`) drives the scene's puppets (`setRemotePuppet`) and its camera with it.
 *
 * THE RULES (house rule: the engine decides, the scene narrates; no hardcoded pairs or scenario templates)
 * - Every motion is keyed by ONE fact of the chain, never by a kind or a pair: the lookout's vantage says where it watches from
 *   (air: circling above its home; high: where the scene perches it; tall / ground / water: where it stands); the signal says
 *   how the warning is given (call: its call; flight: it takes off, away from the hunter; presence: it steps toward the hunter;
 *   burrow: the helped one runs to its home); the outcome says how it ends (abandoned: the hunter stops, stares and walks off;
 *   escaped: the helped one runs, the hunter's rush stops short). Nothing is caught on film: the engine said nobody was.
 * - Positions are the scene's own (where each is drawn at that moment). The hunter is brought in along the line it really is
 *   from the helped one (its drawn bearing), from no further than a stalk's reach, so the approach the engine resolved is seen.
 * - The beats: `notice` (the camera from the lookout's side toward the hunter), `react` (the helped one and the hunter), `together`
 *   (both friends in one picture). A settling or fleeing-together moment (a journey, no lookout) is one beat: both friends.
 */

export type TogetherType = "warned" | "befriended" | "fled_together" | "settled";
export type TogetherFacts = {
    type: TogetherType;
    how?: "lookout" | "guard" | "cover" | "smoke" | null;
    vantage?: "air" | "high" | "tall" | "ground" | "water" | null;
    signal?: "call" | "flight" | "presence" | "burrow" | null;
    outcome?: "escaped" | "abandoned" | null;
};
/** Where the scene draws an animal (the world frame), its body and whether it flies. */
export type TogetherBody = {x: number; z: number; y: number; ground: number; yaw: number; length: number; height: number; flies?: boolean};
export type TogetherPose = {x: number; z: number; yaw: number; /** Height over the ground drawn under it (m); absent: on the ground. */ lift?: number; aloft?: boolean; moving: boolean; head?: {yaw: number; pitch: number; weight: number} | null};
export type TogetherRole = "helper" | "helped" | "hunter";
export type TogetherBeat = {name: "notice" | "react" | "together"; from: number; to: number; focus: TogetherRole[]; /** The camera looks from this one toward `toward`. */ from_side?: TogetherRole; toward?: TogetherRole};
export type TogetherPlan = {
    seconds: number;
    /** When the warning is given (s into the film), and the beats. */
    warnAt: number;
    beats: TogetherBeat[];
    pose: (role: TogetherRole, t: number) => TogetherPose | null;
    clips: (role: TogetherRole, t: number) => readonly string[] | null;
    /** The fact each motion stands for (the log's and the test's account). */
    told: string[];
};

const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);
const ease = (k: number) => {
    const u = clamp(k, 0, 1);
    return u * u * (3 - 2 * u);
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (from: {x: number; z: number}, to: {x: number; z: number}) => Math.atan2(to.x - from.x, to.z - from.z);
const turnTo = (from: number, to: number, k: number) => wrap(from + wrap(to - from) * ease(k));
/** A head turned toward a point, relative to the body's yaw (within what a neck turns). */
const headTo = (body: {x: number; z: number; yaw: number}, at: {x: number; z: number}, weight: number, pitch = 0) => ({yaw: clamp(wrap(yawTo(body, at) - body.yaw), -1.2, 1.2), pitch, weight: clamp(weight, 0, 1)});

/** A body's run speed (m/s) for a film beat: quick for its size, never a blur. */
const runSpeed = (length: number) => clamp(length * 5, 2.5, 9);
const walkSpeed = (length: number) => clamp(length * 1.4, 0.5, 2);

/**
 * The plan. `hunter` null: no hunter in the moment (a settling) or none drawn. `seconds`: the film's length (8-10 s).
 */
export function planTogetherFilm(facts: TogetherFacts, helper: TogetherBody, helped: TogetherBody, hunter: TogetherBody | null, seconds = 9): TogetherPlan {
    const told: string[] = [];
    const T = clamp(seconds, 6, 12);
    const rescue = (facts.type === "warned" || facts.type === "befriended") && hunter !== null;
    const between = Math.hypot(helper.x - helped.x, helper.z - helped.z);
    const big = Math.max(helper.length, helped.length);

    // ---- a journey moment: both friends, one beat
    if (!rescue) {
        const away = hunter ? yawTo(hunter, helped) : yawTo(helper, helped) + Math.PI;
        const fled = facts.type === "fled_together";
        told.push(fled ? "journey with_friend: both set off together, away from the hunter" : "journey settle: it travels toward its friend");
        const beats: TogetherBeat[] = [{name: "together", from: 0, to: T, focus: ["helper", "helped"]}];
        const pose = (role: TogetherRole, t: number): TogetherPose | null => {
            if (role === "hunter") return null;
            const body = role === "helper" ? helper : helped;
            if (fled) {
                // Both run the same way (the one in peril first, its friend after it a beat later).
                const delay = role === "helped" ? 0.4 : 1.1;
                const v = Math.min(runSpeed(helper.length), runSpeed(helped.length));
                const s = Math.max(0, t - delay);
                const d = v * (s <= 1 ? (s * s) / 2 : s - 0.5);
                const yaw = turnTo(body.yaw, away, (t - delay + 0.6) / 0.6);
                return {x: body.x + Math.sin(away) * d, z: body.z + Math.cos(away) * d, yaw, moving: s > 0};
            }
            // Settle: the mover (the helped role) walks toward its friend, to a body length or two from it.
            if (role === "helper") return {x: body.x, z: body.z, yaw: turnTo(body.yaw, yawTo(body, helped), t / 2), moving: false, head: headTo(body, helped, ease(t / 2))};
            const to = yawTo(helped, helper);
            const reach = Math.max(between - Math.max(2 * big, 1.2), 0);
            const v = walkSpeed(helped.length);
            const d = Math.min(reach, v * Math.max(0, t - 0.6));
            return {x: helped.x + Math.sin(to) * d, z: helped.z + Math.cos(to) * d, yaw: turnTo(helped.yaw, to, t / 0.8), moving: d < reach && t > 0.6};
        };
        return {seconds: T, warnAt: 0, beats, pose, clips: (role, t) => (pose(role, t)?.moving ? null : ["idle"]), told};
    }

    // ---- a rescue: the lookout notices, warns, the helped one reacts, it ends, both friends together
    const h = hunter!;
    const warnAt = clamp(T * 0.3, 2.2, 3.2);
    const reactEnd = clamp(warnAt + T * 0.36, warnAt + 2.6, T - 2.2);
    // The line the hunter comes in on: its drawn bearing from the helped one (else from the side away from the helper).
    let ux = h.x - helped.x;
    let uz = h.z - helped.z;
    let ul = Math.hypot(ux, uz);
    if (ul < 0.5) {
        const a = yawTo(helper, helped) + 2.1;
        ux = Math.sin(a);
        uz = Math.cos(a);
        ul = 1;
    }
    ux /= ul;
    uz /= ul;
    // From no further than a stalk's reach, to the distance at which the warning reaches the helped one.
    const reach = clamp(Math.min(ul, 10 + 12 * Math.sqrt(Math.max(h.length, 0.1))), 6, 32);
    const near = Math.max(3 * h.length, 2.5 * helped.length, 2.5);
    const warnGap = Math.max(near * 1.8, 4);
    const start = {x: helped.x + ux * reach, z: helped.z + uz * reach};
    const atWarn = {x: helped.x + ux * Math.min(warnGap, reach), z: helped.z + uz * Math.min(warnGap, reach)};
    const inward = yawTo(start, helped);
    const stalkV = Math.max(reach - Math.min(warnGap, reach), 0) / warnAt;
    told.push(`hunter: its stalk in from its drawn bearing (${reach.toFixed(1)} m), the warning at ${Math.min(warnGap, reach).toFixed(1)} m`);

    const outcome = facts.outcome === "escaped" ? "escaped" : "abandoned";
    const signal = facts.signal ?? (facts.how === "guard" ? "presence" : facts.how === "cover" ? "burrow" : "call");
    const vantage = facts.vantage ?? (helper.flies ? "air" : "ground");
    const flier = vantage === "air" || Boolean(helper.flies && (vantage === "high" || signal === "flight"));
    told.push(`lookout's vantage ${vantage}`, `signal ${signal}`, `outcome ${outcome}`);

    // The helped one's flight path: away from the hunter, or (cover) to its friend's home.
    const toCover = signal === "burrow";
    const fleeYaw = toCover ? yawTo(helped, helper) : Math.atan2(-ux, -uz);
    const fleeDist = toCover ? Math.max(between - helped.length, 0) : Math.max(6, 8 * helped.length);
    const reactDelay = 0.35;

    const hunterPose = (t: number): TogetherPose => {
        if (t <= warnAt) {
            const d = stalkV * t;
            return {x: start.x + Math.sin(inward) * d, z: start.z + Math.cos(inward) * d, yaw: inward, moving: stalkV > 0.05, head: headTo({x: start.x, z: start.z, yaw: inward}, helped, 0.6, -0.05)};
        }
        const s = t - warnAt;
        if (outcome === "escaped") {
            // Its rush at the place the helped one was, stopping short of where it fled to: no catch.
            const rush = Math.min(runSpeed(h.length) * 1.1 * Math.max(0, s - 0.15), Math.max(Math.min(warnGap, reach) - near * 0.6, 0));
            const x = atWarn.x + Math.sin(inward) * rush;
            const z = atWarn.z + Math.cos(inward) * rush;
            const fled = helpedPose(t);
            return {x, z, yaw: s > 1.6 ? turnTo(inward, yawTo({x, z}, fled), (s - 1.6) / 0.6) : inward, moving: s < 1.6, head: s > 1.6 ? headTo({x, z, yaw: inward}, fled, 0.8) : null};
        }
        // It gave up: coasts to a stop, stares at the helped one, turns and walks off the way it came.
        const coast = Math.min(s, 0.6) * stalkV * (1 - Math.min(s, 0.6) / 1.2);
        const sx = atWarn.x + Math.sin(inward) * coast;
        const sz = atWarn.z + Math.cos(inward) * coast;
        const back = wrap(inward + Math.PI);
        if (s < 2.2) return {x: sx, z: sz, yaw: inward, moving: s < 0.6, head: headTo({x: sx, z: sz, yaw: inward}, helped, ease((s - 0.4) / 0.4), -0.06)};
        const u = s - 2.2;
        const yaw = turnTo(inward, back + 0.3, u / 0.9);
        const w = walkSpeed(h.length) * 1.3 * Math.max(0, u - 0.7);
        return {x: sx + Math.sin(back + 0.3) * w, z: sz + Math.cos(back + 0.3) * w, yaw, moving: u > 0.3};
    };

    const helpedPose = (t: number): TogetherPose => {
        const s = t - warnAt - reactDelay;
        if (s < 0) return {x: helped.x, z: helped.z, yaw: helped.yaw, moving: false};
        const hp = {x: helped.x, z: helped.z, yaw: helped.yaw};
        // The warning: its head to the caller first (a call or a flight it hears or sees), then to the hunter.
        const lookAt = s < 0.5 && signal !== "presence" ? helper : {x: helped.x + ux, z: helped.z + uz};
        if (outcome === "escaped" || toCover) {
            const go = Math.max(0, s - 0.45);
            const v = runSpeed(helped.length);
            const d = Math.min(fleeDist, v * (go <= 0.6 ? (go * go) / 1.2 : go - 0.3));
            const yaw = turnTo(helped.yaw, fleeYaw, go / 0.35);
            return {x: helped.x + Math.sin(fleeYaw) * d, z: helped.z + Math.cos(fleeYaw) * d, yaw, moving: go > 0 && d < fleeDist, head: go <= 0 ? headTo(hp, lookAt, ease(s / 0.25)) : null};
        }
        // It holds, alert, facing the hunter; once the hunter has turned away it steps toward its friend (together).
        const face = yawTo(helped, {x: helped.x + ux, z: helped.z + uz});
        const settle = t - reactEnd;
        if (settle > 0 && between > 2 * big) {
            const to = yawTo(helped, helper);
            const d = Math.min(walkSpeed(helped.length) * settle, Math.max(between * 0.35 - big, 0));
            return {x: helped.x + Math.sin(to) * d, z: helped.z + Math.cos(to) * d, yaw: turnTo(face, to, settle / 0.7), moving: d > 0.05 && settle < 4};
        }
        return {x: helped.x, z: helped.z, yaw: turnTo(helped.yaw, face, s / 0.5), moving: false, head: headTo({...hp, yaw: turnTo(helped.yaw, face, s / 0.5)}, lookAt, ease(s / 0.25), 0.04)};
    };

    // The lookout: where its vantage has it; its signal at the warning; after, it comes to its friend when near enough.
    const airH = Math.max(5, Math.min(18, 6 * helper.length + 4));
    const circleR = Math.max(3, 3 * helper.length);
    const perch = Math.max(helper.y - helper.height * 0.5 - helper.ground, 0);
    const landAt = (t: number) => {
        const f = helpedPose(t);
        const side = yawTo(f, helper);
        const gap = Math.max(1.6 * big, 1.2);
        return {x: f.x + Math.sin(side) * gap, z: f.z + Math.cos(side) * gap};
    };
    // (Together after: a flier comes over to its friend from up to 60 m, a walker from up to 30 m; further, each stays.)
    const comes = between < (flier ? 60 : 30);
    const helperPose = (t: number): TogetherPose => {
        const toHunter = hunterPose(t);
        if (flier) {
            // Aloft: circling above its own place (air), or up from its perch (high / a flight cue) once it takes off.
            const takeoff = vantage === "air" ? -1 : warnAt;
            const up = vantage === "air" ? 1 : ease((t - takeoff) / 0.9);
            if (vantage !== "air" && t < takeoff) {
                return {x: helper.x, z: helper.z, yaw: helper.yaw, lift: perch, aloft: false, moving: false, head: headTo(helper, toHunter, ease(t / 0.6), perch > 1 ? -0.25 : 0)};
            }
            const a = (t - Math.max(takeoff, 0)) * (signal === "flight" ? 0.9 : 0.55) + helper.yaw;
            const flee = signal === "flight" && t > warnAt ? ease((t - warnAt) / 1.4) : 0;
            // (A flight cue: it veers off away from the hunter and climbs; the helped one sees it go.)
            const cx = helper.x - ux * 6 * flee;
            const cz = helper.z - uz * 6 * flee;
            let x = cx + Math.sin(a) * circleR * up;
            let z = cz + Math.cos(a) * circleR * up;
            let lift = perch + (airH + 4 * flee - perch) * up;
            let yaw = wrap(a + Math.PI / 2);
            let aloft = true;
            // Together: down to land beside its friend when they live near each other (< 30 m).
            if (comes && t > reactEnd) {
                const k = ease((t - reactEnd) / Math.max(T - reactEnd - 0.6, 1));
                const l = landAt(t);
                x = lerp(x, l.x, k);
                z = lerp(z, l.z, k);
                lift = lerp(lift, 0, k);
                yaw = k > 0.05 ? yawTo({x, z}, l) : yaw;
                aloft = k < 0.97;
                if (!aloft) yaw = yawTo(l, helpedPose(t));
            }
            return {x, z, yaw, lift, aloft, moving: aloft, head: aloft && t < reactEnd ? headTo({x, z, yaw}, toHunter, 0.8, -0.35) : null};
        }
        // On the ground: it faces the hunter (its notice), steps toward it when it stands its ground (presence).
        if (signal === "presence" && t > warnAt) {
            const goal = {x: helped.x + ux * near * 0.9 + uz * big, z: helped.z + uz * near * 0.9 - ux * big};
            const k = ease((t - warnAt) / 1.6);
            const x = lerp(helper.x, goal.x, k);
            const z = lerp(helper.z, goal.z, k);
            return {x, z, yaw: yawTo({x, z}, toHunter), moving: k > 0 && k < 1, head: headTo({x, z, yaw: yawTo({x, z}, toHunter)}, toHunter, 1, 0.05)};
        }
        if (comes && t > reactEnd && !toCover) {
            const l = landAt(t);
            const to = yawTo(helper, l);
            const d = Math.min(walkSpeed(helper.length) * (t - reactEnd), Math.hypot(l.x - helper.x, l.z - helper.z));
            return {x: helper.x + Math.sin(to) * d, z: helper.z + Math.cos(to) * d, yaw: turnTo(helper.yaw, to, (t - reactEnd) / 0.6), moving: d > 0.05};
        }
        const face = yawTo(helper, toHunter);
        return {x: helper.x, z: helper.z, yaw: turnTo(helper.yaw, face, t / 0.8), moving: false, head: headTo({x: helper.x, z: helper.z, yaw: turnTo(helper.yaw, face, t / 0.8)}, toHunter, ease(t / 0.6), 0.05)};
    };

    const pose = (role: TogetherRole, t: number): TogetherPose | null => (role === "hunter" ? hunterPose(t) : role === "helper" ? helperPose(t) : helpedPose(t));
    const clips = (role: TogetherRole, t: number): readonly string[] | null => {
        const p = pose(role, t);
        if (!p || p.moving) return null;
        if (role === "helper") {
            // The call itself, for a call signal; alert while it watches.
            if (signal === "call" && t >= warnAt && t < warnAt + 1.6) return ["call", "alert", "scan", "idle"];
            if (signal === "presence" && t >= warnAt) return ["display", "alert", "idle"];
            return t < warnAt ? ["scan", "alert", "look", "idle"] : ["idle"];
        }
        if (role === "helped") return t >= warnAt + reactDelay && t < reactEnd + 0.8 ? ["alert", "look", "scan", "idle"] : ["idle"];
        return t > warnAt && t < warnAt + 2.2 && outcome === "abandoned" ? ["look", "idle"] : null;
    };
    const flankHunter: TogetherRole[] = ["helped", "hunter"];
    // Together: both in one picture when they end near each other (it came over, or they live close); else the helped one,
    // safe, looking toward its friend (the friend far off in the picture, as it really is).
    const endGap = Math.hypot(helperPose(T).x - helpedPose(T).x, helperPose(T).z - helpedPose(T).z);
    const togetherBeat: TogetherBeat = endGap < 25
        ? {name: "together", from: reactEnd, to: T, focus: ["helper", "helped"]}
        : {name: "together", from: reactEnd, to: T, focus: ["helped"], from_side: "helped", toward: "helper"};
    told.push(endGap < 25 ? `together: both in one picture (${endGap.toFixed(1)} m apart)` : `together: the helped one toward its friend ${endGap.toFixed(0)} m off`);
    const beats: TogetherBeat[] = [
        // (The lookout close, looking the way it looks: the hunter far off beyond it, never shrunk to fit.)
        {name: "notice", from: 0, to: warnAt + 0.5, focus: ["helper"], from_side: "helper", toward: "hunter"},
        {name: "react", from: warnAt + 0.5, to: reactEnd, focus: flankHunter},
        togetherBeat
    ];
    return {seconds: T, warnAt, beats, pose, clips, told};
}

/** The beat at `t` (the last one after the end). */
export function togetherBeatAt(plan: TogetherPlan, t: number): TogetherBeat {
    return plan.beats.find((beat) => t >= beat.from && t < beat.to) ?? plan.beats[plan.beats.length - 1];
}
