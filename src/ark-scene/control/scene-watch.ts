/**
 * PC-FEEL (coordinator 70, launch blocker 12-04): other players' steered animals drawn live on every viewer's screen.
 *
 * ark-control already feeds watchers: a socket that says hello and asks for no control is one. Its area of interest
 * is its view (`aoi.ts`: a watcher's camera, 200 m), and it gets each controlled animal in that area at its tier's rate
 * (10 Hz on high and medium): pose, roll, mode, clip, speed (contract §6–7, `protocol.ts` SNAPSHOT). The page had that
 * feed (`net.ts` remotePose: interpolated behind the server and smoothed, `SmoothTrack`) but nothing drew it, so a
 * steered animal moved only on its own player's screen.
 *
 * Here: one watcher socket for the island the camera is over (moved with it), its view sent once a second, and each
 * controlled animal in it, other than the viewer's own, handed to the scene as a puppet (`setRemotePuppet`), drawn by
 * the same pose path as the viewer's own steered one: walking, running, swimming, flying, climbing, a jump's leap, a
 * strike's or a plunge's clip, a bat hanging under its branch (`bat-hang.ts`), a dolphin's leap (its height on the
 * wire), its pitch where the room sends it (a dive or a climb tilts: `SNAPSHOT_FLAG.PITCH`). Gone from the feed (released, out of view), it is let go where it was and walks back to its own day.
 *
 * Loaded as its own chunk once the page's live-config read says the room is reachable and on. It sends nothing but
 * hello, view and ping: it never controls anything.
 */

import {RiseLag} from "@/ark-scene/control/rise-lag";
import {isAutopilotIntent, type AutopilotIntent} from "@/ark-control/autopilot-intents";
import {orderClipsAt, orderLeanAt, orderOverAt, BUNCH_S, type OrderLean} from "@/ark-control/order-plans";
import {ORDER_STEP_BEATS, type OrderStepBeat, type OrderWire} from "@/ark-control/order-wire";
import {arkNowMs} from "@/ark-scene/shared-clock";
import {onWallClip} from "@/ark-control/wall-cling";
import type {SteeredAct} from "@/ark-scene/live/steered-lines";
import {behaviourClipsAt, behavioursOf, contestDisplayOf, courtDisplayOf, PLAY_ID, wordsOf, type KindBehaviour} from "@/ark-control/behaviours";
import type {ServerAct} from "@/ark-control/protocol";
import {abilitiesOf} from "@/ark-control/species";
import type {IslandId} from "@/ark-control/islands";
import type {Tier} from "@/ark-control/protocol";
import type {Drawn} from "@/ark-control/interp";
import {ControlNet, type NetOptions} from "@/ark-scene/control/net";
import {puppetAt} from "@/ark-scene/control/mover";
import {hangFromBranch, hangSeed, hangsWhereItLands, HangTurn} from "@/ark-scene/locomotion/bat-hang";
import type {ArkPuppet} from "@/ark-scene/types";
import {ENTITY_FLAG} from "@/ark-control/protocol";
import {momentOfBits} from "@/ark-control/moments";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {dungDiet, momentPose, sexOf, type MomentKind} from "@/ark-scene/dung";

/** The parts of the scene the watcher uses. */
export type SceneForWatch = {
    setRemotePuppet: (id: string, puppet: ArkPuppet | null) => void;
    /** Where the camera looks (the world frame), the island it is over, and the town's origin (its island frame's). */
    watchView: () => {island: IslandId; x: number; z: number; townOrigin: {x: number; z: number} | null; /** How far the camera's target is inside the town's square (m; negative outside it), where known (`roomFor`). */ edge?: number} | null;
    /** The viewer's own steered animal (drawn by its own session), or null. */
    controlling: () => string | null;
    /** The ground the scene draws at a point (the world frame), where it has one: a remote over it is at its own height. */
    groundAt?: (x: number, z: number) => number;
    /** PLAY: a steered animal near by pressed Play (the room's relay): its playmate joins it (`remotePlay`). */
    remotePlay?: (id: string) => void;
    /** PC-FEEL (owner 12-04): a remote's courtship, as its steerer sees it (`scene-live.ts`). */
    liveCourtShown?: (by: string, partnerId: string | null) => void;
    liveCourtAnswer?: (by: string, partnerId: string | null, accepted: boolean, clips: readonly string[]) => unknown;
    /** CHALLENGE (ARK-FOOD, app DECISIONS 614): a remote's contest, as its steerer sees it (the rival comes, and leaves beaten). */
    liveContest?: (by: string, rivalId: string, femaleId: string, result: "won" | "lost" | null) => void;
    /** Resume14 item 5c: a remote's moment leaves its mark where it stands (the world frame), as the wild ones' are drawn. */
    leaveMark?: (key: string, m: {x: number; z: number; yaw: number; length: number; slug: string; kind: MomentKind; at: number}) => void;
    /**
     * The live log's line for a steered animal's act (`live/steered-lines.ts`): its steerer's name where named
     * (`steererName`, else null: "a player"), the other animal in it (its prey, rival or partner) if any.
     */
    steeredAct?: (r: SteeredActIn) => void;
    /** Animal Bond: where the scene draws an animal now (the world frame), or null: an autopilot puppet eases in from there (`AUTO_JOIN_S`). */
    drawnAt?: (id: string) => {x: number; z: number; yaw: number} | null;
    /** Orders: whether its rig's get-up is playing now (it was at rest at the order): it turns once it is up (`RiseLag`). */
    gettingUp?: (id: string) => boolean;
    /**
     * Orders (lane orders-scene): an order's alarm call was heard (its `alarm_call` beat): the animal's own kind near it, as
     * this scene lays them out, bunch round it and face out for `BUNCH_S` from `atMs` (the beat's moment on the shared
     * clock, epoch ms), keyed `key` so every viewer draws the same once. Scene only.
     */
    orderBunch?: (animalId: string, key: string, atMs: number) => void;
};

