/**
 * Steering an animal on the page, practice and live through one path (lane PC-SCENE-MODULES; read-scene §4.1):
 *
 *   input (`input.ts`) → a driver → the mover (`mover.ts`) → the puppet the scene draws, the chase camera (`camera.ts`)
 *   and the HUD (`hud.ts`).
 *
 * - **`PracticeDriver`** (decision 534): no server. The mover checks its own poses at the wire's 10 Hz and works out its
 *   meters; the kind's own buttons (decision 550: `buttonsOf`, the list practice's panel shows) play its behaviours as
 *   animation only, and Hunt and Court say "shared mode only", as practice's room (`src/ark-practice/room.ts`) does.
 * - **`LiveDriver`**: ark-control (`net.ts`). The mover predicts, the server corrects; meters come from the server; the
 *   kind's behaviour buttons send the generic `behaviour` act (decision 550), Hunt and Court send strikes and courtships,
 *   and the line says only what the engine answers (rule book §1.4; decision 544: an outcome
 *   shows whenever it comes, after a `not_now` too). v1's eaten → held path, Talk and the crossing are gone: an engine
 *   meal or mating takes the body through the scene (`hold`, then `reseed` from where the act left it).
 * - **`PlayerControl`**: one session's input, view, camera, HUD and puppet over either driver. While it runs it holds
 *   the view in hand (`holdInteraction("control")`, BRIEF Fix 7, `runtime/input-budget.ts`) and lets go on `stop` and
 *   `dispose`.
 *
 * No three.js and no `index.ts` here: lane PC-SCENE-HOOKS wires this into the scene.
 */

import {ArkBarWatch} from "@/lib/ark-bar-feedback";
import {hangFromBranch, hangSeed, hangsWhereItLands, HangTurn} from "@/ark-scene/locomotion/bat-hang";
import {jumpOf} from "@/ark-control/jump";
import {liveCanopyRange, type CanopyRangeSource} from "@/ark-control/canopy-live";
import {NO_INPUT, type ControlInput} from "@/ark-control/movement";
import {signals, STRIKE_MIN_STAMINA} from "@/ark-control/meters";
import {METER_FLAG} from "@/ark-control/protocol";
import {calmForMoment, heldStance, nextMoment, MOMENT_START_GRACE_S} from "@/ark-control/moments";
import type {MomentKind} from "@/ark-scene/dung";
import {huntStep, huntStyleOf, rushDistance, SATED_PROMPT_MS, type Hunt, type HuntTarget} from "@/ark-practice/hunt";
import {raidStep, type RaidProgress} from "@/ark-practice/egg-raid";
import {intelProfile} from "@/ark-scene/intelligence-profile";
import {abilitiesOf, type Abilities} from "@/ark-control/species";
import {startNpcChase, stepNpcChase, type NpcChase} from "@/ark-control/npc-chase";
import type {ChallengeResult, EngineMove, HuntResult, MeterMessage, NpcEnd, NarrateRecipe, PageReleaseReason, ReleaseReason, ControlDeniedReason, RefusalCode, ServerAct, StrikeTarget} from "@/ark-control/protocol";
import type {IslandId} from "@/ark-control/islands";
import {chaseDistance, ChaseView, easeCamera, REST_PITCH, thirdPerson, type CameraPose, type CameraWorld, type ChaseFrame} from "@/ark-scene/control/camera";
import {arkBarTone, arkEnergyBar, type ArkEnergy, type ArkStatusBar, type ArkStatusBars} from "@/lib/ark-animal-status";
import type {SteerNest} from "@/ark-scene/types";
import {buttonId, buttonLabels, ControlHud, goalLine, HUD_WORDS, hudButtons, outcomeLine, type ActionState, type SteerPrompt} from "@/ark-scene/control/hud";
import {behaviourClipsAt, behavioursOf, buttonsOf, contestDisplayOf, courtDisplayOf, PLAY_ID, withBiteButton, withChallengeButton, withSwatButton, withEggButton, withPlayFor, type KindBehaviour, type KindButton} from "@/ark-control/behaviours";
import {ControlInputs, type ControlAction, type InputTargets} from "@/ark-scene/control/input";
import {ControlMover, puppetOf, type ControlAnimal, type ControlMoverOptions, type ControlPose, type ControlPuppet, type ControlWorld} from "@/ark-scene/control/mover";
import {ControlNet, type NetEvents, type NetOptions, type OwnSession} from "@/ark-scene/control/net";

export {ControlWorld, ControlMover, localSampler, puppetOf, startPoseFor} from "@/ark-scene/control/mover";
export type {ControlAnimal, ControlPose, ControlPuppet} from "@/ark-scene/control/mover";

/** Resume14 item 5c: a steered animal's moment (`ark-control/moments.ts`): what, its key, when it began and ends (epoch s), where (world frame). */
export type DriverMoment = {kind: MomentKind; key: string; start: number; until: number; x: number; z: number; yaw: number};

/** What a driver gives each frame. */
export type DriverFrame = {
    pose: ControlPose;
    stamina: number;
    habitat: number;
    /** A behaviour's clips while it plays (the first the rig has), else null. */
    clips: readonly string[] | null;
};

export interface ControlDriver {
    readonly kind: "practice" | "live";
    readonly animalId: string;
    /** One frame; null before the body is there (live: until `control-ok`). */
    step(input: ControlInput, dt: number, nowMs: number): DriverFrame | null;
    /** Its kind's own buttons, in key order (decision 550: `buttonsOf`, from its data only; never a fixed list). */
    readonly buttons: readonly KindButton[];
    /** A button or an engine move (`moves`: the scene's signature moves for its kind). */
    act(action: ControlAction, nowMs: number): void;
    /** Each button's state for the HUD. */
    actions(): ActionState[];
    /** Its kind's abilities, once the body is there (the camera's size, the HUD's buttons). */
    abilities(): Abilities | null;
    /** PC-FEEL item 6: the HUD's word on the hurdle ahead (an auto-jump, or why not), or null. */
    hurdleWord?(): string | null;
    /** PC-FEEL item 5 (public readiness): the session's time left and today's (s), the server's METER; null: not known yet. */
    limits?(): {sessionLeft: number; dayLeft: number} | null;
    /** PC-FEEL: its Fed bar from the server (live), or null: not known (the scene's own bar, if any, stands). */
    fed?(): ArkStatusBar | null;
    /** Lane SURFACES: its Energy bar from the server (control-ok's `energy`), null when the server doesn't know. */
    energy?(): ArkStatusBar | null;
    /** PC-FEEL (resume12): what to do now, one prompt at a time (`LiveDriver.prompt`); none: nothing to say. */
    prompt?(): SteerPrompt | null;
    /** Resume14 item 5c: its moment now (dung, urine, a mark), held for it: what and when (epoch s), else null. */
    momentNow?(): DriverMoment | null;
    /** An engine act has the body (live; practice never has one). */
    hold(on: boolean): void;
    reseed(at: {x: number; z: number; yaw: number}): void;
    /** Let go (live: the page's release reason, decision 540; absent = `player`). */
    stop(reason?: PageReleaseReason): void;
}

// MARK: Practice

/**
 * The kind's buttons for a rig: its `buttonsOf` list, keeping only the behaviours the rig can play (any step with a
 * clip it has), as practice's room does. Without `hasClip` every behaviour is kept.
 */
export function kindButtons(slug: string, hasClip?: ((clip: string) => boolean) | null): KindButton[] {
    return buttonsOf(slug, hasClip ? (b) => b.steps.some((step) => step.clips.some(hasClip)) : undefined);
}

/** A playing behaviour: it stops at its end, or when the player moves (or jumps) after this long (s). */
export const BEHAVIOUR_GRACE_S = 0.3;

/** The behaviour playing now (practice room's `behaviourAt`): null once it is over or the player moves on. */
function playing(active: {behaviour: KindBehaviour; since: number} | null, nowMs: number, input: ControlInput): {behaviour: KindBehaviour; since: number} | null {
    if (!active) return null;
    const age = (nowMs - active.since) / 1000;
    if (age >= active.behaviour.seconds || ((input.amount > 0.1 || input.jump) && age > BEHAVIOUR_GRACE_S)) return null;
    return active;
}

export type DriverOptions = {
    /** The rig's clips (the kind's buttons keep only the behaviours it can play). */
    hasClip?: ((clip: string) => boolean) | null;
    /** The other animals as drawn now (world frame), solid to it (`ControlMoverOptions.bodies`). */
    bodies?: ControlMoverOptions["bodies"];
    /**
     * PC-FEEL item 6 (live): the canopy graph while the server's switch is on (`voyage_config.canopy_range`, the scene's
     * `canopyRangeOn`), else null: its range is built from it round the session's `rangeAt`, as ark-control builds it.
     */
    canopy?: (() => CanopyRangeSource | null) | null;
};

/**
 * Live: which of the kind's buttons this reader may press now, from their own answer's act flags
 * (`voyage_control_allowed_v1`, contract §3.1): behaviours with `signatures`, Hunt with `hunting`, Court with `mating`.
 * A flag false or absent hides that kind of button; no flags at all (tests, the bots) keeps every button. Stage 1
 * (walking, decisions 535–537) has every flag off: no buttons, and no act can be sent.
 */
export type ActFlags = {hunting?: boolean; signatures?: boolean; mating?: boolean};

