/**
 * One live control session in the scene (lane PC-SCENE-HOOKS, stage 1: walking; contract §5–6).
 *
 * The scene's `startControl` (behind its `live` option) loads this as its own chunk. It is the glue between pieces that
 * already exist, and adds no mover of its own:
 * - the world: `ControlWorld` over the scene's own sampler for the animal's island (practice's `practiceSampler`: the
 *   town's in the world frame round its centre), so the page predicts on the core's cells as the server checks them;
 * - the driver: `LiveDriver` (ark-control's client wire, `net.ts`, and the core mover, `mover.ts`): poses out at 10 Hz,
 *   the server's corrections back, meters from the server;
 * - the session: `PlayerControl` (the keys, the stick, the HUD with its Stop, Esc), with `look: false` so the scene's
 *   own chase camera (practice's `chasePuppet`) frames it, and the stick steers relative to that camera;
 * - the body: the scene's puppet (`setPuppet`, practice's one control path), handed over only once the server said
 *   `control-ok`, and taken back on any release, where the scene leaves it at the pose it was let go at (`Entry.left`).
 *
 * The act buttons are the kind's own (decision 550, `buttonsOf`), kept by the reader's own answer's act flags; stage 1
 * has them all off, so none show and none can be sent.
 */

import type {SteeredActIn} from "@/ark-scene/control/scene-watch";
import {ARK_STEER_AWAY_EVENT} from "@/ark-scene/control/steer-chrome";
import {END_HOLD_MS} from "@/lib/ark-control-end";
import {abilitiesOf, controllable} from "@/ark-control/species";
import {cellAllows, standingStart} from "@/ark-control/rules";
import {zooPenAt} from "@/ark-control/zoo-pens";
import type {IslandId} from "@/ark-control/islands";
import type {ControlDeniedReason, Mode, PageReleaseReason, ReleaseReason, Tier} from "@/ark-control/protocol";
import {standingCell, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {cameraWorldOf} from "@/ark-scene/control/camera";
import {ControlWorld, LiveDriver, PlayerControl, startPoseFor, type ActFlags, type ControlAnimal, type ControlEvent} from "@/ark-scene/control/index";
import type {NetStatus} from "@/ark-scene/control/net";
import {HUD_WORDS} from "@/ark-scene/control/hud";
export {applySteerWords} from "@/ark-scene/control/hud";
import {ForestSurfaces, syncForest} from "@/ark-control/forest";
import type {ArkPracticeWorld, ArkPuppet} from "@/ark-scene/types";

/** What the page asks for: its animal, the ticket it minted (`/api/ark/control-ticket`), and its own answer's act flags. */
export type ArkControlAsk = {
    animalId: string;
    slug: string;
    name: string;
    zone: ControlAnimal["zone"];
    area: ControlAnimal["area"];
    enclosure?: string | null;
    /** The island its ticket was minted for (`ark:control-ticket` / the route's `island`). */
    island: IslandId;
    ticket: string;
    acts?: ActFlags | null;
};

/** What the page hears of a session (`ArkSceneOptions.onControl`). */
export type ArkControlNote =
    | {kind: "connecting"; animalId: string}
    | {kind: "started"; animalId: string; sessionLeft: number; dayLeft: number}
    | {kind: "denied"; animalId: string; reason: ControlDeniedReason | "not_here" | "sessile" | "busy"}
    | {kind: "ended"; animalId: string; reason: ReleaseReason}
    | {kind: "status"; animalId: string; status: NetStatus}
    | {kind: "line"; animalId: string; text: string};

/** The parts of the scene a session uses (all practice's handle methods, plus the view in hand). */
export type SceneForControl = {
    el: HTMLElement;
    /** The live log's line for its own act ("Your … caught …": `live/steered-lines.ts`). */
    steeredAct?: (r: SteeredActIn) => void;
    setPuppet: (puppet: ArkPuppet | null) => boolean;
    puppetStart: (id: string) => {x: number; z: number; yaw: number; y?: number} | null;
    puppetClips: (slug: string) => ((name: string) => boolean) | null;
    practiceSampler: (id?: string) => ArkPracticeWorld | null;
    cameraYaw: () => number;
    holdInteraction?: (reason: string) => () => void;
    /** The other animals as drawn now (`types.ts` animalBodies), solid to the steered one. */
    animalBodies?: (exceptId: string) => (x: number, z: number, reach: number) => import("@/ark-control/solids").Solid[];
    /** PC-FEEL item 6: the canopy graph while the server's canopy range switch is on, else null (`canopy-live.ts`). */
    liveCanopy?: () => import("@/ark-control/canopy-live").CanopyRangeSource | null;
    /** PC-FEEL (owner 2026-12-04, "merge them"): an animal's own bars as its selection box shows them, for the HUD. */
    animalBars?: (id: string) => import("@/lib/ark-animal-status").ArkStatusBars | null;
    /** BAR FEEDBACK (12-05): the steered animal's HUD bars changed: a tag over it (`bar-tags.ts`). */
    barTags?: (id: string, tags: import("@/lib/ark-bar-feedback").ArkBarTag[]) => void;
    liveStrike?: (id: string) => {kind: "animal"; id: string} | null;
    livePrey?: (id: string, within?: number) => {id: string; name: string; length: number; flight: number} | null;
    livePreyAt?: (id: string) => {x: number; z: number} | null;
    /** Coordinator 70, 12-05: why no prey is its Hunt's now ("Up a tree, out of reach: the limpkin"); whether it can still get at one. */
    livePreyWhy?: (id: string) => string | null;
    livePreyReach?: (id: string, preyId: string) => string | null;
    /** PC-FEEL (resume12): the nearest near enough to hunt it, and the nearest it could court (`ArkSceneHandle`). */
    liveThreat?: (id: string) => {id: string; name: string; distance: number} | null;
    /** D8 STAGE 2 (app DECISIONS 647): a free-living predator's chase of the steered animal, its pose each frame; null: over. */
    liveNpcPose?: (hunterId: string, pose: {x: number; z: number; yaw: number; speed: number} | null) => void;
    nameOf?: (id: string) => string | null;
    liveCourt?: (id: string) => {id: string; name: string; inSeason: boolean} | null;
    livePlaymate?: (id: string) => {id: string; name: string} | null;
    livePlay?: (id: string, partnerId: string) => void;
    /** CHALLENGE (app DECISIONS 614): its rival and the female, and the contest played (`ArkSceneHandle`). */
    liveHost?: (id: string, kinds: readonly string[]) => {id: string; name: string} | null;
    /** SWAT (app DECISIONS 641): the nearest mosquito of these kinds in a person's reach. */
    liveMosquito?: (id: string, kinds: readonly string[]) => {id: string; name: string} | null;
    liveRival?: (id: string) => {rivalId: string; rivalName: string; femaleId: string; inSeason: boolean} | {why: string} | null;
    liveContest?: (id: string, rivalId: string, femaleId: string, result: "won" | "lost" | null) => void;
    /** PC-FEEL (owner 12-04): Court pressed: `by` displays to its partner (none given: the one near), a rival near squares up. */
    liveCourtShown?: (by: string, partnerId: string | null) => void;
    /** Her answer: she comes to `by` and stays, displaying back with `clips`, or walks away; who she is, for the line. */
    liveCourtAnswer?: (by: string, partnerId: string | null, accepted: boolean, clips: readonly string[]) => CourtPartner | null;
    /** PC-FEEL (egg raids): the nearest clutch it may raid, where a nest is, and the parent's defence played. */
    liveNest?: (id: string, kinds: readonly string[], within?: number) => import("@/ark-scene/types").SteerNest | null;
    liveNestAt?: (broodId: string) => {x: number; z: number} | null;
    liveNestDefended?: (broodId: string, hunterId: string) => void;
    /** Lane SURFACES: the record's logging as drawn now, which the terrain follows (`ark-control/forest.ts`). */
    forestNow?: () => import("@/ark-control/forest").ForestNow | null;
    /** Resume14 item 5c: its moment's mark, where it stands (the world frame). */
    leaveMark?: import("@/ark-scene/control/index").LiveTargets["mark"];
    /** SENSES: the engine's sense switches for the session (the scene senses by them). */
    setSenses?: (on: {wind: boolean; trails: boolean; calls: boolean}) => void;
};

export type SceneLiveOptions = {url: string; tier: Tier; appVersion?: string; onNote: (note: ArkControlNote) => void};

/** A running session: `stop` lets go with the page's reason (decision 540). */
export type SceneLive = {animalId: string; stop: (reason?: PageReleaseReason) => void; running: () => boolean};

/** The ends the camera holds on the spot for, `END_HOLD_MS` (`ark-control-end.ts`): what happened to the animal. */
const HOLD_ON_END = new Set<ReleaseReason>(["died", "lying_up", "caught"]);
/** The pending let-go of a held end; a new session's start cancels it (its own puppet replaces the held one). */
let endHold = 0;

/** How long a start waits for its animal to be drawn one by one (ms). */
export const DRAWN_WAIT_MS = 6000;

const touchDevice = () => typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches ?? false);