/** A steered animal's act for the live log, as the watch hears it (`SceneForWatch.steeredAct`). */
export type SteeredActIn = {id: string; animalId: string; by: string | null; otherId: string | null; act: SteeredAct; /** The reader's own steered animal ("Your Red Fox caught …"). */ mine?: boolean};

/** Resume14 item 5c: the moment a remote is in by its flags (the room's ENTITY_FLAG.MOMENT_*), or null. */
export function remoteMoment(d: Pick<Drawn, "flags">): MomentKind | null {
    return momentOfBits((d.flags & ENTITY_FLAG.MOMENT_DUNG) !== 0, (d.flags & ENTITY_FLAG.MOMENT_URINE) !== 0);
}

/**
 * PC-FEEL (owner 12-04): her answer to a remote's display that no bond follows: she walks away this long (s) after the
 * display ends. The engine's bond reaches every watcher of either animal (`room.ts` sendOutcome) well within it; a
 * refusal goes to its steerer alone.
 */
export const COURT_ANSWER_WAIT_S = 6;

/** What a relayed behaviour (its kind's own, or its courtship's display: `room.ts`) plays on a remote, or null. */
export function relayedBehaviour(slug: string, id: string): KindBehaviour | null {
    const court = courtDisplayOf(slug);
    if (court.id === id) return court;
    // (CHALLENGE: its kind's contest display; the room relays it only for a kind whose males contest.)
    const contest = contestDisplayOf(slug);
    if (contest.id === id) return contest;
    return behavioursOf(slug).find((b) => b.id === id) ?? null;
}

/** A remote on its feet this far (m) over the ground the scene draws is on something the scene does not stand it on: a storey, an apartment, a roof. */
export const REMOTE_OVER_GROUND_M = 0.35;

export type SceneWatchOptions = {url: string; tier: Tier; appVersion?: string; socket?: NetOptions["socket"]; visibility?: NetOptions["visibility"]; timers?: NetOptions["timers"]; now?: () => number; /** Orders: the shared clock (epoch ms) an order beat's age is read on. Default: the Ark's (`arkNowMs`). */ epochNow?: () => number};

export type SceneWatch = {stop: () => void; /** For tests and the probe: the ids drawn from the feed now. */ drawn: () => string[]; /** For tests and the probe: the room watched, and the rooms open. */ rooms: () => {watched: IslandId | null; open: IslandId[]}};

/** The clips a remote's puppet plays as its act (a strike's lunge, a plunge, a shake): the gait clips are the scene's own. */
const ACT_CLIPS: ReadonlySet<string> = new Set(["strike", "plunge", "shake_off", "lie", "rest", "dig", "burrow", "emerge"]);

/**
 * Who steers it, on its card ("Steered by @fern · Hunting"): the room's presence label (`ControlledAnimal.label`) where
 * `named` (the "Show my name on my Ark animals" setting; under-18s, unknown ages, no username and system accounts are never
 * named: "a player"). Decision 547, owner-approved 12-04, with the privacy policy's line (`privacy-policy.md`, the
 * shared Ark item 7).
 */
export const SHOW_STEERER_NAME = true;

/** The name a remote's card shows for its player: its presence label where named, else null ("a player"). */
export function steererName(who: {label: string; named: boolean}): string | null {
    return SHOW_STEERER_NAME && who.named && who.label ? who.label : null;
}