/** The kind's buttons the act flags allow (its own data's list, `buttonsOf`, never a fixed one: decision 550). */
export function allowedButtons(buttons: readonly KindButton[], acts: ActFlags | null | undefined): KindButton[] {
    if (!acts) return [...buttons];
    return buttons.filter((b) => (b.kind === "behaviour" ? acts?.signatures : b.kind === "hunt" || b.kind === "eggs" ? acts?.hunting : acts?.mating) === true);
}

export class PracticeDriver implements ControlDriver {
    readonly kind = "practice" as const;
    readonly animalId: string;
    readonly mover: ControlMover;
    readonly buttons: readonly KindButton[];
    private active: {behaviour: KindBehaviour; since: number} | null = null;
    private readonly log: (line: string) => void;

    constructor(world: ControlWorld, animal: ControlAnimal, start: {x: number; z: number; yaw: number}, options: {now: () => number; log?: (line: string) => void} & DriverOptions) {
        this.animalId = animal.id;
        this.mover = new ControlMover(world, animal, start, {selfCheck: true, localMeters: true, now: options.now, bodies: options.bodies, autoJump: true, autoPerch: true});
        this.log = options.log ?? (() => undefined);
        // (PLAY: its age isn't known here, so only a kind whose grown ones play too has it.)
        this.buttons = withPlayFor(kindButtons(animal.slug, options.hasClip), animal.slug, false);
    }

    /** A button: a behaviour plays (animation only); Hunt and Court need the shared Ark. */
    act(action: ControlAction, nowMs: number): void {
        if (action.kind !== "button") return;
        const button = this.buttons[action.index];
        if (!button) return;
        if (button.kind !== "behaviour") {
            this.log(`[ark practice] ${button.kind}: shared mode only (nothing decided, nothing recorded)`);
            return;
        }
        this.active = {behaviour: button.behaviour, since: nowMs};
        this.log(`[ark practice] ${button.behaviour.id} (animation only, nothing recorded)`);
    }

    actions(): ActionState[] {
        const words = buttonLabels(this.buttons);
        return this.buttons.map((b, index) => ({index, id: buttonId(b), label: words[index], enabled: b.kind === "behaviour", why: b.kind === "behaviour" ? null : HUD_WORDS.sharedOnly}));
    }

    step(input: ControlInput, dt: number, nowMs: number): DriverFrame {
        this.active = playing(this.active, nowMs, input);
        const behaviour = this.active;
        const pose = this.mover.step(behaviour ? NO_INPUT : input, dt);
        const meters = this.mover.meters() ?? {stamina: 1, habitat: 1};
        return {pose, stamina: meters.stamina, habitat: meters.habitat, clips: behaviour ? behaviourClipsAt(behaviour.behaviour, (nowMs - behaviour.since) / 1000) : null};
    }

    abilities(): Abilities {
        return this.mover.a;
    }

    hurdleWord(): string | null {
        return this.mover.hurdleWord;
    }

    hold(): void {
        // (Practice has no engine acts.)
    }

    reseed(at: {x: number; z: number; yaw: number}): void {
        this.mover.reseed(at);
    }

    stop(): void {
        this.active = null;
    }
}

// MARK: Live

/** An act's answer for the page: what the HUD says and what the scene plays (only from the engine). */
export type ControlEvent =
    | {kind: "started"; session: OwnSession}
    | {kind: "denied"; reason: ControlDeniedReason}
    | {kind: "released"; reason: ReleaseReason}
    /** A controlled hunter locked on to this player's animal. */
    | {kind: "hunted"; hunterIdx: number; /** SWAT: a person's hand at this steered mosquito: her dodge window ("Fly off!"). */ swat?: true}
    /** D8 STAGE 2 (app DECISIONS 647): a free-living predator met this player's animal and comes for it (its name where drawn); then how its chase ended. */
    | {kind: "npc-threat"; hunterId: string; name: string | null}
    | {kind: "npc-end"; hunterId: string; end: NpcEnd}
    /** The engine's outcome (to the actor and every watcher): the scene plays it (`addMeals`, `addEscapes`, `addMatings`). */
    | {kind: "outcome"; act: Extract<ServerAct, {act: "outcome"}>; mine: boolean; /** PC-FEEL egg raids: the strike was a raid on a clutch. */ nest?: boolean}
    | {kind: "refused"; seq: number; line: string}
    | {kind: "void"; actId: string; line: string}
    /** A line for the HUD only (the live hunt's autopilot: what it is doing, how it ended). */
    | {kind: "line"; line: string}
    | {kind: "offer"; offerId: string; fromIdx: number; expiresIn: number}
    | {kind: "narrate"; idx: number; recipe: NarrateRecipe}
    /** A controlled animal near by plays one of its kind's own behaviours (decision 550; the scene looks it up by slug). */
    | {kind: "behaviour"; idx: number; behaviour: string}
    /** PC-FEEL (owner 12-04): Court pressed: its kind's courtship plays (`courtDisplayOf`), to this partner (rivals near square up). */
    | {kind: "courting"; partnerId: string; display: KindBehaviour}
    /**
     * PC-FEEL (owner 12-04): her answer: the engine's bond (she comes to him and stays), or not (she walks away; why where
     * known: out of season by its kind's season, else the refusal's code).
     */
    | {kind: "court-answer"; partnerId: string; accepted: boolean; why: "season" | RefusalCode | null; display: KindBehaviour};

/** What a live act button sends: the scene picks the target (PC-SCENE-ACTS: engine discs, food links). */
export type {SteerPrompt};

/** The Fed bar's fill when the server says hungry (a state, not a measure: empty means hungry, `bar-set.ts`). */
const HUNGRY_BAR = 0.1;

/**
 * Its bars with the server's Fed over the scene's (the server is what Hunt reads), and the server's Energy where the scene
 * has none (lane SURFACES: control-ok's `energy`); unchanged when the server doesn't know.
 */
export function withFed(bars: ArkStatusBars | null, fed: ArkStatusBar | null, energy: ArkStatusBar | null = null): ArkStatusBars | null {
    const ownEnergy = bars?.energy ?? energy;
    if (!fed && ownEnergy === (bars?.energy ?? null)) return bars;
    return {fed: fed ?? bars?.fed ?? null, health: bars?.health ?? null, energy: ownEnergy, age: bars?.age ?? null};
}

export type LiveTargets = {
    strike?: () => StrikeTarget | null;
    /** PC-FEEL steering item 2 (live auto-hunt): the nearest animal its kind eats within 80 m (the scene's `practicePrey`), and where one is drawn (world frame). */
    prey?: (within?: number) => HuntTarget | null;
    preyAt?: (id: string) => {x: number; z: number} | null;
    /** Coordinator 70, 12-05: why no prey is its Hunt's (after `prey` found none), and whether it can still get at one. */
    preyWhy?: () => string | null;
    preyReach?: (id: string) => string | null;
    court?: () => string | null;
    /** PC-FEEL (resume12): the nearest animal near enough to hunt it (its detection range, a kind that eats it). */
    threat?: () => {id: string; name: string; distance: number; sense?: SteerPrompt["sense"]} | null;
    /** PC-FEEL (resume12): the nearest it could court as the engine gates it, and whether its kind is in season. `court` is it only in season. */
    partner?: () => {id: string; name: string; inSeason: boolean; sense?: SteerPrompt["sense"]} | null;
    /** PLAY: the nearest of its kind it could play with now (near, awake, its kind's age that plays, nothing hunting near it), or null. */
    playmate?: () => {id: string; name: string} | null;
    /** PLAY: pressed: the partner comes and plays (the scene's live act; every watcher's scene does the same from the relay). */
    play?: (partnerId: string) => void;
    /**
     * CHALLENGE (app DECISIONS 614): a rival adult male of its kind beside the female it is near (their homes touching hers,
     * as engine-live judges), and whether its kind is in season; or why not.
     */
    rival?: () => {rivalId: string; rivalName: string; femaleId: string; inSeason: boolean} | {why: string} | null;
    /** CHALLENGE: pressed (`result` null: the rival squares up), then the engine's result (the loser leaves). */
    contest?: (rivalId: string, femaleId: string, result: ChallengeResult | null) => void;
    /** BITE (app DECISIONS 639): the nearest animal of a host kind of hers (`kinds`, the session's `hosts`) in a bite's reach, or null. */
    host?: (kinds: readonly string[]) => {id: string; name: string} | null;
    /** SWAT (app DECISIONS 641): the nearest mosquito of these kinds (the session's `swatKinds`) in a person's reach, or null. */
    mosquito?: (kinds: readonly string[]) => {id: string; name: string} | null;
    /** PC-FEEL (egg raids): the nearest clutch it may raid (`kinds` the server's egg kinds, `within` its search), where a nest is, and the parent's defence played. */
    nest?: (kinds: readonly string[], within?: number) => SteerNest | null;
    nestAt?: (broodId: string) => {x: number; z: number} | null;
    defended?: (broodId: string) => void;
    /** The species' moves by slot (6–9): an engine move or a narration recipe. */
    moves?: readonly ({kind: "move"; move: EngineMove} | {kind: "narrate"; recipe: NarrateRecipe})[];
    /** SENSES (owner 12-04): the engine's sense switches for this session (control-ok's `senses`): the scene senses by them. */
    senses?: (on: {wind: boolean; trails: boolean; calls: boolean}) => void;
    /** D8 STAGE 2: an NPC predator's chase drawn: its pose each frame (world frame), null once it is over. */
    npcPose?: (hunterId: string, pose: {x: number; z: number; yaw: number; speed: number} | null) => void;
    /** An animal's name as drawn (the threat's line), or null. */
    nameOf?: (id: string) => string | null;
    /** Resume14 item 5c: its moment's mark, where it stands (world frame), drawn as the wild ones' are. */
    mark?: (key: string, m: {x: number; z: number; yaw: number; length: number; slug: string; kind: MomentKind; at: number}) => void;
};