/** Starts a session; resolves null (with a `denied` note) when it can't start here. */
/** The partner a courtship was to, as the line names her. */
export type CourtPartner = {name: string; sex: "male" | "female" | null; paired: boolean};

/**
 * PC-FEEL (owner 12-04): her answer, said: "They paired", or "She wasn't interested" and why where known (out of her
 * season by its kind's season; already paired by her state on the record, or a bond already pending for either of them,
 * the engine's `cooling_down` (~/AnimalDex-work/court-wire.md); never a guessed reason: `not_here` covers kin, season,
 * place and more, and its reason is not sent). `not_now` is the Ark's, not hers (switched off, behind, busy): said as such,
 * and she is not walked away (`courtRefusedByHer`).
 */
export function courtAnswerLine(accepted: boolean, why: string | null, her: CourtPartner | null): string {
    if (accepted) return "They paired";
    if (!courtRefusedByHer(why)) return HUD_WORDS.refusal.not_now;
    const who = her?.sex === "female" ? "She" : her?.sex === "male" ? "He" : her ? `The ${her.name.toLowerCase()}` : "She";
    const reason = why === "season" ? "not in season" : her?.paired ? "already paired" : why === "cooling_down" ? "a pairing is already pending" : null;
    return reason ? `${who} wasn't interested: ${reason}` : `${who} wasn't interested`;
}