/** A remote's card words in English (`ark.steer.remote`; the reader's language by `applyRemoteWords`). */
export const REMOTE_WORDS = {
    line: "Being guided by {name} · {doing}",
    /** Animal Bond (lane bond-live): an autopilot session's line, its intent's words and never a name ("Heading to water · Walking"). */
    goalLine: "{goal} · {doing}",
    goals: {rest: "Heading home", hide: "Heading for cover", go_to_water: "Heading to water", join_group: "Heading to its group", build_nest: "Heading to its nest"} as Record<AutopilotIntent, string>,
    /** Orders (lane orders-scene): an order session's line by its beat, never a name ("Spinning round · Walking"). `acts`: its act's own words. */
    orders: {
        walk: "On its way", run: "Running", stalk: "Stalking", spin: "Spinning round", jump: "Jumping", acts: "{act}", dizzy: "Dizzy",
        yawn: "Tired out", bored: "Bored of it", refuse: "Not doing that", cannot: "Can't do that", alert: "On alert",
        alarm_call: "Raising the alarm", look: "Looking round", lost_nerve: "Lost its nerve", walk_back: "Heading back", threat: "Threat display",
        settle: "Settling", face: "Not doing that", look_back: "Not doing that", wander_off: "Bored of it"
    } as Record<OrderStepBeat, string>,
    aPlayer: "a player",
    moment: "stopping for a moment",
    doing: {
        hunting: "Hunting", stalking: "Stalking", leaping: "Leaping", silkLine: "On its silk line", silkHang: "Hanging on its silk",
        hanging: "Hanging", perched: "Perched", digging: "Digging", resting: "Resting", shakingOff: "Shaking off", flying: "Flying",
        hovering: "Hovering", diving: "Diving", swimming: "Swimming", climbing: "Climbing", holdingOn: "Holding on",
        running: "Running", walking: "Walking", standing: "Standing"
    }
};

/** The reader's words for a remote's card line, English key by key where it lacks one. */
export function applyRemoteWords(remote: unknown): void {
    if (!remote || typeof remote !== "object") return;
    const local = remote as Record<string, unknown>;
    for (const key of ["line", "aPlayer", "moment"] as const) {
        const value = local[key];
        if (typeof value === "string" && value.trim() && (key !== "line" || (value.includes("{name}") && value.includes("{doing}")))) REMOTE_WORDS[key] = value;
    }
    if (typeof local.goalLine === "string" && local.goalLine.includes("{goal}")) REMOTE_WORDS.goalLine = local.goalLine;
    const orders = local.orders;
    if (orders && typeof orders === "object") {
        for (const [key, value] of Object.entries(orders as Record<string, unknown>)) {
            if ((ORDER_STEP_BEATS as readonly string[]).includes(key) && typeof value === "string" && value.trim() && (key !== "acts" || value.includes("{act}"))) REMOTE_WORDS.orders[key as OrderStepBeat] = value;
        }
    }
    const goals = local.goals;
    if (goals && typeof goals === "object") {
        for (const [key, value] of Object.entries(goals as Record<string, unknown>)) {
            if (isAutopilotIntent(key) && typeof value === "string" && value.trim()) REMOTE_WORDS.goals[key] = value;
        }
    }
    const doing = local.doing;
    if (doing && typeof doing === "object") {
        for (const [key, value] of Object.entries(doing as Record<string, unknown>)) {
            if (key in REMOTE_WORDS.doing && typeof value === "string" && value.trim()) REMOTE_WORDS.doing[key as keyof typeof REMOTE_WORDS.doing] = value;
        }
    }
}

/** What a remote is doing now, from its drawn sample: its act's clip first, then how it moves. */
export function remoteDoing(d: Drawn): string {
    const w = REMOTE_WORDS.doing;
    switch (d.clip) {
        case "strike": case "plunge": return w.hunting;
        case "stalk": return w.stalking;
        case "leap": return w.leaping;
        // (PC-FEEL #10: on its feet hanging, a spider on its dragline.)
        case "hang": return d.mode === "ground" ? (d.speed > 0.05 ? w.silkLine : w.silkHang) : w.hanging;
        // (SEAHORSE: held by its tail in the water, `seahorse.ts`.)
        case "perch": return d.mode === "swim" ? w.holdingOn : w.perched;
        case "burrow": return w.digging;
        case "lie": case "rest": return w.resting;
        case "shake_off": return w.shakingOff;
    }
    if (d.mode === "air") return d.speed > 0.05 ? w.flying : w.hovering;
    if (d.mode === "swim") return (d.pitch ?? 0) < -0.3 ? w.diving : w.swimming;
    if (d.mode === "paddle") return w.swimming;
    if (d.mode === "burrow") return w.digging;
    if (d.mode === "climb") return d.speed > 0.05 ? w.climbing : w.holdingOn;
    if (d.clip === "run" || d.clip === "sprint") return w.running;
    // (Turning on the spot: its feet step, its speed over the ground none.)
    if (d.clip === "walk" && d.mode === "ground") return w.walking;
    return d.speed > 0.05 ? w.walking : w.standing;
}