/** BITE (app DECISIONS 639): one bite a gonotrophic cycle, as engine-live holds it: 3.5 Ark days (blood-meals.ts GONOTROPHIC_DAYS) of 14/365 real days each. */
const BITE_COOLDOWN_MS = 3.5 * (14 / 365) * 86_400_000;
/** SWAT (app DECISIONS 641): one swat a person an engine step, as engine-live holds it (`struck_this_step`): 1/96 Ark day, about 35 s. */
const SWAT_STEP_MS = (14 / 365) * 86_400_000 / 96;

export class LiveDriver implements ControlDriver {
    readonly kind = "live" as const;
    readonly animalId: string;
    readonly net: ControlNet;
    private mover: ControlMover | null = null;
    private meter: MeterMessage | null = null;
    /** PC-FEEL steering item 2: the live hunt's autopilot (practice's `huntStep`), till it strikes, the prey goes, or it is called off. */
    private hunt: Hunt | null = null;
    private preySeen: {x: number; z: number; at: number} | null = null;
    private readonly pending = new Map<number, "hunt" | "court" | "move" | "challenge" | "bite" | "swat">();
    /** SWAT (app DECISIONS 641): control-ok's `swat` (a person with swatting on) and the island's mosquito kinds. */
    private swatter = false;
    private swatKinds: readonly string[] = [];
    /** SWAT: its last swat (ms): one an engine step. */
    private swatAt = -Infinity;
    /** SWAT: the steered mosquito flew off in its window: the refusal that follows is said by the flight, not "Not here". */
    private swatFlew = false;
    /** BITE (app DECISIONS 639): control-ok's `bite` (a female bites; a male is told once that only females do) and her host kinds. */
    private biter: "female" | "male" | null = null;
    private hostKinds: readonly string[] = [];
    /** BITE: her last blood meal (ms): one a gonotrophic cycle, as engine-live holds it (3.5 Ark days, about 3.2 hours). */
    private bitAt = -Infinity;
    /** CHALLENGE: a contest asked, its display playing, the engine's result to come. */
    private challenging: {seq: number; rivalId: string; femaleId: string} | null = null;
    /** CHALLENGE: its kind's males contest (control-ok's `contest`): a grown male gets Challenge. */
    private contestOn = false;
    /** PC-FEEL (owner 12-04): a courtship asked, its display playing, her answer to come. */
    private courting: {seq: number; partnerId: string; name: string; display: KindBehaviour; since: number} | null = null;
    private lastInput: ControlInput | null = null;
    private readonly island: IslandId;
    private readonly kindButtons: readonly KindButton[];
    /** Hunting allowed (the own answer's `hunting`; no flags given: allowed): Eat eggs is a strike too. */
    private readonly huntingOn: boolean;
    private eggButtons: {kinds: number; young: boolean; contest: boolean; bite: boolean; swat: boolean; buttons: readonly KindButton[]} | null = null;
    /** PLAY: not grown yet (control-ok's `young`, the engine's life stage): Play shows for a kind whose young play. */
    private young = false;
    /**
     * Its kind's buttons, and Eat eggs for an egg eater with no Hunt once the session's egg kinds are in (`withEggButton`);
     * Play only where its kind's grown ones play, or it is young (`withPlayFor`).
     */
    get buttons(): readonly KindButton[] {
        const kinds = this.net.eggKinds().length;
        const contest = this.contestOn && !this.young;
        const bite = this.biter === "female" && !this.young;
        const swat = this.swatter;
        if (this.eggButtons?.kinds !== kinds || this.eggButtons.young !== this.young || this.eggButtons.contest !== contest || this.eggButtons.bite !== bite || this.eggButtons.swat !== swat) {
            this.eggButtons = {kinds, young: this.young, contest, bite, swat, buttons: withSwatButton(withBiteButton(withChallengeButton(withPlayFor(withEggButton(this.kindButtons, this.huntingOn && kinds > 0), this.animal.slug, this.young), contest), bite), swat)};
        }
        return this.eggButtons.buttons;
    }
    /** Its own behaviour, playing at once on the actor's screen (the server relays it to the area). */
    private active: {behaviour: KindBehaviour; since: number} | null = null;
    private readonly now: () => number;
    /** Behaviour acts allowed (the own answer's `signatures`; no flags given: allowed). */
    private readonly signatures: boolean;
    private readonly bodies: ControlMoverOptions["bodies"] | null;
    private readonly canopy: (() => CanopyRangeSource | null) | null;
    /** PC-FEEL item 6: where its range is built round (the server's `rangeAt`), till it is built (the graph loads lazily). */
    private rangeAt: {x: number; z: number} | null = null;
    /** ARK-FOOD: its kind's prey detection range from the session check (m); the autopilot looks no further. Null: 80 m (the scene's). */
    private searchM: number | null = null;
    /** The server knows its hunger (control-ok's `hunger`): only then does the METER's HUNGRY flag say fed or hungry. */
    private hungerKnown = false;
    /** The server's energy for it at control-ok (lane SURFACES), null when it doesn't know its kind's activity. */
    private energyKnown: ArkEnergy | null = null;
    /** PC-FEEL (egg raids): the autopilot on its way to a clutch, and the raids in flight by their seq. */
    private nestHunt: SteerNest | null = null;
    private nestProgress: RaidProgress = {best: Infinity, since: 0};
    private readonly raids = new Map<number, SteerNest>();
    /** Resume14 item 5c: its moment now, the time (epoch s) of the last it took, and when a hunter last locked on (ms). */
    private moment: DriverMoment | null = null;
    private momentTakenAt = -Infinity;
    /** When moments may begin (epoch s): `MOMENT_START_GRACE_S` after its first step. */
    private momentsFrom: number | null = null;
    private huntedAt = -Infinity;
    /** D8 STAGE 2: an NPC predator's chase of it, run here on its own poses for the drawing (the server decides it). */
    private npcChase: NpcChase | null = null;
    /** Its own last catch eaten (ms), and when it was steered off that meal (null: not yet): `justAte`. */
    private ateAt = -Infinity;
    private leftMealAt: number | null = null;

    constructor(
        private readonly world: ControlWorld,
        private readonly animal: ControlAnimal,
        ticket: string,
        start: {x: number; z: number; yaw: number; y: number; mode: import("@/ark-control/protocol").Mode},
        net: NetOptions,
        private readonly targets: LiveTargets,
        private readonly emit: (event: ControlEvent) => void,
        events: Pick<NetEvents, "onStatus" | "onClock" | "onControlled"> = {},
        options: DriverOptions & {now?: () => number; acts?: ActFlags | null} = {}
    ) {
        this.animalId = animal.id;
        this.kindButtons = allowedButtons(kindButtons(animal.slug, options.hasClip), options.acts);
        this.huntingOn = !options.acts || options.acts.hunting === true;
        this.signatures = !options.acts || options.acts.signatures === true;
        this.now = options.now ?? (() => performance.now());
        this.bodies = options.bodies ?? null;
        this.canopy = options.canopy ?? null;
        const island = world.islandAt(start.x, start.z);
        if (!island || island !== net.island) throw new Error("control: the room is for another island");
        this.island = island;
        const local = world.toLocal(island, start.x, start.z);
        this.net = new ControlNet(net, {
            ...events,
            onControl: (session) => this.started(session),
            onDenied: (reason) => emit({kind: "denied", reason}),
            onReleased: (reason) => {
                this.mover = null;
                emit({kind: "released", reason});
            },
            onCorrection: (c) => this.mover?.correct(c),
            onMeter: (m) => {
                this.meter = m;
                this.mover?.setSignals(signals({stamina: m.stamina, exposure: m.exposure, lyingUntil: 0}, this.net.serverNow() / 1000));
            },
            onAct: (act) => this.onAct(act)
        });
        this.net.startControl(ticket, {x: local.x, y: start.y, z: local.z, yaw: start.yaw, mode: start.mode});
    }

    private started(session: OwnSession): void {
        if (session.animalId !== this.animal.id) return;
        const at = this.world.toWorld(this.island, session.start.x, session.start.z);
        // (A resume keeps the mover it had: the server's next correction puts it right.)
        this.mover ??= new ControlMover(this.world, this.animal, {x: at.x, z: at.z, yaw: session.start.yaw, y: session.start.y, mode: session.start.mode}, {bodies: this.bodies, autoJump: true, autoPerch: true});
        // (Lane ARBOREAL's range on the wild island, round where the server builds it: an older server sends no `rangeAt`, so none.)
        if (this.island === "wild" && session.rangeAt && this.canopy) this.rangeAt = session.rangeAt;
        this.searchM = session.searchM ?? null;
        this.hungerKnown = session.hunger === true;
        this.energyKnown = session.energy ?? null;
        this.young = session.young === true;
        // (CHALLENGE: Court is on and its kind's males contest; the engine is the judge of the rest.)
        this.contestOn = Boolean(session.contest);
        // (BITE: a female of a blood-feeding kind bites her hosts; a male is told at once, the one time, that only females bite.)
        const toldMale = this.biter === "male";
        this.biter = session.bite ?? null;
        this.hostKinds = session.hosts ?? [];
        if (this.biter === "male" && !toldMale) this.emit({kind: "line", line: HUD_WORDS.bite.onlyFemales});
        // (SWAT: a person with swatting on swats the mosquitoes of the island's kinds.)
        this.swatter = session.swat === true;
        this.swatKinds = session.swatKinds ?? [];
        // (SENSES: what it senses, as the engine finds: the engine's switches, all off when the server sent none.)
        this.targets.senses?.(session.senses ?? {wind: false, trails: false, calls: false});
        this.emit({kind: "started", session});
    }