/** A refusal she gives (walks away): every one but `not_now`, the Ark's own (court-wire.md). */
export function courtRefusedByHer(why: string | null): boolean {
    return why !== "not_now";
}

export async function startSceneLive(scene: SceneForControl, ask: ArkControlAsk, o: SceneLiveOptions): Promise<SceneLive | null> {
    const id = ask.animalId;
    if (endHold) {
        window.clearTimeout(endHold);
        endHold = 0;
        scene.setPuppet(null);
    }
    const deny = (reason: Extract<ArkControlNote, {kind: "denied"}>["reason"], why?: string) => {
        if (why && process.env.NODE_ENV !== "production") console.info(`[ark control] can't start here: ${why}`);
        o.onNote({kind: "denied", animalId: id, reason});
        return null;
    };
    if (!controllable(ask.slug)) return deny("sessile");
    // (Pressed from its card, the camera is often still flying to it: it is drawn one by one within a few seconds.)
    let drawn = scene.puppetStart(id);
    for (let waited = 0; !drawn && waited < DRAWN_WAIT_MS; waited += 250) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        drawn = scene.puppetStart(id);
    }
    const world = scene.practiceSampler(id);
    if (!world || !drawn || world.island !== ask.island) return deny("not_here", !world ? "no world yet" : !drawn ? "not drawn one by one now" : `on the ${world.island} island, its ticket is the ${ask.island}'s`);
    const origin = world.island === "town" ? world.centre : {x: 0, z: 0};
    const controlWorld = await ControlWorld.open({[world.island]: {sampler: world.sampler, origin, open: world.island === "town" ? world.open : undefined}});
    const terrain = controlWorld.terrain(world.island);
    if (!terrain) return deny("not_here", "no terrain");
    const local = controlWorld.toLocal(world.island, drawn.x, drawn.z);
    // (PC-FEEL: drawn in a tank, in its water, as the server starts it: `water-tanks.ts`.)
    const inTank = drawn.y !== undefined && terrain.tanks?.tankAt(local.x, local.z, drawn.y) ? standingCell(terrain, local.x, local.z, "swim", drawn.y) : null;
    const fit = startPoseFor(abilitiesOf(ask.slug), inTank ? inTank.cell : terrain.cell(local.x, local.z), inTank ? inTank.ground : terrain.height(local.x, local.z));
    if (!fit) return deny("not_here", "its kind can't be where it stands");
    // (PC-FEEL gap 3: drawn up a tree, it starts there, holding on (the mover takes the place it is at), not on the ground
    // under it with its drawn body hanging where it was. A flyer drawn in the air starts flying there. The server checks
    // the same rule (`room.ts` plausibleStart, `rules.ts` cellAllows) and answers the ground where it doesn't fit.)
    const up = upStart(ask, fit, drawn.y ?? fit.y, local.x, local.z, terrain);
    const animal: ControlAnimal = {id, slug: ask.slug, zone: ask.zone, area: ask.area, enclosure: ask.enclosure ?? null};

    let control: PlayerControl | null = null;
    let raf = 0;
    let ended = false;
    let puppeted = false;
    const away = () => finish("player", "player");
    const finish = (reason: ReleaseReason, page?: PageReleaseReason) => {
        if (ended) return;
        ended = true;
        window.removeEventListener(ARK_STEER_AWAY_EVENT, away);
        cancelAnimationFrame(raf);
        // (PC-FEEL item 5: a death, a heart spent or a catch: the camera stays on the spot for a beat, the body still
        // where it fell, before it lets go.)
        const last = puppeted && control && HOLD_ON_END.has(reason) ? control.puppet.at() : null;
        control?.stop(page);
        if (puppeted && last) {
            // (Item 6, the coordinator: dead at once, not "Sleeping" and crouched like a living animal: its card says
            // so and the body goes over onto its flank on the ground, the meal's carcass pose, over 0.6 s.)
            const fell = performance.now();
            const onGround = last.water === "surface" || last.water === "under" ? last.base : undefined;
            const status = reason === "caught" ? "Caught" : reason === "died" ? "Died" : "Died · recovering";
            const held = scene.setPuppet({id, at: () => ({...last, base: onGround, surface: null, ride: null, moving: false, aloft: false, lying: Math.min(1, (performance.now() - fell) / 600)}), clips: () => [], live: true, status});
            window.dispatchEvent(new Event("ark:status-now"));
            endHold = window.setTimeout(() => {
                endHold = 0;
                scene.setPuppet(null);
            }, held ? END_HOLD_MS : 0);
        } else if (puppeted) scene.setPuppet(null);
        o.onNote({kind: "ended", animalId: id, reason});
    };
    const emit = (event: ControlEvent) => {
        control?.heard(event);
        if (event.kind === "started") {
            // (The body is the session's from the server's yes: the scene draws it from the mover from now on.)
            puppeted = Boolean(control && scene.setPuppet(control.puppet));
            if (!puppeted) {
                finish("player", "player");
                return;
            }
            o.onNote({kind: "started", animalId: id, sessionLeft: event.session.sessionLeft, dayLeft: event.session.dayLeft});
        } else if (event.kind === "denied") {
            if (ended) return;
            ended = true;
            cancelAnimationFrame(raf);
            control?.stop();
            o.onNote({kind: "denied", animalId: id, reason: event.reason});
        } else if (event.kind === "released") {
            finish(event.reason);
        } else if (event.kind === "refused" || event.kind === "void") {
            o.onNote({kind: "line", animalId: id, text: event.line});
        } else if (event.kind === "outcome" && event.mine && !event.nest) {
            // (The owner, 12-05: the steered animal's own acts in the live log too, "Your Western Fence Lizard caught a cricket".)
            const r = event.act;
            const act = r.result === "caught" ? {kind: "hunt" as const, ate: r.ate !== false} : r.result === "won" || r.result === "lost" ? {kind: "challenge" as const, won: r.result === "won"} : null;
            if (act) scene.steeredAct?.({id: r.actId, animalId: id, by: null, mine: true, otherId: r.preyId ?? null, act});
        } else if (event.kind === "courting") {
            // (PC-FEEL, owner 12-04: its display to her; a rival of its sex near squares up.)
            scene.liveCourtShown?.(id, event.partnerId);
        } else if (event.kind === "court-answer") {
            // (Her answer: she comes to him and stays, displaying back, or walks away.)
            // (Accepted, the bond's own outcome line follows at once: "They paired: the Ark decides at the next breeding".)
            const her = event.accepted || courtRefusedByHer(event.why) ? (scene.liveCourtAnswer?.(id, event.partnerId, event.accepted, event.display.clips) ?? null) : null;
            if (!event.accepted) {
                const line = courtAnswerLine(false, event.why, her);
                // (On the steering HUD's own line, as its other answers are, and the page's note.)
                control?.say(line);
                o.onNote({kind: "line", animalId: id, text: line});
            }
        }
    };
    const driver = new LiveDriver(
        controlWorld,
        animal,
        ask.ticket,
        {x: drawn.x + up.dx, z: drawn.z + up.dz, yaw: drawn.yaw, y: up.y, mode: up.mode},
        {url: o.url, island: world.island, tier: o.tier, client: "web", appVersion: o.appVersion, visibility: typeof document === "undefined" ? null : document},
        // (PC-FEEL item 3: Hunt's target, the nearest animal its kind eats in a strike's reach; nothing before it was wired.)
        // (PC-FEEL resume12: the prompts' threat and partner; Court's target only in season, so its press is never refused for it.)
        {
            strike: () => scene.liveStrike?.(id) ?? null,
            prey: (within) => scene.livePrey?.(id, within) ?? null,
            preyAt: (preyId) => scene.livePreyAt?.(preyId) ?? null,
            preyWhy: () => scene.livePreyWhy?.(id) ?? null,
            preyReach: (preyId) => scene.livePreyReach?.(id, preyId) ?? null,
            threat: () => scene.liveThreat?.(id) ?? null,
            partner: () => scene.liveCourt?.(id) ?? null,
            playmate: () => scene.livePlaymate?.(id) ?? null,
            play: (partnerId) => scene.livePlay?.(id, partnerId),
            rival: () => scene.liveRival?.(id) ?? null,
            host: (kinds) => scene.liveHost?.(id, kinds) ?? null,
            mosquito: (kinds) => scene.liveMosquito?.(id, kinds) ?? null,
            contest: (rivalId, femaleId, result) => scene.liveContest?.(id, rivalId, femaleId, result),
            court: () => {
                const partner = scene.liveCourt?.(id) ?? null;
                return partner?.inSeason ? partner.id : null;
            },
            nest: (kinds, within) => scene.liveNest?.(id, kinds, within) ?? null,
            nestAt: (broodId) => scene.liveNestAt?.(broodId) ?? null,
            defended: (broodId) => scene.liveNestDefended?.(broodId, id),
            mark: (key, m) => scene.leaveMark?.(key, m),
            npcPose: (hunterId, pose) => scene.liveNpcPose?.(hunterId, pose),
            nameOf: (hunterId) => scene.nameOf?.(hunterId) ?? null,
        senses: (on) => scene.setSenses?.(on)
        },
        emit,
        {onStatus: (status) => o.onNote({kind: "status", animalId: id, status})},
        {hasClip: scene.puppetClips(ask.slug), acts: ask.acts ?? {}, bodies: scene.animalBodies?.(ask.animalId) ?? null, canopy: scene.liveCanopy ?? null}
    );
    control = new PlayerControl(driver, {
        targets: {keys: window, pointer: scene.el},
        camera: cameraWorldOf(world.sampler),
        hudHost: scene.el,
        name: ask.name,
        slug: ask.slug,
        touch: touchDevice(),
        look: false,
        holdInteraction: scene.holdInteraction,
        bars: () => scene.animalBars?.(id) ?? null,
        onBarTags: (tags) => scene.barTags?.(id, tags),
        onStop: () => finish("player", "player")
    });
    o.onNote({kind: "connecting", animalId: id});
    let last = performance.now();
    // (Lane SURFACES: the wild island's logging as drawn: felled trees gone, stumps and logs solid, saplings their size.)
    const forest = world.island === "wild" && scene.forestNow ? new ForestSurfaces(terrain) : null;
    const frame = () => {
        if (ended || !control) return;
        const now = performance.now();
        const dt = Math.min((now - last) / 1000, 0.1);
        last = now;
        if (forest) syncForest(forest, scene.forestNow?.());
        // (The stick steers relative to the scene's chase camera, as practice does.)
        control.view.yaw = scene.cameraYaw();
        control.step(dt);
        if (process.env.NODE_ENV !== "production") (window as unknown as {__arkLive?: unknown}).__arkLive = control; // PCFEEL-REC (local only)
        raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    // (The owner, 12-05: another animal chosen while this one is steered ends it as Stop does: `steer-chrome.ts`.)
    window.addEventListener(ARK_STEER_AWAY_EVENT, away);
    return {animalId: id, stop: (reason) => finish(reason ?? "player", reason ?? "player"), running: () => !ended};
}