/**
 * A remote's card line: who steers it and what it is doing ("Steered by a player · Running"). An autopilot session's
 * (`goal`, Animal Bond) says where it is heading and never a name ("Heading to water · Walking").
 */
export function remoteLine(d: Drawn, name: string | null, goal?: AutopilotIntent | null, order?: Pick<OrderWire, "beat" | "act" | "a"> | null): string {
    const doing = remoteMoment(d) ? REMOTE_WORDS.moment : remoteDoing(d);
    if (order) return REMOTE_WORDS.goalLine.replace("{goal}", () => orderWords(order)).replace("{doing}", () => doing);
    if (goal) return REMOTE_WORDS.goalLine.replace("{goal}", () => REMOTE_WORDS.goals[goal]).replace("{doing}", () => doing);
    return REMOTE_WORDS.line.replace("{name}", () => name ?? REMOTE_WORDS.aPlayer).replace("{doing}", () => doing);
}

/** Orders: an order session's words for its beat ("Spinning round"; an act's own words, "Cache food"). Never a name. */
export function orderWords(order: Pick<OrderWire, "beat" | "act" | "a">): string {
    const words = REMOTE_WORDS.orders[order.beat] ?? REMOTE_WORDS.orders.settle;
    return order.beat === "acts" ? words.replace("{act}", () => wordsOf(order.a ?? order.act)) : words;
}

/**
 * Orders: what an order session's puppet draws now from its beat alone (the same on every viewer's page): its clips
 * (`orderClipsAt`, null: its gait), its lean and head (`orderLeanAt`), and whether its herd's bunch is due (its alarm
 * call within `BUNCH_S`).
 */
export function orderDrawn(order: OrderWire, slug: string, epochMs: number): {clips: readonly string[] | null; lean: OrderLean; bunch: boolean} {
    const age = (epochMs - order.at) / 1000;
    const lean = orderLeanAt(order, Math.max(age, 0));
    const over = orderOverAt(order, slug, Math.max(age, 0));
    return {clips: orderClipsAt(order, slug, Math.max(age, 0)), lean: over ? {...lean, over} : lean, bunch: order.beat === "alarm_call" && age < BUNCH_S};
}

/**
 * Orders (lane orders-polish): a puppet's pose with its order beat's lean on it: roll and pitch added, its sway to its
 * side (body lengths × `length`, to its left as +), and its head's look. Unchanged when the beat draws nothing. Pure.
 */
export function withOrderLean<T extends {x: number; z: number; yaw: number; pitch?: number; roll?: number}>(at: T, lean: OrderLean, length: number): T {
    if (!lean.roll && !lean.pitch && !lean.side && !lean.head && !lean.settle && !lean.over) return at;
    const side = lean.side * length;
    return {
        ...at,
        // (Its left, for a body facing +z at yaw 0: +x.)
        x: at.x + Math.cos(at.yaw) * side,
        z: at.z - Math.sin(at.yaw) * side,
        ...(lean.roll ? {roll: (at.roll ?? 0) + lean.roll} : {}),
        ...(lean.pitch ? {pitch: (at.pitch ?? 0) + lean.pitch} : {}),
        ...(lean.head ? {head: lean.head} : {}),
        ...(lean.settle ? {settle: lean.settle} : {}),
        ...(lean.over ? {over: lean.over} : {})
    } as T;
}

/** Animal Bond: an autopilot puppet eases from where the scene drew the animal onto the room's track over this long (s). */
export const AUTO_JOIN_S = 2.5;

/** How long a puppet takes to join (s): `AUTO_JOIN_S`; a quick order (`OrderWire.q`) only as long as its gap needs, so a one-second spin is seen. */
export function joinSeconds(order: {q?: 1} | null | undefined, gapM: number): number {
    return order?.q === 1 ? Math.min(AUTO_JOIN_S, Math.max(0.2, gapM / 1.5)) : AUTO_JOIN_S;
}

/** The eased join at k (0..1): from the drawn place and heading to the room's pose. Pure. */
export function joinBlend<P extends {x: number; z: number; yaw: number}>(from: {x: number; z: number; yaw: number}, at: P, k: number): P {
    const e = k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
    if (e >= 1) return at;
    const dyaw = Math.atan2(Math.sin(at.yaw - from.yaw), Math.cos(at.yaw - from.yaw));
    return {...at, x: from.x + (at.x - from.x) * e, z: from.z + (at.z - from.z) * e, yaw: from.yaw + dyaw * e};
}

/**
 * The quick join (`OrderWire.q`): where the scene drew it less where the room first had it, eased away over k (0..1) on
 * top of the room's pose, so what it does meanwhile (a whole turn) is all seen. Pure.
 */