    private onAct(act: ServerAct): void {
        switch (act.act) {
            case "threat":
                this.huntedAt = this.now();
                this.emit({kind: "hunted", hunterIdx: act.hunterIdx, ...(act.swat ? {swat: true as const} : {})});
                return;
            case "npc": {
                if (act.phase === "threat") {
                    this.huntedAt = this.now();
                    const at = this.mover?.state() ?? null;
                    let a: Abilities | null = null;
                    try {
                        a = abilitiesOf(act.slug);
                    } catch {
                        a = null;
                    }
                    if (this.npcChase) this.targets.npcPose?.(this.npcChase.threat.hunterId, null);
                    this.npcChase = a && at ? startNpcChase({hunterId: act.hunterId, slug: act.slug, style: act.style, step: 0, from: act.from, lead: act.lead, giveUp: act.giveUp, reach: act.reach}, a, at) : null;
                    this.emit({kind: "npc-threat", hunterId: act.hunterId, name: this.targets.nameOf?.(act.hunterId) ?? null});
                    return;
                }
                if (this.npcChase?.threat.hunterId === act.hunterId) {
                    this.targets.npcPose?.(act.hunterId, null);
                    this.npcChase = null;
                }
                this.emit({kind: "npc-end", hunterId: act.hunterId, end: act.end});
                return;
            }
            case "flew": {
                // (SWAT: the steered mosquito left contact inside her window. The swatter has its swat pending; she has none.)
                const swatting = Array.from(this.pending.values()).includes("swat");
                if (swatting) this.swatFlew = true;
                this.emit({kind: "line", line: swatting ? HUD_WORDS.swat.itFlewOff : HUD_WORDS.swat.flewOff});
                return;
            }
            case "outcome": {
                // (Decision 544: shown whenever it comes, after a not_now refusal for its seq too.)
                if (act.seq !== undefined) this.pending.delete(act.seq);
                const raid = act.seq !== undefined ? this.raids.get(act.seq) : undefined;
                if (raid && act.seq !== undefined) {
                    this.raids.delete(act.seq);
                    // (Held off: its parent drives it off the nest, where it is now: `live-broods.ts` defendNow.)
                    if (act.result === "missed") this.targets.defended?.(raid.broodId);
                }
                const outcome: ControlEvent = {kind: "outcome", act, mine: act.seq !== undefined, ...(raid ? {nest: true} : {})};
                if (act.kind === "bite" && act.seq !== undefined) this.bitAt = this.now();
                // (Its own catch, eaten: fed, it is shown no prey till it has been steered off its meal a while: `justAte`.)
                if (act.kind === "hunt" && act.result === "caught" && act.ate !== false && act.seq !== undefined) {
                    this.ateAt = this.now();
                    this.leftMealAt = null;
                }
                if (act.kind === "challenge") {
                    // (CHALLENGE: the engine's result; the loser leaves (the scene), and the line says who won.)
                    if (this.challenging && act.seq === this.challenging.seq) this.challenging = null;
                    if (act.preyId) this.targets.contest?.(act.preyId, act.femaleId ?? "", act.result as ChallengeResult);
                }
                if (this.courting && act.seq === this.courting.seq && act.kind === "bond") {
                    // (She comes to him once his display has played, and the bond's line ("They paired") is said then.)
                    const c = this.courting;
                    this.answerCourt({...c, partnerId: act.preyId ?? c.partnerId}, true, null, () => this.emit(outcome));
                    return;
                }
                this.emit(outcome);
                return;
            }
            case "refusal":
                this.raids.delete(act.seq);
                if (this.pending.get(act.seq) === "bite") this.pending.delete(act.seq);
                if (this.pending.get(act.seq) === "swat") {
                    this.pending.delete(act.seq);
                    // (She flew off: already said.)
                    if (this.swatFlew) {
                        this.swatFlew = false;
                        return;
                    }
                }
                if (this.challenging && this.challenging.seq === act.seq) {
                    this.challenging = null;
                    this.active = null;
                }
                if (this.courting && this.courting.seq === act.seq) {
                    // (Her answer says it, once his display has played: no line over it meanwhile.)
                    const c = this.courting;
                    this.pending.delete(act.seq);
                    this.answerCourt(c, false, act.code);
                    return;
                }
                this.emit({kind: "refused", seq: act.seq, line: outcomeLine({kind: "refusal", code: act.code})});
                return;
            case "void":
                this.emit({kind: "void", actId: act.actId, line: outcomeLine({kind: "void", reason: act.reason})});
                return;
            case "court":
                this.emit({kind: "offer", offerId: act.offerId, fromIdx: act.fromIdx, expiresIn: act.expiresIn});
                return;
            case "narrate":
                this.emit({kind: "narrate", idx: act.idx, recipe: act.recipe});
                return;
            case "behaviour":
                this.emit({kind: "behaviour", idx: act.idx, behaviour: act.behaviour});
                return;
        }
    }

    /**
     * A species button (decision 550): one of its kind's own behaviours, by id (`buttonsOf`/`behavioursOf`, the list
     * practice's buttons come from). The actor plays it at once; the server relays it to the area and records it. An id
     * its kind does not have sends nothing.
     */
    behaviour(id: string, nowMs: number = this.now()): number | null {
        if (!this.mover || !this.signatures) return null;
        const behaviour = behavioursOf(this.animal.slug).find((b) => b.id === id);
        if (!behaviour) return null;
        // (PLAY: only with a playmate near, fed and safe: the same gate that lights the button.)
        const mate = id === PLAY_ID ? this.playGate() : null;
        if (id === PLAY_ID && (!mate || "why" in mate)) return null;
        const seq = this.net.behaviour(id);
        if (seq !== null) {
            this.active = {behaviour, since: nowMs};
            if (mate && "id" in mate) this.targets.play?.(mate.id);
        }
        return seq;
    }

    /** PLAY's gate: its playmate, or why not (hungry, danger near, none near). */
    private playGate(): {id: string; name: string} | {why: string} {
        if (this.hungry()) return {why: HUD_WORDS.greyed.hungryPlay};
        if (this.targets.threat?.()) return {why: HUD_WORDS.greyed.unsafePlay};
        return this.targets.playmate?.() ?? {why: HUD_WORDS.greyed.noPlaymate};
    }