/**
 * PC-FEEL gap 3: where a live start begins in height. On the ground's mode (`startPoseFor`), unless it is drawn well up
 * (half a metre over the ground): then up a tree (`climb`) where its kind may hold on there, else in the air where it
 * flies; by the server's own cell rule, so the server's answer is the same. A body drawn out on a branch can be over a
 * cell the tree's climb doesn't reach: it starts on the nearest one within 1.5 m that holds it at the same height
 * (`dx`, `dz`), never on the ground under it.
 */
export function upStart(ask: Pick<ArkControlAsk, "animalId" | "slug" | "zone" | "area" | "enclosure">, fit: {mode: Mode; y: number}, drawnY: number, x: number, z: number, terrain: Terrain): {mode: Mode; y: number; dx: number; dz: number} {
    const cell = terrain.cell(x, z);
    const ground = terrain.height(x, z);
    const stay = {...fit, dx: 0, dz: 0};
    const a = abilitiesOf(ask.slug);
    const pen = !ask.enclosure ? null : ask.area === "zoo" ? zooPenAt(terrain, {model_slug: ask.slug, enclosure: ask.enclosure, area: ask.area}, x, z) : terrain.penOf?.(ask.enclosure) ?? null;
    const facts = {id: ask.animalId, slug: ask.slug, zone: ask.zone, area: ask.area, enclosure: ask.enclosure ?? null, pen};
    // (PC-FEEL: drawn indoors, on a roof or on a wall's face, on its feet there, as the server starts it: `standingStart`.)
    const stood = standingStart(a, facts, terrain, x, z, drawnY);
    if (stood && (stood.indoor || fit.mode === "ground")) return {mode: "ground", y: stood.y, dx: stood.x - x, dz: stood.z - z};
    if (fit.mode !== "ground" || !cell || !(drawnY > ground + 0.5)) return stay;
    if (cellAllows(a, facts, "climb", cell, drawnY, ground).ok) return {mode: "climb", y: drawnY, dx: 0, dz: 0};
    // (PC-FEEL: in the air at its height: under a roof's overhang, its air there, as the server reads it: `underEave`.)
    if (a.canFly && drawnY > ground + 1 && cellAllows(a, facts, "air", standingCell(terrain, x, z, "air", drawnY).cell, drawnY, ground).ok) return {mode: "air", y: drawnY, dx: 0, dz: 0};
    if (!a.canClimb && !a.canFly) return stay;
    for (let r = 0.25; r <= 1.5; r += 0.25) {
        const steps = Math.max(8, Math.round((2 * Math.PI * r) / 0.25));
        for (let k = 0; k < steps; k++) {
            const dx = Math.cos((k / steps) * 2 * Math.PI) * r;
            const dz = Math.sin((k / steps) * 2 * Math.PI) * r;
            const c = terrain.cell(x + dx, z + dz);
            if (c && cellAllows(a, facts, "climb", c, drawnY, terrain.height(x + dx, z + dz)).ok) return {mode: "climb", y: drawnY, dx, dz};
        }
    }
    return stay;
}