export function joinOffset<P extends {x: number; z: number; yaw: number}>(off: {x: number; z: number; yaw: number}, at: P, k: number): P {
    const left = k <= 0 ? 1 : k >= 1 ? 0 : 1 - k * k * (3 - 2 * k);
    if (left <= 0) return at;
    return {...at, x: at.x + off.x * left, z: at.z + off.z * left, yaw: at.yaw + off.yaw * left};
}

/** The order beats it walks somewhere in; in every other it stays where it is (a spin, a look, a hold, a jump up). */
const TRAVEL_BEATS: ReadonlySet<OrderStepBeat> = new Set(["walk", "run", "stalk", "walk_back", "wander_off"]);
/**
 * How far through its join an order's puppet is (seconds in), a frame on. Where the scene drew it and where the room has
 * it can be metres apart: eased away while it spins on the spot, the whole body slid across the ground (the owner, 12-23:
 * "rotate on the spot", a zebra went 12 m in its spin). So on the spot it keeps the place it was drawn at, and the gap
 * closes only as it walks. Pure.
 */
export function joinedFor(beat: OrderStepBeat, soFar: number, dt: number): number {
    return TRAVEL_BEATS.has(beat) ? soFar + Math.max(dt, 0) : soFar;
}

/** An ordered animal let go by the room while still behind it is drawn on this long at most (s). */
export const PLAY_OUT_S = 3;

/** How often the view goes to the room, and the island is checked (ms). */
export const WATCH_VIEW_MS = 1000;

/**
 * SURFACES prod smoke 12-04 (coordinator 70): the watcher's room no longer flips. On prod the idle page's camera tour
 * goes from an animal on one island to one on the other every 5-50 s, and each move closed the socket, let every remote
 * go and opened the other room (9 switches in 4 minutes, a watcher missing who joined). Now a room left stays open a
 * while (`ROOM_LINGER_MS`, its last view kept: the room sends only what was near it), so coming back is no reconnect;
 * and within `ROOM_EDGE_M` of the town's edge (the view straddling both) the room it has is kept.
 */
export const ROOM_EDGE_M = 20;
export const ROOM_LINGER_MS = 90_000;

/** The room to watch: the island the camera is over, unless it is within `ROOM_EDGE_M` of the town's edge (kept). */
export function roomFor(current: IslandId | null, view: {island: IslandId; edge?: number}): IslandId {
    if (!current || view.island === current) return view.island;
    return view.edge !== undefined && Math.abs(view.edge) < ROOM_EDGE_M ? current : view.island;
}

/** A remote's puppet pose from its drawn sample (its island's frame), in the world frame. */
export function remoteAt(d: Drawn, origin: {x: number; z: number}, clings = false, groundAt?: (x: number, z: number) => number, silkTop: number | null = null): NonNullable<ReturnType<ArkPuppet["at"]>> {
    // (PC-FEEL #10: a clinger on a wall's face by its label, drawn there at its height; the scene finds the face.)
    const wall = onWallClip({clings}, d.mode, d.clip);
    // (PC-FEEL item 1: on its feet upstairs, in an apartment or on a roof, at its own height, as its steerer sees it: the
    // scene's ground there is the street's.)
    const over = d.mode === "ground" && groundAt !== undefined && d.y > groundAt(d.x + origin.x, d.z + origin.z) + REMOTE_OVER_GROUND_M;
    // (PC-FEEL #10: a spider on its dragline, on its feet with the clip "hang": at its height, its line up to where it let go.)
    const silk = clings && d.mode === "ground" && d.clip === "hang";
    const grounded = (d.mode === "ground" || d.mode === "wade") && !wall && !over && !silk;
    return {...puppetAt({x: d.x + origin.x, y: d.y, z: d.z + origin.z, yaw: d.yaw, pitch: d.pitch ?? 0, roll: d.roll, mode: d.mode, moving: d.speed > 0.05, grounded, wall, clip: d.clip, ...(silk ? {silkTop: Math.max(silkTop ?? d.y, d.y)} : {})}), aloft: d.mode === "air"};
}

/** Resume14 item 5c: a remote in its moment stands as its kind does (`dung.ts` momentPose), still, eased in. */
export function remoteStance<P extends {x: number; z: number; yaw: number; moving: boolean; pitch?: number; roll?: number}>(p: P, moment: {kind: MomentKind; since: number} | null, slug: string, id: string, length: number): P {
    if (!moment || p.moving) return p;
    const s = Date.now() / 1000 - moment.since;
    const diet = dungDiet(behaviourProfile(slug).diet);
    const k = Math.min(s / 0.6, 1);
    const stance = moment.kind === "dung" ? {pitch: (diet === "plants" ? -0.03 : -0.16) * k, roll: 0} : momentPose(moment.kind, p, p.yaw, 0, diet, length, slug, sexOf(id, null), Math.min(s, 1));
    return stance ? {...p, pitch: (p.pitch ?? 0) + stance.pitch, roll: (p.roll ?? 0) + stance.roll} : p;
}