    act(action: ControlAction, nowMs: number = this.now()): void {
        if (!this.mover) return;
        if (action.kind === "move") {
            const m = this.targets.moves?.[action.index];
            if (!m) return;
            const seq = m.kind === "move" ? this.net.move(m.move) : this.net.narrate(m.recipe);
            if (seq !== null && m.kind === "move") this.pending.set(seq, "move");
            return;
        }
        const button = this.buttons[action.index];
        if (!button) return;
        if (button.kind === "behaviour") {
            this.behaviour(button.behaviour.id, nowMs);
        } else if (button.kind === "eggs") {
            // (An egg eater with no Hunt: the nest strike only, as Hunt makes it with no prey near.)
            if (this.nestHunt) {
                this.nestHunt = null;
                this.emit({kind: "line", line: HUD_WORDS.nest.left});
                return;
            }
            if (this.spent()) return;
            const nest = this.nestNear();
            if (nest) {
                this.nestHunt = nest;
                this.nestProgress = {best: Infinity, since: nowMs / 1000};
                this.emit({kind: "line", line: HUD_WORDS.nest.going});
            }
        } else if (button.kind === "hunt") {
            // Pressed in a hunt: called off. In reach: the strike. Else, with prey near: the autopilot takes it there.
            if (this.hunt) {
                const name = this.hunt.target.name;
                this.hunt = null;
                this.emit({kind: "line", line: `Left the ${name} alone`});
                return;
            }
            if (this.nestHunt) {
                this.nestHunt = null;
                this.emit({kind: "line", line: HUD_WORDS.nest.left});
                return;
            }
            if (this.spent()) return;
            const target = this.targets.strike?.() ?? null;
            if (target) {
                this.strikeNow(target);
                return;
            }
            const prey = this.targets.prey?.(this.searchM ?? undefined) ?? null;
            if (prey) return this.startHunt(prey, nowMs);
            // (No prey: eggs it may raid near, the autopilot walks it to the nest and it raids there.)
            const nest = this.nestNear();
            if (nest) {
                this.nestHunt = nest;
                this.nestProgress = {best: Infinity, since: nowMs / 1000};
                this.emit({kind: "line", line: HUD_WORDS.nest.going});
            }
        } else if (button.kind === "bite") {
            // BITE (app DECISIONS 639): her bite of the host in reach; engine-live decides it, and its 'blood_meal' event plays
            // the bite on every screen (the CALLS lane's scene).
            const gate = this.biteGate();
            if ("why" in gate) return;
            const seq = this.net.bite(gate.hostId);
            if (seq === null) return;
            this.pending.set(seq, "bite");
        } else if (button.kind === "swat") {
            // SWAT (app DECISIONS 641): a person's swat at the mosquito in reach; engine-live decides it (a steered one first
            // gets her dodge window, the room's), and a hit kills her at the act's step (her 'swatted' event on every screen).
            const gate = this.swatGate();
            if ("why" in gate) return;
            const seq = this.net.swat(gate.mosquitoId);
            if (seq === null) return;
            this.swatAt = nowMs;
            this.swatFlew = false;
            this.pending.set(seq, "swat");
        } else if (button.kind === "challenge") {
            // CHALLENGE (app DECISIONS 614): its kind's contest plays at once, here and on every watcher's screen (relayed
            // like Court's display); the rival squares up; the engine decides by the wild contest rule.
            const gate = this.challengeGate();
            if ("why" in gate) return;
            const display = contestDisplayOf(this.animal.slug);
            const seq = this.net.challenge(gate.rivalId, gate.femaleId);
            if (seq === null) return;
            this.pending.set(seq, "challenge");
            this.challenging = {seq, rivalId: gate.rivalId, femaleId: gate.femaleId};
            this.active = {behaviour: display, since: nowMs};
            this.net.behaviour(display.id);
            this.targets.contest?.(gate.rivalId, gate.femaleId, null);
        } else {
            // PC-FEEL (owner 12-04: "COURT SHOWS THE COURTSHIP"): its kind's display plays at once, here and on every watcher's
            // screen (relayed, `room.ts`), to the partner near; in season the courtship goes to the engine, and her answer is
            // its bond (`onAct`) or its refusal; out of season she walks away, the engine not asked.
            const partner = this.targets.partner?.() ?? null;
            if (!partner || this.courting) return;
            const display = courtDisplayOf(this.animal.slug);
            this.active = {behaviour: display, since: nowMs};
            this.net.behaviour(display.id);
            this.emit({kind: "courting", partnerId: partner.id, display});
            const id = partner.inSeason ? (this.targets.court?.() ?? null) : null;
            const seq = id ? this.net.court(id) : null;
            if (seq === null) {
                this.answerCourt({partnerId: partner.id, name: partner.name, display, since: nowMs}, false, partner.inSeason ? null : "season");
                return;
            }
            this.pending.set(seq, "court");
            this.courting = {seq, partnerId: partner.id, name: partner.name, display, since: nowMs};
        }
    }

    /** BITE's gate: the host in reach, or why not (busy, fed this cycle, none near). */
    private biteGate(): {hostId: string; name: string} | {why: string} {
        if (this.pending.size > 0 || this.challenging || this.courting) return {why: HUD_WORDS.refusal.not_now};
        if (this.now() - this.bitAt < BITE_COOLDOWN_MS) return {why: HUD_WORDS.greyed.fed};
        const host = this.targets.host?.(this.hostKinds) ?? null;
        return host ? {hostId: host.id, name: host.name} : {why: HUD_WORDS.greyed.noHost};
    }

    /** SWAT's gate: the mosquito in reach, or why not (busy, swatted this step, none near). */
    private swatGate(): {mosquitoId: string; name: string} | {why: string} {
        if (this.pending.size > 0 || this.challenging || this.courting || this.now() - this.swatAt < SWAT_STEP_MS) return {why: HUD_WORDS.refusal.not_now};
        const m = this.targets.mosquito?.(this.swatKinds) ?? null;
        return m ? {mosquitoId: m.id, name: m.name} : {why: HUD_WORDS.greyed.noMosquito};
    }

    /** CHALLENGE's gate: the rival and the female, or why not (busy, spent, out of season, none near). */
    private challengeGate(): {rivalId: string; rivalName: string; femaleId: string} | {why: string} {
        if (this.pending.size > 0 || this.challenging || this.courting) return {why: HUD_WORDS.refusal.not_now};
        if (this.young) return {why: HUD_WORDS.greyed.tooYoung};
        if (this.spent()) return {why: HUD_WORDS.greyed.spent};
        const r = this.targets.rival?.() ?? null;
        if (!r) return {why: HUD_WORDS.greyed.noFemale};
        if ("why" in r) return r;
        if (!r.inSeason) return {why: HUD_WORDS.greyed.notSeason};
        return r;
    }

    /** PC-FEEL: her answer, said once his display has played (at once when it already has). */
    private answerCourt(c: {partnerId: string; name: string; display: KindBehaviour; since: number}, accepted: boolean, why: "season" | RefusalCode | null, then?: () => void): void {
        const {partnerId, display} = c;
        const wait = Math.max(0, c.since + display.seconds * 1000 - this.now());
        // (Answered: no act of the engine's is hers now (seq -1), and Court waits until she has said it.)
        const answering = {...c, seq: -1};
        this.courting = answering;
        const say = () => {
            if (this.courting === answering) this.courting = null;
            this.emit({kind: "court-answer", partnerId, accepted, why, display});
            then?.();
        };
        if (wait <= 0) say();
        else this.net.timers.setTimeout(say, wait);
    }

    limits(): {sessionLeft: number; dayLeft: number} | null {
        return this.meter ? {sessionLeft: this.meter.sessionLeft, dayLeft: this.meter.dayLeft} : null;
    }

    private strikeNow(target: StrikeTarget): number | null {
        const seq = this.net.strike(target);
        if (seq !== null) this.pending.set(seq, "hunt");
        return seq;
    }

    /** PC-FEEL (egg raids): the nearest clutch it may raid, by the server's egg kinds, within its search; none without them. */
    private nestNear(): SteerNest | null {
        const kinds = this.net.eggKinds();
        return kinds.length ? (this.targets.nest?.(kinds, this.searchM ?? undefined) ?? null) : null;
    }

    /**
     * One frame of the walk to a clutch: straight for the nest (running when far), and the raid once its mouth is over
     * the eggs (half its length plus a little: the server's town check and engine-live's disc are wider, so the press is
     * never refused for reach). The stick takes over at once.
     */
    private nestInput(player: ControlInput, nowMs: number): ControlInput {
        const nest = this.nestHunt;
        const mover = this.mover;
        if (!nest || !mover) return player;
        if (player.amount > 0.2) {
            this.nestHunt = null;
            this.emit({kind: "line", line: HUD_WORDS.nest.left});
            return player;
        }
        const at = this.targets.nestAt?.(nest.broodId) ?? null;
        if (!at) {
            this.nestHunt = null;
            this.emit({kind: "line", line: HUD_WORDS.nest.gone});
            return player;
        }
        const local = this.world.toLocal(this.island, at.x, at.z);
        const me = mover.state();
        // (The walk practice takes too (`egg-raid.ts`): there within its reach across; no nearer in 4 s, it gives up.)
        const res = raidStep({x: me.x, z: me.z, D: mover.a.D}, local, player, this.nestProgress, nowMs / 1000);
        if (res.stuck) {
            this.nestHunt = null;
            this.emit({kind: "line", line: HUD_WORDS.nest.stuck});
            return NO_INPUT;
        }
        if (res.at) {
            this.nestHunt = null;
            if (this.pending.size === 0 && !this.spent()) {
                const seq = this.strikeNow({kind: "nest", broodId: nest.broodId, at: {x: local.x, z: local.z}});
                if (seq !== null) this.raids.set(seq, nest);
            }
            return NO_INPUT;
        }
        return res.input;
    }

    /** The live hunt's autopilot on (the practice room's `startHunt`: its kind's style, its rush distance). */
    private startHunt(target: HuntTarget, nowMs: number): void {
        const a = this.mover?.a;
        if (!a) return;
        const intel = intelProfile(this.animal.slug);
        const length = Math.max(a.D, 0.03);
        const style = huntStyleOf(intel.hunt, {length, canFly: a.canFly, plan: intel.plan});
        this.preySeen = null;
        this.hunt = {target, style, phase: "approach", since: nowMs / 1000, rushAt: null, rushFrom: rushDistance(style, length, target), takenOver: false, jumped: false};
        this.emit({kind: "line", line: `Hunting the ${target.name}: steer to take over`});
    }

    /** In the autopilot's rush (prey near scatter from it, as in practice). */
    get chasing(): boolean {
        return this.hunt?.phase === "rush";
    }