export function startSceneWatch(scene: SceneForWatch, o: SceneWatchOptions): SceneWatch {
    let net: ControlNet | null = null;
    let island: IslandId | null = null;
    let origin = {x: 0, z: 0};
    let stopped = false;
    const drawn = new Map<string, {slug: string; name: string | null; goal?: AutopilotIntent; order?: OrderWire; join?: {from: {x: number; z: number; yaw: number}; at: number; s?: number; gone?: number; off?: {x: number; z: number; yaw: number}} | null; rise?: RiseLag; /** Let go by the room (s), still playing out what it is behind by. */ left?: number; pose: Drawn | null; turn: HangTurn; seed: number; hangs: boolean; lineTop?: number | null; acting?: {behaviour: KindBehaviour; since: number} | null; court?: {until: number; clips: readonly string[]}; moment?: {kind: MomentKind; since: number} | null}>();
    const nowS = () => (o.now ? o.now() : performance.now()) / 1000;
    const epochNow = () => (o.epochNow ? o.epochNow() : arkNowMs());
    /** Orders: the bunches already asked of the scene (one per order id). */
    const bunched = new Set<string>();
    /**
     * A behaviour a steered animal near by plays (the room relays its press to the area, decision 550): its clips on its
     * puppet while it lasts, as its player sees them; Play brings its playmate too (`remotePlay`); Court's display (its
     * kind's courtship, PC-FEEL owner 12-04) marks its partner, and a rival near squares up.
     */
    const heard = (idx: number, id: string) => {
        const who = net ? Array.from(net.controlled().values()).find((c) => c.idx === idx) : undefined;
        // (The viewer's own steered one: its own session plays it and starts its playmate.)
        if (!who || who.animalId === scene.controlling()) return;
        const behaviour = relayedBehaviour(who.slug, id);
        const rec = drawn.get(who.animalId);
        if (behaviour && rec) rec.acting = {behaviour, since: performance.now()};
        const by = rec?.name ?? steererName(who);
        if (id === PLAY_ID) {
            scene.remotePlay?.(who.animalId);
            scene.steeredAct?.({id: `play:${who.animalId}:${Math.floor(nowS())}`, animalId: who.animalId, by, otherId: null, act: {kind: "play"}});
        }
        if (behaviour && rec && behaviour.id === courtDisplayOf(who.slug).id) {
            rec.court = {until: nowS() + behaviour.seconds + COURT_ANSWER_WAIT_S, clips: behaviour.clips};
            scene.liveCourtShown?.(who.animalId, null);
            scene.steeredAct?.({id: `court:${who.animalId}:${Math.floor(nowS())}`, animalId: who.animalId, by, otherId: null, act: {kind: "court"}});
        }
    };
    // (PC-FEEL, owner 12-04: a courtship's answer, the bond, to every watcher: she comes to him; none by the display's
    // end and a while, she walks away: `step`.)
    const bonded = (act: Extract<ServerAct, {act: "outcome"}>) => {
        const who = net ? Array.from(net.controlled().values()).find((c) => c.idx === act.hunterIdx) : undefined;
        const rec = who ? drawn.get(who.animalId) : undefined;
        if (!who || !rec || who.animalId === scene.controlling()) return;
        const clips = rec.court?.clips ?? courtDisplayOf(rec.slug).clips;
        rec.court = undefined;
        scene.liveCourtAnswer?.(who.animalId, act.preyId ?? null, true, clips);
        scene.steeredAct?.({id: act.actId, animalId: who.animalId, by: rec.name, otherId: act.preyId ?? null, act: {kind: "bond"}});
    };
    // (CHALLENGE: the engine's result to every watcher of either animal: the rival plays the contest and leaves beaten.)
    const contested = (act: Extract<ServerAct, {act: "outcome"}>) => {
        const who = net ? Array.from(net.controlled().values()).find((c) => c.idx === act.hunterIdx) : undefined;
        if (!who || who.animalId === scene.controlling() || !act.preyId || (act.result !== "won" && act.result !== "lost")) return;
        scene.liveContest?.(who.animalId, act.preyId, act.femaleId ?? "", act.result);
        scene.steeredAct?.({id: act.actId, animalId: who.animalId, by: drawn.get(who.animalId)?.name ?? steererName(who), otherId: act.preyId, act: {kind: "challenge", won: act.result === "won"}});
    };
    // (A steered hunter's catch, to every watcher of either animal: the live log names it, `live/steered-lines.ts`.)
    const caught = (act: Extract<ServerAct, {act: "outcome"}>) => {
        const who = net ? Array.from(net.controlled().values()).find((c) => c.idx === act.hunterIdx) : undefined;
        if (!who || who.animalId === scene.controlling() || act.result !== "caught") return;
        scene.steeredAct?.({id: act.actId, animalId: who.animalId, by: drawn.get(who.animalId)?.name ?? steererName(who), otherId: act.preyId ?? null, act: {kind: "hunt", ate: act.ate !== false}});
    };
    const onAct = (act: ServerAct) => {
        if (act.act === "behaviour") heard(act.idx, act.behaviour);
        else if (act.act === "outcome" && act.kind === "bond") bonded(act);
        else if (act.act === "outcome" && act.kind === "challenge") contested(act);
        else if (act.act === "outcome" && act.kind === "hunt") caught(act);
    };

    const letGo = (id: string) => {
        drawn.delete(id);
        scene.setRemotePuppet(id, null);
    };
    // (The rooms open: the one watched (`net`) and one left a while ago, kept until `ROOM_LINGER_MS` after it was left.)
    const rooms = new Map<IslandId, {net: ControlNet; leftAt: number | null}>();
    const msNow = () => (o.now ? o.now() : performance.now());
    const open = (next: IslandId) => {
        if (island) {
            const left = rooms.get(island);
            if (left) left.leftAt = msNow();
        }
        for (const id of Array.from(drawn.keys())) letGo(id);
        island = next;
        const kept = rooms.get(next);
        if (kept) {
            kept.leftAt = null;
            net = kept.net;
            return;
        }
        const made: {net: ControlNet | null} = {net: null};
        // (A room's relays count only while it is the one watched: its idx numbers are its own.)
        made.net = new ControlNet({url: o.url, island: next, tier: o.tier, client: "web", appVersion: o.appVersion, socket: o.socket, visibility: o.visibility ?? (typeof document === "undefined" ? null : document), timers: o.timers, now: o.now}, {onAct: (act) => (net === made.net ? onAct(act) : undefined)});
        rooms.set(next, {net: made.net, leftAt: null});
        net = made.net;
    };
    const viewTick = () => {
        const now = msNow();
        for (const [at, room] of Array.from(rooms.entries()))
            if (room.leftAt !== null && now - room.leftAt >= ROOM_LINGER_MS) {
                room.net.dispose();
                rooms.delete(at);
            }
        const v = scene.watchView();
        if (!v) return;
        const want = roomFor(island, v);
        if (want !== island) open(want);
        origin = want === "town" && v.townOrigin ? v.townOrigin : {x: 0, z: 0};
        net?.setView(v.x - origin.x, v.z - origin.z);
    };
    const step = () => {
        if (!net) return;
        const own = scene.controlling();
        const seen = new Set<string>();
        net.controlled().forEach((who, id) => {
            if (id === own) return;
            const pose = net!.remotePose(id);
            if (!pose) return;
            seen.add(id);
            let rec = drawn.get(id);
            if (!rec) {
                rec = {slug: who.slug, name: who.goal || who.order ? null : steererName(who), pose, turn: new HangTurn(), seed: hangSeed(id), hangs: hangsWhereItLands(who.slug, abilitiesOf(who.slug).canFly)};
                // (Animal Bond: an autopilot puppet eases in from where this page drew the animal, never a snap. Orders: the same.)
                if (who.goal || who.order) {
                    if (who.goal) rec.goal = who.goal;
                    const from = scene.drawnAt?.(id) ?? null;
                    rec.join = from ? {from, at: performance.now() / 1000} : null;
                }
                drawn.set(id, rec);
                const r = rec;
                const length = Math.max(abilitiesOf(who.slug).D, 0.03);
                const clings = Boolean(abilitiesOf(who.slug).clings);
                scene.setRemotePuppet(id, {
                    id,
                    live: true,
                    at: () => {
                        if (!r.pose) return null;
                        let placed = remoteStance(remoteAt(r.pose, origin, clings, scene.groundAt, r.lineTop ?? null), r.moment ?? null, r.slug, id, length);
                        if (r.order && r.pose.mode === "ground") placed = (r.rise ??= new RiseLag()).step(placed, performance.now() / 1000, scene.gettingUp?.(id) ?? false);
                        // (A spin is its first move: let go at once, or the turn missed while its hold settled was made up at a rush.)
                        if (r.order?.beat === "spin") placed = {...placed, turning: true};
                        let joined = placed;
                        if (r.join && r.order && (r.join.off || r.order.q === 1 || !TRAVEL_BEATS.has(r.order.beat))) {
                            const j = r.join;
                            const nowJ = performance.now() / 1000;
                            if (!j.off) {
                                j.off = {x: j.from.x - placed.x, z: j.from.z - placed.z, yaw: Math.atan2(Math.sin(j.from.yaw - placed.yaw), Math.cos(j.from.yaw - placed.yaw))};
                                j.s = joinSeconds(r.order, Math.hypot(j.off.x, j.off.z));
                                j.at = nowJ;
                                j.gone = 0;
                            }
                            j.gone = joinedFor(r.order.beat, j.gone ?? 0, nowJ - j.at);
                            j.at = nowJ;
                            joined = joinOffset(j.off, placed, j.gone / (j.s ?? AUTO_JOIN_S));
                        } else if (r.join) joined = joinBlend(r.join.from, placed, (performance.now() / 1000 - r.join.at) / AUTO_JOIN_S);
                        // (Orders: a spin leans in, a dizzy one sways and staggers, a refusal looks at you and away, an alarm's
                        // head snaps up: from its beat on the shared clock, `withOrderLean`.)
                        const at = r.order ? withOrderLean(joined, orderDrawn(r.order, r.slug, epochNow()).lean, length) : joined;
                        if (!r.hangs) return at;
                        const nowS = performance.now() / 1000;
                        return hangFromBranch(at, r.turn.step(r.pose.mode === "climb" && r.pose.clip === "hang", nowS), length, nowS, r.seed);
                    },
                    clips: () => {
                        // (Orders: its beat's clips, the same for every viewer; none (a walk, a spin): its gait as for any.)
                        const ordered = r.order ? orderDrawn(r.order, r.slug, epochNow()).clips : null;
                        if (ordered) return ordered;
                        const playing = r.acting ? behaviourClipsAt(r.acting.behaviour, (performance.now() - r.acting.since) / 1000) : null;
                        if (!playing) r.acting = null;
                        return playing ?? (r.pose && ACT_CLIPS.has(r.pose.clip) ? [r.pose.clip] : null);
                    },
                    // (Its card: who steers it and what it is doing, read as the card refreshes.)
                    get status() {
                        return r.pose ? remoteLine(r.pose, r.name, r.goal ?? null, r.order ?? null) : undefined;
                    }
                });
            }
            rec.pose = pose;
            rec.left = undefined;
            // (PC-FEEL #10: where a spider let itself down from: its last height on its feet before it hung on its line.)
            if (pose.mode === "ground" && pose.clip !== "hang") rec.lineTop = pose.y;
            else if (pose.mode !== "ground") rec.lineTop = null;
            rec.name = who.goal || who.order ? null : steererName(who);
            // (Orders: its beat as the room last told it; an alarm call bunches its own kind near it, once per order.)
            rec.order = who.order;
            if (who.order && !bunched.has(who.order.id) && orderDrawn(who.order, who.slug, epochNow()).bunch) {
                bunched.add(who.order.id);
                scene.orderBunch?.(id, `order:${who.order.id}`, who.order.at);
            }
            if (rec.court && nowS() > rec.court.until) {
                rec.court = undefined;
                scene.liveCourtAnswer?.(id, null, false, []);
            }
            // (Resume14 item 5c: its moment as the room says: the stance, and its mark where it stands, once.)
            const kind = remoteMoment(pose);
            if (kind && rec.moment?.kind !== kind) {
                const atS = Date.now() / 1000;
                rec.moment = {kind, since: atS};
                scene.leaveMark?.(`remote:${id}:${Math.round(atS)}`, {x: pose.x + origin.x, z: pose.z + origin.z, yaw: pose.yaw, length: Math.max(abilitiesOf(who.slug).D, 0.03), slug: who.slug, kind, at: atS});
            } else if (!kind) rec.moment = null;
        });
        for (const [id, rec] of Array.from(drawn.entries())) {
            if (seen.has(id)) continue;
            // (An ordered one that got up first is behind the room (`RiseLag`): it finishes its turn, then is let go.)
            rec.left ??= nowS();
            if (id !== own && rec.order && (rec.rise?.behind() ?? 0) > 0.02 && nowS() - rec.left < PLAY_OUT_S) continue;
            letGo(id);
        }
    };

    viewTick();
    const viewTimer = o.timers ? o.timers.setInterval(viewTick, WATCH_VIEW_MS) : setInterval(viewTick, WATCH_VIEW_MS);
    let raf = 0;
    const frame = () => {
        if (stopped) return;
        step();
        raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return {
        stop: () => {
            if (stopped) return;
            stopped = true;
            if (o.timers) o.timers.clearInterval(viewTimer);
            else clearInterval(viewTimer as ReturnType<typeof setInterval>);
            cancelAnimationFrame(raf);
            for (const id of Array.from(drawn.keys())) letGo(id);
            for (const room of Array.from(rooms.values())) room.net.dispose();
            rooms.clear();
            net = null;
        },
        drawn: () => Array.from(drawn.keys()),
        rooms: () => ({watched: island, open: Array.from(rooms.keys())})
    };
}