    /**
     * One frame of the autopilot: its input toward the prey (where the scene draws it, in the island's frame), and the
     * strike as soon as the prey is in a strike's reach (the server judges it). Null: no hunt on (the player's input).
     */
    private huntInput(player: ControlInput, nowMs: number): ControlInput | null {
        if (this.nestHunt) return this.nestInput(player, nowMs);
        const h = this.hunt;
        const mover = this.mover;
        if (!h || !mover) return null;
        const seen = this.targets.preyAt?.(h.target.id) ?? null;
        if (seen) this.preySeen = {...this.world.toLocal(this.island, seen.x, seen.z), at: nowMs};
        const prey = this.preySeen && nowMs - this.preySeen.at < 2000 ? this.preySeen : null;
        const strike = this.targets.strike?.() ?? null;
        if (strike && this.pending.size === 0 && !this.spent()) {
            this.hunt = null;
            this.strikeNow(strike);
            return player;
        }
        const me = mover.state();
        // (Coordinator 70, 12-05: "Hunt never gets stuck": its prey out of reach now (up a tree, under the water, in the
        // air), or lost, it goes for the next prey in reach, or stops and says why.)
        const beyond = this.targets.preyReach?.(h.target.id) ?? null;
        const res = beyond ? null : huntStep(h, {x: me.x, z: me.z, y: me.y, length: Math.max(mover.a.D, 0.03), mode: me.mode, canJump: jumpOf(mover.a) !== null, stamina: this.meter?.stamina ?? 1}, prey, player, nowMs / 1000);
        if (!res || res.outcome === "lost") {
            const next = this.targets.prey?.(this.searchM ?? undefined) ?? null;
            const why = beyond ? `${beyond}: the ${h.target.name}` : (res?.line ?? "");
            this.hunt = null;
            if (next && next.id !== h.target.id) {
                this.startHunt(next, nowMs);
                return player;
            }
            if (why) this.emit({kind: "line", line: why});
            return player;
        }
        this.hunt = res.hunt;
        // (Its catch distance reached with no strike target: the server's reach is the judge, so it strikes at it anyway.)
        if (res.outcome === "caught") {
            if (!this.spent() && this.pending.size === 0) this.strikeNow({kind: "animal", id: h.target.id});
            return player;
        }
        if (res.outcome) this.emit({kind: "line", line: res.line ?? ""});
        return res.input;
    }

    /**
     * Resume14 item 5c: its moment (`ark-control/moments.ts`): over at its end; a new one only when one has come (its id
     * and the shared clock, as a wild one's) and it is calm (on the ground, no faster than a walk, not hunting, hunted,
     * striking or in an act). It leaves its mark where it stands. The mover is held while it lasts.
     */
    private stepMoment(mover: ControlMover, nowMs: number, busy: boolean): DriverMoment | null {
        const epochS = this.net.serverNow() / 1000;
        if (this.moment && epochS >= this.moment.until) this.moment = null;
        // (None in its first seconds: `MOMENT_START_GRACE_S`.)
        this.momentsFrom ??= epochS + MOMENT_START_GRACE_S;
        if (!this.moment && epochS >= this.momentsFrom) {
            const next = nextMoment(this.animal.id, this.animal.slug, mover.a.D, epochS, this.momentTakenAt);
            const me = mover.state();
            const calm = calmForMoment(me, mover.a.walk, busy || this.pending.size > 0 || nowMs - this.huntedAt < 10_000 || mover.holding());
            if (next && calm) {
                const at = this.world.toWorld(this.island, me.x, me.z);
                this.moment = {kind: next.kind, key: next.key, start: epochS, until: epochS + next.seconds, x: at.x, z: at.z, yaw: me.yaw};
                this.momentTakenAt = next.at;
                this.targets.mark?.(`held:${next.key}`, {x: at.x, z: at.z, yaw: me.yaw, length: mover.a.D, slug: this.animal.slug, kind: next.kind, at: epochS});
            }
        }
        mover.setMoment(this.moment !== null);
        return this.moment;
    }

    momentNow(): DriverMoment | null {
        return this.moment;
    }

    /** Below the strike line by the server's last METER (meters.ts `STRIKE_MIN_STAMINA`; lying spent is below it too). */
    private spent(): boolean {
        return this.meter !== null && this.meter.stamina < STRIKE_MIN_STAMINA;
    }

    /** Not hungry by the server's last METER (its HUNGRY flag, from engine-live's dueFrom), when the server knows its hunger. */
    private sated(): boolean {
        return this.hungerKnown && this.meter !== null && (this.meter.flags & METER_FLAG.HUNGRY) === 0;
    }

    /** Hungry by the same flag (and only when the server knows). */
    private hungry(): boolean {
        return this.hungerKnown && this.meter !== null && (this.meter.flags & METER_FLAG.HUNGRY) !== 0;
    }

    /**
     * PC-FEEL (coordinator 70: "both must come from the same source"): its Fed bar while steered, from the server's HUNGRY
     * flag, the one Hunt's "Not hungry" reads; null when the server doesn't know (the bar then says not known, and Hunt
     * claims nothing).
     */
    fed(): ArkStatusBar | null {
        if (this.sated()) return {value: 1, tone: arkBarTone(1), state: "fed"};
        if (this.hungry()) return {value: HUNGRY_BAR, tone: arkBarTone(HUNGRY_BAR), state: "hungry"};
        return null;
    }

    /** Lane SURFACES: its Energy bar from the server's energy (null: not known). */
    energy(): ArkStatusBar | null {
        return this.energyKnown ? arkEnergyBar(this.energyKnown) : null;
    }

    actions(): ActionState[] {
        const waiting = this.pending.size > 0;
        const words = buttonLabels(this.buttons);
        return this.buttons.map((b, index) => {
            const base = {index, id: buttonId(b), label: words[index]};
            if (b.kind === "hunt") {
                // Hunting costs stamina (meters.ts, the server's own gate): spent, it rests first. Never greyed without why.
                if (this.hunt || this.nestHunt) return {...base, enabled: true, why: HUD_WORDS.huntOn};
                const why = waiting ? HUD_WORDS.refusal.not_now : this.spent() ? HUD_WORDS.greyed.spent : !this.targets.strike?.() && !this.targets.prey?.(this.searchM ?? undefined) && !this.nestNear() ? (this.targets.preyWhy?.() ?? HUD_WORDS.greyed.noPrey) : null;
                // Not hungry, it still hunts (a sated kill is left as a carcass): usable, saying so.
                return {...base, enabled: why === null, why: why ?? (this.sated() ? HUD_WORDS.sated : null)};
            }
            if (b.kind === "eggs") {
                if (this.nestHunt) return {...base, enabled: true, why: HUD_WORDS.huntOn};
                const why = waiting ? HUD_WORDS.refusal.not_now : this.spent() ? HUD_WORDS.greyed.spent : !this.nestNear() ? HUD_WORDS.greyed.noEggs : null;
                return {...base, enabled: why === null, why: why ?? (this.sated() ? HUD_WORDS.sated : null)};
            }
            if (b.kind === "court") {
                // (PC-FEEL, owner 12-04: a partner near, in season or not: the display plays, and out of season she walks away.)
                const why = waiting || this.courting ? HUD_WORDS.refusal.not_now : !this.targets.partner?.() ? HUD_WORDS.greyed.noPartner : null;
                return {...base, enabled: why === null, why};
            }
            if (b.kind === "swat") {
                const gate = this.swatGate();
                const why = "why" in gate ? gate.why : null;
                return {...base, enabled: why === null, why};
            }
            if (b.kind === "bite") {
                const gate = this.biteGate();
                const why = "why" in gate ? gate.why : null;
                return {...base, enabled: why === null, why};
            }
            if (b.kind === "challenge") {
                const gate = this.challengeGate();
                const why = "why" in gate ? gate.why : null;
                return {...base, enabled: why === null, why};
            }
            if (b.kind === "behaviour" && b.behaviour.source === "play") {
                const gate = this.playGate();
                const why = "why" in gate ? gate.why : null;
                return {...base, enabled: why === null, why};
            }
            return {...base, enabled: true, why: null};
        });
    }

    /**
     * PC-FEEL (resume12): what to do now, highest first, from the same gates the presses use (never a press that will be
     * refused): a predator near enough to hunt it; prey to strike or to hunt (in its kind's detection range, `searchM`,
     * not spent); a partner the engine would let it court, in season (out of season: said, no press); stamina low; hungry.
     */
    /**
     * Coordinator 70, 12-05: "suppress prey/hunt prompts while a meal is in progress (and for a few seconds after), as a
     * satiated predator would ignore prey". From its own catch eaten until `SATED_PROMPT_MS` after it is steered off its
     * meal (walking on, more than a couple of seconds after the catch; the meal the scene plays holds it till then).
     */
    private justAte(): boolean {
        if (!Number.isFinite(this.ateAt)) return false;
        const now = this.now();
        if (this.leftMealAt === null) {
            if (now - this.ateAt > 2000 && (this.mover?.state().speed ?? 0) > 0.3) this.leftMealAt = now;
            return true;
        }
        return now - this.leftMealAt < SATED_PROMPT_MS;
    }

    prompt(): SteerPrompt | null {
        if (!this.mover) return null;
        const hasHunt = this.buttons.some((b) => b.kind === "hunt");
        const hasCourt = this.buttons.some((b) => b.kind === "court");
        const hasEggs = this.buttons.some((b) => b.kind === "eggs");
        const threat = this.targets.threat?.() ?? null;
        if (threat) return {tone: "danger", text: HUD_WORDS.prompts.threat(threat.name), glow: null, ...(threat.sense ? {sense: threat.sense} : {})};
        const free = this.pending.size === 0 && !this.hunt;
        const sated = this.justAte();
        if (hasHunt && free && !sated && !this.spent()) {
            const prey = this.targets.prey?.(this.searchM ?? undefined) ?? null;
            if (prey) return {tone: "hunt", text: HUD_WORDS.prompts.prey(prey.name), glow: "hunt", ...(prey.sense ? {sense: prey.sense} : {})};
            if (this.nestNear()) return {tone: "hunt", text: HUD_WORDS.prompts.eggs, glow: "hunt"};
        }
        if (hasEggs && free && !sated && !this.nestHunt && !this.spent() && this.nestNear()) return {tone: "hunt", text: HUD_WORDS.prompts.eatEggs, glow: "eggs"};
        if (hasCourt && this.courting) return {tone: "court", text: HUD_WORDS.prompts.courting(this.courting.display.label, this.courting.name), glow: null};
        // (BITE: a host of hers in reach.)
        if (this.buttons.some((b) => b.kind === "bite")) {
            const gate = this.biteGate();
            if (!("why" in gate)) return {tone: "hunt", text: HUD_WORDS.prompts.host(gate.name), glow: "bite"};
        }
        // (SWAT: a mosquito in a person's reach.)
        if (this.buttons.some((b) => b.kind === "swat")) {
            const gate = this.swatGate();
            if (!("why" in gate)) return {tone: "hunt", text: HUD_WORDS.prompts.mosquito(gate.name), glow: "swat"};
        }
        // (CHALLENGE: a rival beside her squares up: hold ground (Challenge) or back off (walk away: nothing is sent).)
        if (this.buttons.some((b) => b.kind === "challenge")) {
            const gate = this.challengeGate();
            if (!("why" in gate)) return {tone: "court", text: HUD_WORDS.prompts.rival(gate.rivalName), glow: "challenge"};
        }
        if (hasCourt && this.pending.size === 0) {
            const partner = this.targets.partner?.() ?? null;
            if (partner?.inSeason && this.targets.court?.()) return {tone: "court", text: HUD_WORDS.prompts.partner(partner.name), glow: "court", ...(partner.sense ? {sense: partner.sense} : {})};
            if (partner && !partner.inSeason) return {tone: "info", text: HUD_WORDS.prompts.outOfSeason(partner.name), glow: null, ...(partner.sense ? {sense: partner.sense} : {})};
        }
        // (Below the exhausted line it can no longer run, nor strike: meters.ts `STRIKE_MIN_STAMINA`.)
        if (this.meter && this.meter.stamina < STRIKE_MIN_STAMINA) return {tone: "info", text: HUD_WORDS.prompts.rest, glow: null};
        if (hasHunt && !this.hunt && this.hungry()) return {tone: "info", text: HUD_WORDS.prompts.hungry, glow: null};
        return null;
    }

    abilities(): Abilities | null {
        return this.mover?.a ?? null;
    }

    hurdleWord(): string | null {
        return this.mover?.hurdleWord ?? null;
    }

    step(input: ControlInput, dt: number, nowMs: number = this.now()): DriverFrame | null {
        const mover = this.mover;
        if (!mover) return null;
        this.active = playing(this.active, nowMs, input);
        const behaviour = this.active;
        const hunted = behaviour ? null : this.huntInput(input, nowMs);
        // (Resume14 item 5c: its moment, held for it: the stick ignored till it is over.)
        const moment = this.stepMoment(mover, nowMs, hunted !== null || behaviour !== null);
        const steer = behaviour || moment ? NO_INPUT : (hunted ?? input);
        this.lastInput = steer;
        if (this.rangeAt) {
            const source = this.canopy?.();
            if (source) {
                mover.setRange(liveCanopyRange(source, this.animal.slug, mover.a.D, this.rangeAt));
                this.rangeAt = null;
            }
        }
        const pose = mover.step(steer, dt);
        this.net.sendOwn(mover.state(), steer, moment?.kind ?? null);
        this.stepNpcChase(pose, mover.a.D, dt);
        return {pose, stamina: this.meter?.stamina ?? 1, habitat: this.meter?.habitat ?? 1, clips: behaviour ? behaviourClipsAt(behaviour.behaviour, (nowMs - behaviour.since) / 1000) : null};
    }

    /**
     * D8 STAGE 2: the predator after it, drawn: the room's chase (`npc-chase.ts`) on its own poses, so it is drawn where
     * the server's has it to within the poses' lag; at contact it waits there for the server's strike. One whose end
     * never came (a lost message) is let go well past its giving up.
     */
    private stepNpcChase(pose: {x: number; z: number; mode: ControlPose["mode"]}, D: number, dt: number): void {
        const c = this.npcChase;
        if (!c) return;
        stepNpcChase(c, {x: pose.x, z: pose.z, mode: pose.mode, D}, dt);
        if (c.t > c.threat.giveUp + 15) {
            this.targets.npcPose?.(c.threat.hunterId, null);
            this.npcChase = null;
            return;
        }
        this.targets.npcPose?.(c.threat.hunterId, {x: c.x, z: c.z, yaw: c.yaw, speed: c.speed});
    }

    /** The line for an outcome the actor gets (`HUD_WORDS`): only the engine's result. */
    static outcomeText(act: Extract<ServerAct, {act: "outcome"}>, nest = false): string {
        // (Egg raids: eaten, taken but not eaten by a sated hunter, or held off by a parent: never a chase's words.)
        if (nest && act.kind === "hunt") return act.result === "caught" ? (act.ate === false ? HUD_WORDS.nest.destroyed : HUD_WORDS.nest.ate) : HUD_WORDS.nest.drove;
        if (act.kind === "hunt" && act.result === "caught" && act.ate === false) return HUD_WORDS.caughtSated;
        if (act.kind === "challenge") return outcomeLine({kind: "challenge", result: act.result as ChallengeResult, mine: true});
        if (act.kind === "bite") return HUD_WORDS.bite.mine;
        if (act.kind === "swat") return act.result === "swatted" ? HUD_WORDS.swat.hit : HUD_WORDS.swat.missed;
        return act.kind === "hunt" ? outcomeLine({kind: "hunt", result: act.result as HuntResult}) : act.kind === "bond" ? outcomeLine({kind: "bond"}) : outcomeLine({kind: "move"});
    }

    hold(on: boolean): void {
        this.mover?.hold(on);
    }

    reseed(at: {x: number; z: number; yaw: number}): void {
        this.mover?.reseed(at);
    }

    stop(reason?: PageReleaseReason): void {
        this.active = null;
        if (this.npcChase) this.targets.npcPose?.(this.npcChase.threat.hunterId, null);
        this.npcChase = null;
        this.net.release(reason);
        this.mover = null;
        this.net.dispose();
    }
}

// MARK: One session

export type PlayerControlOptions = {
    /** The scene's element (drags) and the window (keys). */
    targets: InputTargets;
    /** The camera's world (ground, water, the runtime's cast). */
    camera: CameraWorld;
    /** How the scene draws the animal and the view now (its true length, a phone, the aspect): the chase distance's. */
    chase?: () => ChaseFrame;
    /** The HUD's host (null: the page draws its own from `hud()`). */
    hudHost?: HTMLElement | null;
    name: string;
    /** PC-FEEL (resume12): its kind, for the first-session steps card (shown once per kind). */
    slug?: string;
    touch: boolean;
    /** Drags look round through the chase view (live: OrbitControls is off); false keeps the page's own camera. */
    look: boolean;
    /** The view in hand while steering (`runtime.input.holdInteraction`, BRIEF Fix 7). */
    holdInteraction?: (reason: string) => () => void;
    /** The clock (ms). */
    now?: () => number;
    /** Stop pressed, or Esc. */
    onStop?: () => void;
    /** PC-FEEL (owner 2026-12-04, "merge them"): the steered animal's own bars (its selection box's), drawn first on the HUD. */
    bars?: () => import("@/lib/ark-animal-status").ArkStatusBars | null;
    /** BAR FEEDBACK (12-05): the HUD's bars changed (a meal eaten, a rest): a tag over the steered animal (`bar-tags.ts`). */
    onBarTags?: (tags: import("@/lib/ark-bar-feedback").ArkBarTag[]) => void;
};

/**
 * Resume14 item 5c: in its moment, its stance (`dung.ts` momentPose: a squat, a leg lifted, a cat's spray, the standing
 * stretch) on the pose drawn, eased in and out; otherwise the pose as it is.
 */
function momentStance<P extends {pitch?: number; roll?: number; yaw: number; x: number; z: number; moving: boolean} | null>(p: P, driver: ControlDriver, slug: string | undefined): P {
    const m = driver.momentNow?.();
    const a = driver.abilities();
    if (!p || !m || !a || !slug || p.moving) return p;
    const nowMs = (driver as {net?: {serverNow: () => number}}).net?.serverNow?.() ?? Date.now();
    const stance = heldStance(m.kind, nowMs / 1000 - m.start, m.until - m.start, slug, driver.animalId, a.D);
    return stance ? {...p, pitch: (p.pitch ?? 0) + stance.pitch, roll: (p.roll ?? 0) + stance.roll} : p;
}

/** One session's input, view, camera, HUD and puppet over a driver. */
export class PlayerControl {
    readonly input: ControlInputs;
    readonly view = new ChaseView();
    /** The body's turns over a ceiling's edge the view has turned with (`ControlPose.turnOvers`). */
    private turnOvers = 0;
    private hudView: ControlHud | null = null;
    private frame: DriverFrame | null = null;
    private cameraPose: CameraPose | null = null;
    private release: (() => void) | null;
    private line: {text: string; until: number} | null = null;
    private hudAt = -Infinity;
    private readonly barWatch = new ArkBarWatch();
    private readonly now: () => number;
    private stopped = false;
    readonly puppet: ControlPuppet;

    constructor(readonly driver: ControlDriver, private readonly o: PlayerControlOptions) {
        this.now = o.now ?? (() => performance.now());
        this.input = new ControlInputs(o.targets, {view: o.look ? this.view : null, onAction: (action) => this.act(action), onRelease: () => this.requestStop()});
        this.release = o.holdInteraction ? o.holdInteraction("control") : null;
        if (o.hudHost) {
            this.hudView = new ControlHud(o.hudHost, {
                kind: driver.kind,
                name: o.name,
                slug: o.slug,
                touch: o.touch,
                onStop: () => this.requestStop(),
                onAction: (index) => this.act({kind: "button", index}),
                onButton: (button, down) => (down ? this.input.press(button) : button === "takeoff" || button === "land" || button === "dig" || button === "climb" || button === "jump" ? undefined : this.input.releaseButton(button)),
                onStick: (tilt) => this.input.setStick(tilt)
            });
        }
        // (PC-FEEL steering item 2: in the live autopilot's rush, prey near scatter from it, as in practice.)
        const body = puppetOf(driver.animalId, () => this.frame?.pose ?? null, () => this.frame?.clips ?? null);
        // (PC-FEEL movement 13: a bat held still on a branch hangs under it by its feet, head down: `bat-hang.ts`.)
        const turn = new HangTurn();
        const seed = hangSeed(driver.animalId);
        const at = (): ReturnType<ControlPuppet["at"]> => {
            const p = momentStance(body.at(), driver, o.slug);
            const a = driver.abilities();
            if (!p || !a || !o.slug || !hangsWhereItLands(o.slug, a.canFly)) return p;
            const pose = this.frame?.pose;
            const nowS = performance.now() / 1000;
            return hangFromBranch(p, turn.step(pose?.mode === "climb" && pose.clip === "hang", nowS), Math.max(a.D, 0.03), nowS, seed);
        };
        this.puppet = {...body, at, chasing: () => Boolean((driver as {chasing?: boolean}).chasing)};
        if (o.touch) this.view.pitch = REST_PITCH.phone;
        void import("@/ark-scene/live/power-moments").then((module) => {
            this.powers = module;
        }).catch(() => undefined);
    }

    private requestStop(): void {
        this.o.onStop?.();
        this.stop();
    }

    act(action: ControlAction): void {
        if (this.stopped) return;
        const button = action.kind === "button" ? this.driver.buttons[action.index] : undefined;
        if (this.driver.kind === "practice" && button && button.kind !== "behaviour") this.say(`${HUD_WORDS.actions[button.kind]}: ${HUD_WORDS.sharedOnly}`);
        this.driver.act(action, this.now());
        // POWERS IN THE ARK: its own behaviour that is its kind's Power (a refusal's line, heard after, takes its place).
        if (button?.kind === "behaviour") this.powerMoment(button.behaviour.source === "defence" ? `defence:${button.behaviour.id}` : `recipe:${button.behaviour.id}`);
        else if (button?.kind === "court" && this.driver.kind !== "practice") this.powerMoment("court");
    }

    /**
     * POWERS IN THE ARK (coordinator 70, 12-05): "Power moment: <its Power>" on the HUD when the player does the behaviour
     * its kind's Power is matched to (`power-moments.ts`, loaded with the control, never in /ark's first JavaScript).
     */
    private powers: typeof import("@/ark-scene/live/power-moments") | null = null;
    private powerMoment(trigger: import("@/ark-scene/live/power-moments").ArkPowerTrigger, after?: string): void {
        const text = this.powers?.powerMomentOf(this.o.slug, trigger, {powerMoment: HUD_WORDS.powerMoment}) ?? null;
        if (text) this.say(after ? `${after} · ${text}` : text);
    }

    /** A line on the HUD for a few seconds (an answer, a refusal). */
    say(text: string, seconds = 3): void {
        this.line = {text, until: this.now() + seconds * 1000};
    }

    /** A live event the page passes back (the driver's `emit`): the HUD's line for the actor's answers. */
    heard(event: ControlEvent): void {
        if (event.kind === "outcome" && event.mine) {
            const line = LiveDriver.outcomeText(event.act, event.nest === true);
            this.say(line);
            // (A catch by a kind whose Power is its hunt: its Power moment, after the catch's own line.)
            if (event.act.kind === "hunt" && event.act.result === "caught" && event.nest !== true) this.powerMoment("hunt", line);
        }
        // (CHALLENGE: another player's male challenged this one: its result, from this side.)
        else if (event.kind === "outcome" && event.act.kind === "challenge" && event.act.preyId === this.driver.animalId) this.say(outcomeLine({kind: "challenge", result: event.act.result as ChallengeResult, mine: false}));
        // (BITE: another player's mosquito bit this one: harmless, said.)
        else if (event.kind === "outcome" && event.act.kind === "bite" && event.act.preyId === this.driver.animalId) this.say(HUD_WORDS.bite.bitten);
        // (SWAT: another player swatted at this mosquito: hit (she dies at the step) or missed.)
        else if (event.kind === "outcome" && event.act.kind === "swat" && event.act.preyId === this.driver.animalId) this.say(event.act.result === "swatted" ? HUD_WORDS.swat.swattedYou : HUD_WORDS.swat.missedYou);
        else if (event.kind === "refused" || event.kind === "void") this.say(event.line);
        // PC-FEEL item 4: a hunter has locked on to this player's animal: its escape is theirs to run (contact broken in
        // the hold, or outrun on its lead, speed and stamina: ARK-FOOD's escape odds).
        else if (event.kind === "hunted") this.say(event.swat ? HUD_WORDS.swat.flyOff : HUD_WORDS.hunted);
        // (D8 STAGE 2: a free-living predator coming for it, then how that ended: caught or spared ends control, said by its release.)
        else if (event.kind === "npc-threat") this.say(event.name ? HUD_WORDS.prompts.threat(event.name) : HUD_WORDS.hunted);
        else if (event.kind === "npc-end" && event.end !== "caught" && event.end !== "spared") this.say(event.end === "wounded" ? HUD_WORDS.npc.wounded : HUD_WORDS.npc.escaped);
        else if (event.kind === "line") this.say(event.line);
    }

    /** One frame (`dt` s): the input, the driver, the view and the camera. The camera pose is the scene's to apply. */
    step(dt: number): {frame: DriverFrame | null; camera: CameraPose | null} {
        if (this.stopped) return {frame: null, camera: null};
        const now = this.now();
        const input = this.input.sample(this.view.yaw, dt);
        const frame = this.driver.step(input, dt, now);
        this.frame = frame;
        const a = this.driver.abilities();
        if (frame && a) {
            // (PC-FEEL #10: over a room ceiling's edge its body turns over; the view turns over with it, so the stick held
            // as it was goes on the way it was going.)
            const overs = frame.pose.turnOvers ?? 0;
            if (overs !== this.turnOvers) {
                if ((overs - this.turnOvers) % 2 !== 0) this.view.yaw = Math.atan2(-Math.sin(this.view.yaw), -Math.cos(this.view.yaw));
                this.turnOvers = overs;
            }
            this.view.follow(frame.pose.yaw, frame.pose.moving, dt, now / 1000, this.o.touch ? REST_PITCH.phone : REST_PITCH.desktop);
            const chase = {phone: this.o.touch, ...this.o.chase?.()};
            this.view.ease(chaseDistance(a.D, frame.pose.mode, chase), dt);
            const wanted = thirdPerson(frame.pose, a, this.view, this.o.camera);
            this.cameraPose = easeCamera(this.cameraPose, wanted, dt);
        }
        if (this.hudView && now - this.hudAt > 250) {
            this.hudAt = now;
            const line = this.driver.momentNow?.() ? HUD_WORDS.moment : this.line && this.line.until > now ? this.line.text : null;
            const blocked = frame?.pose.blocked ? HUD_WORDS.blocked[frame.pose.blocked] : (this.driver.hurdleWord?.() ?? null);
            // (PC-FEEL resume12: one prompt, and the button it points to glows.)
            const prompt = frame ? (this.driver.prompt?.() ?? null) : null;
            const actions = this.driver.actions().map((action) => (prompt?.glow && action.id === prompt.glow && action.enabled ? {...action, glow: true} : action));
            const bars = withFed(this.o.bars?.() ?? null, this.driver.fed?.() ?? null, this.driver.energy?.() ?? null);
            const changes = this.o.onBarTags ? this.barWatch.sample(bars, now / 1000) : [];
            if (changes.length) this.o.onBarTags?.(changes);
            this.hudView.update({stamina: frame?.stamina ?? 1, habitat: frame?.habitat ?? 1, bars, notice: blocked, line, buttons: frame && a ? hudButtons(a, frame.pose.mode, jumpOf(a) !== null) : [], actions, left: this.driver.limits?.() ?? null, goal: goalLine(actions), prompt});
        }
        return {frame, camera: this.cameraPose};
    }

    /** The camera's heading (the input steers relative to it). */
    cameraYaw(): number {
        return this.view.yaw;
    }

    hold(on: boolean): void {
        this.driver.hold(on);
    }

    reseed(at: {x: number; z: number; yaw: number}): void {
        this.driver.reseed(at);
    }

    stopping(): boolean {
        return this.stopped;
    }

    /** Ends the session: the driver lets go (live: with the page's reason), the input and the HUD go, the view in hand is let go. */
    stop(reason?: PageReleaseReason): void {
        if (this.stopped) return;
        this.stopped = true;
        this.driver.stop(reason);
        this.input.dispose();
        this.hudView?.dispose();
        this.hudView = null;
        const release = this.release;
        this.release = null;
        release?.();
    }

    dispose(): void {
        this.stop();
    }
}
