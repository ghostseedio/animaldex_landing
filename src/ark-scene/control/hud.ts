/**
 * The HUD while steering, practice's and live's alike (lane PC-SCENE-MODULES; design §4.9): the label, Stop, the
 * meters, a notice, the line for an act's answer, the buttons and (on a touch screen) the stick. Plain DOM in the Ark's
 * glass (`ARK_GLASS`, `ark-world-tools.tsx`), so the page and the apps' embed show the same.
 *
 * - **No outcome before the engine's** (rule book §1.4): a strike shows nothing of its own; the line says what the
 *   engine decided only when its `outcome` comes (`outcomeLine`). There is no "Caught!" on contact.
 * - **Words**: English here (`HUD_WORDS`); they move into the Ark's 45 locale bundles before control goes public
 *   (contract §8, decision 541).
 * - **The buttons** follow the body plan and where it is (`hudButtons`): Run; Up and Down in the water (and for a
 *   flyer aloft); Fly and Land for a flyer; Dig for a digger (a climber climbs by walking into a tree: no button). Then the kind's own buttons
 *   (decision 550: `buttonsOf`, practice's panel's list, labelled with the data's own words by `buttonLabel`), greyed
 *   with why when they can't be used (practice: Hunt and Court "shared mode only"). Never a fixed Share / Show food /
 *   Back off row.
 */

import {isSeahorse} from "@/ark-control/seahorse";
import type {Abilities} from "@/ark-control/species";
import type {ChallengeResult, HuntResult, Mode, NoticeKey, RefusalCode, VoidReason} from "@/ark-control/protocol";
import type {MoverState} from "@/ark-control/movement";
import type {KindButton} from "@/ark-control/behaviours";
import {keyForButton, STICK_RADIUS_PX, stickTilt, type HeldButton, type PressButton, type Tilt} from "@/ark-scene/control/input";
import {ARK_BAR_COLOUR, ARK_BAR_UNKNOWN, arkBarIconSvg, arkBarRows, type ArkBarKey} from "@/ark-scene/bar-set";
import type {ArkStatusBars} from "@/lib/ark-animal-status";
import {arkRelationLinesOn, arkSetRelationLinesOn} from "@/lib/ark-relation-lines-pref";
import {holdLiveLog, stackClearTop, tuckUnderRow} from "@/ark-scene/control/steer-chrome";

/** The Ark's glass (`ark-world-tools.tsx` ARK_GLASS: the same classes; a test keeps them in step). */
export const HUD_GLASS = "ark-glass border border-white/[0.14] text-[#fffcf4]";

export const HUD_WORDS = {
    practice: "Practice: nothing here affects the shared Ark",
    live: "Exploring",
    stop: "Stop",
    stamina: "Stamina",
    habitat: "Habitat",
    sharedOnly: "shared mode only",
    keysHint: "WASD or arrows to move · Shift to run · Space on land: fly or jump, by its kind · E/Space up, Q/C down · 1-6 its buttons · drag to look round · Esc to stop",
    /** SEAHORSE (owner 12-05): its own keys: slow upright swimming, its swim bladder, its tail's hold (`seahorse-hold.ts`). */
    keysHintSeahorse: "WASD or arrows to swim, upright and slow · Shift for a short dash · E/Space rise, Q/C sink, by its swim bladder · F: hold on with its tail · 1-6 its buttons · drag to look round · Esc to stop",
    /** The two buttons that are not a behaviour (a behaviour's word is its data's own: `buttonLabel`). */
    actions: {hunt: "Hunt", court: "Court", eggs: "Eat eggs", challenge: "Challenge", bite: "Bite"} satisfies Record<Exclude<KindButton["kind"], "behaviour">, string>,
    buttons: {run: "Run", up: "Up", down: "Down", fly: "Flap", dive: "Dive", takeoff: "Fly", land: "Land", dig: "Dig", climb: "Climb", jump: "Jump"} satisfies Record<HeldButton | PressButton, string>,
    blocked: {cant_swim: "It can't swim there", cant_climb: "It can't climb that", terrain: "It can't go there", steep: "Too steep", pen: "That's another pen", paddle: "Too far to paddle"} satisfies Record<NonNullable<MoverState["blocked"]>, string>,
    notices: {slow: "Your connection is slow", stumble: "It stumbles", one_way_drop: "A drop it can't climb back up", cant_climb: "It can't climb that", cant_swim: "It can't swim there", cant_fly: "It can't fly", enclosure: "That's another pen"} satisfies Record<NoticeKey, string>,
    hunt: {lost: "It lost the prey", shelter: "The prey reached shelter", spared: "It let the prey go", wounded: "The prey got away, hurt", caught: "Caught", missed: "Missed"} satisfies Record<HuntResult, string>,
    refusal: {not_due: "Not yet", cooling_down: "It needs a rest first", cap_reached: "Enough for today", not_here: "Not here", not_now: "Not just now"} satisfies Record<RefusalCode, string>,
    void: {off: "Player Control was paused, so the act didn't happen", late: "Too late: the moment passed", hunter_gone: "The hunter had gone", prey_gone: "The prey had gone", island_changed: "They were no longer on the same island", hunter_fed: "It had already eaten", too_few: "Too few of its kind are left to hunt"} satisfies Record<VoidReason, string>,
    /** Why Hunt or Court is greyed (owner: no dead button without a reason): spent (meters.ts `canStrike`), or nothing in reach. */
    greyed: {spent: "Too tired to strike: let it rest", noPrey: "Nothing it eats nearby", noPartner: "No partner within reach", noEggs: "No eggs it eats within reach", noPlaymate: "No playmate near", hungryPlay: "Too hungry to play", unsafePlay: "Not safe to play: danger near", noRival: "No rival here", notSeason: "Not the season", noFemale: "No female near", tooYoung: "Too young to challenge", noHost: "No host within reach", fed: "Fed: she digests before the next bite"},
    /** The live hunt's autopilot on: Hunt calls it off. */
    huntOn: "Hunting: press again to call it off",
    /** The one-line goal (`goalLine`). */
    goal: {hunter: "Roam as it does, hunt what it eats, and rest when its stamina runs low", explorer: "Roam its island as it does, and rest when its stamina runs low"},
    /** A controlled hunter locked on to this player's animal (the `threat` act). */
    hunted: "A hunter is on you: run to break away!",
    /** Hunt while not hungry (owner: "if their animal has no hunger it won't eat but it can still hunt"). */
    sated: "Not hungry: it can kill but won't eat",
    /** A sated hunter's kill (`ate: false`): it leaves the carcass for scavengers. */
    caughtSated: "Caught, but it isn't hungry: it leaves the carcass",
    bond: "They paired: the Ark decides at the next breeding",
    /** CHALLENGE (app DECISIONS 614): the engine's result, the actor's; and the rival's when another player steers it. */
    challenge: {won: "You won: she's watching", lost: "He was stronger: back off"} satisfies Record<ChallengeResult, string>,
    challenged: {won: "A rival beat you: back off", lost: "You held your ground"} satisfies Record<ChallengeResult, string>,
    /** BITE (app DECISIONS 639): her blood meal (the engine's); the host's player's line; a steered male, told once. */
    bite: {mine: "She took a blood meal", bitten: "Bitten by a mosquito", onlyFemales: "Only females bite"},
    /** PC-FEEL (resume12): the one prompt while steering (`LiveDriver.prompt`), highest first. Templates in
     * `PROMPT_WORDS` (the reader's language, `applySteerWords`). */
    prompts: {
        threat: (name: string) => prompt("threat", {name}),
        prey: (name: string) => prompt("prey", {name}),
        partner: (name: string) => prompt("partner", {name}),
        /** PC-FEEL (owner 12-04): his display playing, her answer to come. */
        courting: (display: string, name: string) => prompt("courting", {display: cap(display), name: name.toLowerCase()}),
        outOfSeason: (name: string) => prompt("outOfSeason", {name}),
        get rest() { return PROMPT_WORDS.rest; },
        get hungry() { return PROMPT_WORDS.hungry; },
        get eggs() { return PROMPT_WORDS.eggs; },
        get eatEggs() { return PROMPT_WORDS.eatEggs; },
        /** CHALLENGE: a rival male beside the female: hold ground (Challenge) or back off. */
        rival: (name: string) => prompt("rival", {name: name.toLowerCase()}),
        /** BITE: a host of hers in reach. */
        host: (name: string) => prompt("host", {name})
    },
    /** PC-FEEL (egg raids): the autopilot to a clutch, and a raid's outcomes. */
    nest: {going: "Going for the eggs: steer to take over", left: "Left the eggs alone", gone: "The eggs are gone", ate: "Ate the eggs", destroyed: "Took the eggs, but isn't hungry: it leaves them", drove: "The parent drove it off", stuck: "Can't reach the eggs from here"},
    /** PC-FEEL (resume12): the first-session card, once per kind. */
    steps: {
        title: "How to play",
        food: "Follow the blue line to food",
        danger: "Red line: danger, keep away",
        partner: "Yellow line: a partner. Court it to breed",
        rest: "When stamina runs low, stop and it rests",
        ok: "Got it"
    },
    /** PC-FEEL (resume12): the relation lines' switch on the HUD (the page's own "Lines" switch, the same choice). */
    lines: "Lines",
    made: "Done",
    /** Resume14 item 5c: held for its dung, urine or mark moment (`ark-control/moments.ts`). */
    moment: "Stopping for a moment",
    /** POWERS IN THE ARK (`power-moments.ts`): its button or hunt is the behaviour its kind's Power is matched to. */
    powerMoment: "Power moment: {power}",
    /** The touch stick's accessible name. */
    stick: "Steering stick"
} as const;

/** The prompts' English templates (`ark.steer.prompts`): `{name}` a kind's name, `{display}` a courtship display's. */
const PROMPT_WORDS: Record<"threat" | "prey" | "partner" | "courting" | "outOfSeason" | "rest" | "hungry" | "eggs" | "eatEggs" | "rival" | "host", string> = {
    threat: "A {name} is near: get away",
    prey: "{name} in reach: press Hunt",
    partner: "{name} nearby: press Court",
    courting: "{display} to the {name}",
    outOfSeason: "{name} nearby, not in season",
    rest: "Stamina low: stop and let it rest",
    hungry: "Hungry: follow the blue line to food",
    eggs: "Eggs nearby: press Hunt",
    eatEggs: "Eggs nearby: press Eat eggs",
    rival: "A rival {name} squares up: Hold ground (Challenge) or Back off",
    host: "{name} in reach: press Bite"
};

function prompt(key: keyof typeof PROMPT_WORDS, values: Record<string, string>): string {
    return cap(PROMPT_WORDS[key].replace(/\{(\w+)\}/g, (whole, name: string) => values[name] ?? whole));
}

type WordTree = {[key: string]: string | WordTree};

/** Copies `local`'s strings over `into`'s, key by key, where both have a string (a missing or empty one keeps English). */
function overlay(into: WordTree, local: unknown): void {
    if (!local || typeof local !== "object") return;
    for (const [key, value] of Object.entries(local as Record<string, unknown>)) {
        const here = into[key];
        if (typeof here === "string" && typeof value === "string" && value.trim()) into[key] = value;
        else if (here && typeof here === "object" && !Array.isArray(here)) overlay(here, value);
    }
}

/**
 * The reader's language for the steering HUD (`ark.steer`, English key by key where it lacks one): its words, the
 * prompts' templates and the senses' titles. Called by the page (`ArkSceneHandle.setSteerWords`) before steering.
 */
export function applySteerWords(steer: unknown): void {
    if (!steer || typeof steer !== "object") return;
    const local = steer as Record<string, unknown>;
    const {prompts, senses, ...rest} = local;
    overlay(HUD_WORDS as unknown as WordTree, rest);
    overlay(PROMPT_WORDS, prompts);
    if (senses && typeof senses === "object") {
        for (const [key, value] of Object.entries(senses as Record<string, unknown>)) {
            const icon = SENSE_ICON[key as keyof typeof SENSE_ICON];
            if (icon && typeof value === "string" && value.trim()) icon.title = value;
        }
    }
}

/** The line for an act's answer (an outcome, a refusal or a void), from the engine's words only. */
export function outcomeLine(answer: {kind: "hunt"; result: HuntResult} | {kind: "bond"} | {kind: "move"} | {kind: "challenge"; result: ChallengeResult; mine: boolean} | {kind: "refusal"; code: RefusalCode} | {kind: "void"; reason: VoidReason}): string {
    switch (answer.kind) {
        case "challenge":
            return answer.mine ? HUD_WORDS.challenge[answer.result] : HUD_WORDS.challenged[answer.result];
        case "hunt":
            return HUD_WORDS.hunt[answer.result];
        case "bond":
            return HUD_WORDS.bond;
        case "move":
            return HUD_WORDS.made;
        case "refusal":
            return HUD_WORDS.refusal[answer.code];
        case "void":
            return HUD_WORDS.void[answer.reason];
    }
}

export type HudButton = {id: HeldButton | PressButton; held: boolean; /** Its own word where its kind names it (a seahorse's F: "Hold on"). */ label?: string};

/** The body plan's buttons where it is now (touch only: a desktop has keys). */
export function hudButtons(a: Pick<Abilities, "canFly" | "canBurrow"> & {upright?: unknown}, mode: Mode, jumps = false): HudButton[] {
    const out: HudButton[] = [];
    if (mode !== "air") out.push({id: "run", held: true});
    if (mode === "swim" || mode === "paddle" || mode === "air" || mode === "climb") {
        out.push({id: "up", held: true}, {id: "down", held: true});
    }
    if (a.canFly) out.push(mode === "air" ? {id: "land", held: false} : {id: "takeoff", held: false});
    // (PC-FEEL item 5: one that jumps and does not fly, on its feet: Jump, `jump.ts` landSpace. No button for one that can't.)
    if (jumps && !a.canFly && mode === "ground") out.push({id: "jump", held: false});
    if (a.canBurrow && (mode === "ground" || mode === "burrow")) out.push({id: "dig", held: false});
    // (SEAHORSE, owner 12-05: in the water its F, its tail round the nearest stem: `seahorse-hold.ts`.)
    if (a.upright && mode === "swim") out.push({id: "climb", held: false, label: "Hold on"});
    // (No Climb: a climber walks into a tree and up it, and back down and off it, with the stick alone (owner 12-03); a
    // button that did only that was a dead one. The F key stays: a bird's way onto a branch, `perch-steer.ts`.)
    return out;
}

/** A button's word: the behaviour's own name from its kind's data, or Hunt or Court (practice panel's `buttonLabel`). */
export function buttonLabel(b: KindButton): string {
    return b.kind === "behaviour" ? b.behaviour.label : HUD_WORDS.actions[b.kind];
}

/** One of the kind's buttons (its place in `buttonsOf`), with its word: usable, or greyed with why. */
export type ActionState = {index: number; id: string; label: string; enabled: boolean; why: string | null; /** PC-FEEL (resume12): the prompt points to it. */ glow?: boolean};

/** PC-FEEL (resume12): the one prompt the HUD shows while steering; `glow` the button it points to. */
export type SteerPrompt = {tone: "danger" | "hunt" | "court" | "info"; text: string; glow: "hunt" | "court" | "eggs" | "challenge" | "bite" | null; /** SENSES (owner 12-04): the sense that found what it names: an icon before it. */ sense?: "sight" | "smell" | "hearing" | "trail" | null};

/**
 * SENSES: each sense's icon (14 px, the text's colour), the relation lines' own shapes (`relation-lines.ts` drawSense):
 * an eye, three wisps, sound waves, a line of prints. Its title says it in words.
 */
export const SENSE_ICON: Record<NonNullable<SteerPrompt["sense"]>, {svg: string; title: string}> = {
    sight: {title: "Seen", svg: '<path d="M2 8 Q8 2.5 14 8 Q8 13.5 2 8 Z" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="8" cy="8" r="2" fill="currentColor"/>'},
    smell: {title: "Smelt", svg: '<path d="M4 14 Q2 11 4 8 Q6 5 4 2 M8 14 Q6 11 8 8 Q10 5 8 2 M12 14 Q10 11 12 8 Q14 5 12 2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>'},
    hearing: {title: "Heard", svg: '<circle cx="4" cy="8" r="1.6" fill="currentColor"/><path d="M7.5 4.5 A5 5 0 0 1 7.5 11.5 M10.5 2.5 A8 8 0 0 1 10.5 13.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>'},
    trail: {title: "On its trail", svg: '<circle cx="3.5" cy="12" r="1.7" fill="currentColor"/><circle cx="8" cy="8" r="1.7" fill="currentColor"/><circle cx="12.5" cy="4" r="1.7" fill="currentColor"/>'}
};

function cap(name: string): string {
    return name ? name[0].toUpperCase() + name.slice(1) : name;
}

/** PC-FEEL (resume12): the first-session card's three steps, from what its kind can do (its buttons). */
export function steerSteps(actions: readonly Pick<ActionState, "id">[]): string[] {
    const hunts = actions.some((a) => a.id === "hunt");
    const courts = actions.some((a) => a.id === "court");
    const steps: string[] = [];
    if (hunts) steps.push(HUD_WORDS.steps.food);
    steps.push(HUD_WORDS.steps.danger);
    if (courts) steps.push(HUD_WORDS.steps.partner);
    if (steps.length < 3) steps.push(HUD_WORDS.steps.rest);
    return steps.slice(0, 3);
}

/** The prompt's colour by tone: the relation lines' own (`ARK_RELATION_STYLE`: predator, prey, partner; a test keeps them in step). */
export const PROMPT_COLOUR: Record<SteerPrompt["tone"], string> = {danger: "#ff7a45", hunt: "#56b4e9", court: "#f0e442", info: "rgba(255, 255, 255, 0.14)"};

/** The steps card's mark in this browser: shown once per kind. */
export const STEER_STEPS_KEY = "ark-steer-steps:";

/** Whether the steps card is this kind's first in this browser (marked as shown when it is): live's and practice's one mark. */
export function firstSteps(slug: string): boolean {
    try {
        const key = STEER_STEPS_KEY + slug;
        if (window.localStorage.getItem(key)) return false;
        window.localStorage.setItem(key, "1");
        return true;
    } catch {
        return false;
    }
}

/** A button's stable id: the behaviour's id, or `hunt` / `court`. */
export function buttonId(b: KindButton): string {
    return b.kind === "behaviour" ? b.behaviour.id : b.kind;
}

export type HudOptions = {
    /** Practice (decision 534) or a live session. */
    kind: "practice" | "live";
    name: string;
    /** PC-FEEL (resume12): its kind, for the steps card (live only; absent: none). */
    slug?: string;
    touch: boolean;
    onStop: () => void;
    /** A button by its place in the kind's list. */
    onAction: (index: number) => void;
    onButton: (button: HeldButton | PressButton, down: boolean) => void;
    onStick: (tilt: Tilt | null) => void;
};

export type HudState = {
    stamina: number;
    habitat: number;
    /** PC-FEEL (owner 2026-12-04, "merge them"): the steered animal's own bars, as its selection box shows them (null: none known). */
    bars?: ArkStatusBars | null;
    notice: string | null;
    /** The last answer's line, until it fades. */
    line: string | null;
    buttons: HudButton[];
    actions: ActionState[];
    /** PC-FEEL item 5: the session's time left and today's (s), from the server (live); null: practice or not yet known. */
    left?: {sessionLeft: number; dayLeft: number} | null;
    /** PC-FEEL item 5: what to do, in one line (`goalLine`). */
    goal?: string | null;
    /** PC-FEEL (resume12): what to do now (`LiveDriver.prompt`). */
    prompt?: SteerPrompt | null;
};

/** A time left as a player reads it: "18 min", "1 min 05 s" under two minutes, "0 s". */
export function timeLeftWords(s: number): string {
    const t = Math.max(0, Math.floor(s));
    if (t >= 120) return `${Math.floor(t / 60)} min`;
    if (t >= 60) return `1 min ${String(t - 60).padStart(2, "0")} s`;
    return `${t} s`;
}

/** The session's line: "18 min left · 52 min today" (the shorter of the two ends it). */
export function limitsLine(left: {sessionLeft: number; dayLeft: number}): string {
    return left.dayLeft < left.sessionLeft ? `${timeLeftWords(left.dayLeft)} left today` : `${timeLeftWords(left.sessionLeft)} left · ${timeLeftWords(left.dayLeft)} today`;
}

/**
 * PC-FEEL item 5 (owner: "ready for the public"): the one-line goal a first-time player meets, from what its kind can
 * do here (a hunter: hunt what it eats), always with the stamina it runs on.
 */
export function goalLine(actions: readonly ActionState[]): string {
    return actions.some((a) => a.id === "hunt") ? HUD_WORDS.goal.hunter : HUD_WORDS.goal.explorer;
}

const BTN = "pointer-events-auto rounded-full px-3 py-2 text-[13px] font-semibold backdrop-blur-md transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white";

/** The HUD's DOM, mounted over the scene (`data-ark-control-ui`: the input takes no drag from it). */
export class ControlHud {
    readonly root: HTMLDivElement;
    /** The one bar set (`bar-set.ts`): its rows by key, built as they first have data. */
    private readonly barBox: HTMLDivElement;
    private readonly barRows = new Map<ArkBarKey, {row: HTMLSpanElement; fill: HTMLSpanElement}>();
    private barKeys = "";
    private readonly notice: HTMLSpanElement;
    private readonly goal: HTMLSpanElement;
    private readonly left: HTMLSpanElement;
    private readonly line: HTMLParagraphElement;
    private readonly prompt: HTMLParagraphElement;
    private stepsDone = false;
    /** Its top row (its label, Stop, Lines): what of the page's toolbar is under it is put away (`steer-chrome.ts`). */
    private topRow: HTMLElement | null = null;
    private readonly buttons: HTMLDivElement;
    private readonly knob: HTMLSpanElement | null;
    private shown = "";
    private panel: HTMLDivElement | null = null;
    private stackAt = 0;

    constructor(host: HTMLElement, private readonly o: HudOptions) {
        const doc = host.ownerDocument;
        const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) => {
            const node = doc.createElement(tag);
            node.className = className;
            if (text !== undefined) node.textContent = text;
            return node;
        };
        this.root = el("div", "pointer-events-none absolute inset-0 z-30 select-none");
        this.root.dataset.arkControlUi = "";
        const top = el("div", "absolute inset-x-0 top-3 flex flex-col items-center gap-1.5 px-16");
        const row = el("div", "flex items-center gap-2");
        this.topRow = row;
        row.append(el("p", o.kind === "practice" ? "rounded-full bg-amber-300/95 px-3 py-1.5 text-center text-[12px] font-bold text-black shadow" : `${HUD_GLASS} rounded-full px-3 py-1.5 text-center text-[12px] font-bold`, o.kind === "practice" ? HUD_WORDS.practice : `${HUD_WORDS.live} · ${o.name}`));
        const stop = el("button", `${BTN} ${HUD_GLASS}`, HUD_WORDS.stop);
        stop.type = "button";
        stop.setAttribute("aria-label", HUD_WORDS.stop);
        stop.addEventListener("click", () => o.onStop());
        row.append(stop);
        // (PC-FEEL resume12: the lines while steering, on by default; the same choice as the world's "Lines" switch.)
        if (o.kind === "live") {
            const lines = el("button", `${BTN} ${HUD_GLASS}`, HUD_WORDS.lines);
            lines.type = "button";
            lines.dataset.arkLines = "";
            const show = (on: boolean) => {
                lines.setAttribute("aria-pressed", on ? "true" : "false");
                lines.classList.toggle("opacity-60", !on);
            };
            show(arkRelationLinesOn());
            lines.addEventListener("click", () => {
                const on = !arkRelationLinesOn();
                arkSetRelationLinesOn(on);
                show(on);
            });
            row.append(lines);
        }
        top.append(row);
        if (!o.touch) top.append(el("p", "max-w-[34rem] rounded-lg bg-black/45 px-2.5 py-1 text-center text-[12px] text-white/90", isSeahorse(o.slug) ? HUD_WORDS.keysHintSeahorse : HUD_WORDS.keysHint));
        this.line = el("p", `${HUD_GLASS} hidden rounded-full px-3 py-1.5 text-center text-[13px] font-semibold`);
        this.line.setAttribute("aria-live", "polite");
        top.append(this.line);
        // (PC-FEEL resume12: the prompt, one at a time; its tone's colour, the relation lines' own.)
        this.prompt = el("p", `${HUD_GLASS} hidden rounded-full px-3 py-1.5 text-center text-[13px] font-semibold`);
        this.prompt.dataset.arkPrompt = "";
        this.prompt.setAttribute("aria-live", "polite");
        top.append(this.prompt);
        this.root.append(top);
        const panel = el("div", `${HUD_GLASS} absolute left-3 top-28 flex flex-col gap-1.5 rounded-xl px-3 py-2 text-[12px]`);
        panel.append(el("span", "font-semibold", o.name));
        // (PC-FEEL item 5: what to do, in one line; then, under the bars, the time it has.)
        this.goal = el("span", "hidden max-w-[15rem] text-[11px] leading-snug text-white/80");
        this.goal.dataset.arkGoal = "";
        panel.append(this.goal);
        // (PC-FEEL: the one bar set, the selection box's rows and the steering two after them: `bar-set.ts`.)
        this.barBox = el("div", "flex flex-col gap-1");
        this.barBox.dataset.arkBars = "";
        panel.append(this.barBox);
        this.left = el("span", "hidden text-[11px] text-white/80");
        this.left.dataset.arkLeft = "";
        panel.append(this.left);
        this.notice = el("span", "hidden text-amber-200");
        panel.append(this.notice);
        this.root.append(panel);
        this.panel = panel;
        this.buttons = el("div", `absolute right-3 flex max-w-[70%] flex-wrap justify-end gap-2 ${o.touch ? "bottom-40" : "bottom-[min(calc(1rem+var(--ark-card-h,0px)),45%)]"}`);
        this.root.append(this.buttons);
        this.knob = null;
        if (o.touch) {
            const pad = el("div", "pointer-events-auto absolute bottom-4 right-4 h-32 w-32 touch-none rounded-full border-2 border-white/40 bg-black/30 backdrop-blur-sm");
            pad.setAttribute("aria-label", HUD_WORDS.stick);
            const knob = el("span", "absolute left-1/2 top-1/2 h-14 w-14 rounded-full bg-white/80 shadow");
            knob.style.transform = "translate(-50%, -50%)";
            pad.append(knob);
            this.knob = knob;
            let from: {id: number; x: number; y: number} | null = null;
            const show = (dx: number, dy: number) => {
                const t = stickTilt(dx, dy);
                knob.style.transform = `translate(calc(-50% + ${t.x * STICK_RADIUS_PX}px), calc(-50% + ${-t.y * STICK_RADIUS_PX}px))`;
                o.onStick(t);
            };
            pad.addEventListener("pointerdown", (e) => {
                from = {id: e.pointerId, x: e.clientX, y: e.clientY};
                pad.setPointerCapture?.(e.pointerId);
                show(0, 0);
            });
            pad.addEventListener("pointermove", (e) => {
                if (from && from.id === e.pointerId) show(e.clientX - from.x, e.clientY - from.y);
            });
            const up = (e: PointerEvent) => {
                if (!from || from.id !== e.pointerId) return;
                from = null;
                knob.style.transform = "translate(-50%, -50%)";
                o.onStick(null);
            };
            pad.addEventListener("pointerup", up);
            pad.addEventListener("pointercancel", up);
            this.root.append(pad);
        }
        host.append(this.root);
        holdLiveLog(host.ownerDocument, this, true);
    }

    /** The bars: the animal's own (as its selection box), then stamina and habitat; rows rebuilt only when the set changes. */
    private drawBars(s: HudState): void {
        const rows = arkBarRows(s.bars ?? null, {stamina: s.stamina, habitat: s.habitat});
        const keys = rows.map((r) => `${r.key}${r.value === null ? "?" : ""}`).join(",");
        if (keys !== this.barKeys) {
            this.barKeys = keys;
            this.barBox.replaceChildren();
            this.barRows.clear();
            const doc = this.barBox.ownerDocument;
            for (const r of rows) {
                const row = doc.createElement("span");
                row.className = "flex items-center gap-2";
                row.title = r.hint;
                row.dataset.arkBar = r.key;
                const icon = doc.createElement("span");
                icon.className = "inline-flex shrink-0 text-white/85";
                icon.innerHTML = arkBarIconSvg(r.key, 12);
                const label = doc.createElement("span");
                label.className = "w-16 shrink-0 text-white/85";
                label.textContent = r.label;
                const track = doc.createElement("span");
                track.className = "relative h-1.5 w-20 overflow-hidden rounded-full bg-white/20";
                const fill = doc.createElement("span");
                fill.className = "absolute inset-y-0 left-0 rounded-full";
                track.append(fill);
                // No data for it: "not known" in place of the track, why in the row's hint (never an empty gap).
                const unknown = doc.createElement("span");
                unknown.className = "w-20 text-white/60 italic";
                unknown.textContent = ARK_BAR_UNKNOWN;
                track.hidden = r.value === null;
                unknown.hidden = r.value !== null;
                row.append(icon, label, track, unknown);
                this.barBox.append(row);
                this.barRows.set(r.key, {row, fill});
            }
        }
        for (const r of rows) {
            const at = this.barRows.get(r.key);
            if (!at) continue;
            if (r.value === null) continue;
            at.fill.style.width = `${Math.round(Math.max(r.value, 0.04) * 100)}%`;
            at.fill.style.background = ARK_BAR_COLOUR[r.tone];
        }
    }

    /**
     * PC-FEEL (resume12): the first-session card, three short steps from what its kind can do, once per kind in this
     * browser (marked when shown); "Got it" or Stop dismisses it. Practice shows its own from the same mark (`firstSteps`).
     */
    private showSteps(actions: readonly ActionState[]): void {
        this.stepsDone = true;
        const slug = this.o.slug;
        if (this.o.kind !== "live" || !slug) return;
        if (!firstSteps(slug)) return;
        const doc = this.root.ownerDocument;
        const card = doc.createElement("div");
        // (PC-FEEL, the owner: a drag or a wheel over the card is the camera's, never swallowed: only its button takes the pointer.)
        card.className = `${HUD_GLASS} pointer-events-none absolute left-1/2 top-1/3 flex w-[17rem] -translate-x-1/2 flex-col gap-2 rounded-panel px-4 py-3 text-[13px]`;
        card.dataset.arkSteps = "";
        card.setAttribute("role", "dialog");
        card.setAttribute("aria-label", HUD_WORDS.steps.title);
        const title = doc.createElement("p");
        title.className = "font-bold";
        title.textContent = HUD_WORDS.steps.title;
        const list = doc.createElement("ol");
        list.className = "flex list-decimal flex-col gap-1 pl-5 leading-snug";
        for (const step of steerSteps(actions)) {
            const li = doc.createElement("li");
            li.textContent = step;
            list.append(li);
        }
        const ok = doc.createElement("button");
        ok.type = "button";
        ok.className = `${BTN} pointer-events-auto self-end bg-white/90 text-black`;
        ok.textContent = HUD_WORDS.steps.ok;
        ok.addEventListener("click", () => card.remove());
        card.append(title, list, ok);
        this.root.append(card);
    }

    /** The HUD now (cheap: the buttons are rebuilt only when they change). */
    update(s: HudState): void {
        this.drawBars(s);
        this.clearStack();
        const goal = s.goal ?? "";
        if (this.goal.textContent !== goal) this.goal.textContent = goal;
        this.goal.classList.toggle("hidden", !goal);
        const left = s.left ? limitsLine(s.left) : "";
        if (this.left.textContent !== left) this.left.textContent = left;
        this.left.classList.toggle("hidden", !left);
        this.left.classList.toggle("text-amber-200", Boolean(s.left && Math.min(s.left.sessionLeft, s.left.dayLeft) < 120));
        this.notice.textContent = s.notice ?? "";
        this.notice.classList.toggle("hidden", !s.notice);
        this.line.textContent = s.line ?? "";
        this.line.classList.toggle("hidden", !s.line);
        const prompt = s.prompt?.text ?? "";
        const sense = s.prompt?.sense ?? null;
        // (SENSES: the icon of the sense that found it, before the words; its title for a screen reader.)
        if (this.prompt.textContent !== prompt || (this.prompt.dataset.sense ?? "") !== (sense ?? "")) {
            this.prompt.textContent = prompt;
            this.prompt.dataset.sense = sense ?? "";
            if (sense) {
                const icon = document.createElement("span");
                icon.className = "mr-1.5 inline-block align-[-2px]";
                icon.setAttribute("role", "img");
                icon.setAttribute("aria-label", SENSE_ICON[sense].title);
                icon.title = SENSE_ICON[sense].title;
                icon.innerHTML = `<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">${SENSE_ICON[sense].svg}</svg>`;
                this.prompt.prepend(icon);
            }
        }
        this.prompt.classList.toggle("hidden", !prompt);
        this.prompt.dataset.tone = s.prompt?.tone ?? "";
        this.prompt.style.borderColor = s.prompt ? PROMPT_COLOUR[s.prompt.tone] : "";
        this.prompt.style.boxShadow = s.prompt && s.prompt.tone !== "info" ? `0 0 0 1px ${PROMPT_COLOUR[s.prompt.tone]}` : "";
        if (!this.stepsDone && s.actions.length) this.showSteps(s.actions);
        const key = JSON.stringify([s.actions, this.o.touch ? s.buttons : []]);
        if (key === this.shown) return;
        this.shown = key;
        this.buttons.replaceChildren();
        const doc = this.root.ownerDocument;
        for (const action of s.actions) {
            const b = doc.createElement("button");
            b.type = "button";
            b.className = `${BTN} ${HUD_GLASS} ${action.enabled ? "" : "opacity-60"} ${action.glow ? "animate-pulse" : ""}`;
            if (action.glow) {
                b.dataset.arkGlow = "";
                b.style.boxShadow = `0 0 0 2px ${PROMPT_COLOUR[action.id === "court" ? "court" : "hunt"]}, 0 0 14px ${PROMPT_COLOUR[action.id === "court" ? "court" : "hunt"]}`;
            }
            b.textContent = action.label;
            // Its reason in the button, not only its tooltip (owner: no greyed button without a reason shown; touch has none).
            if (action.why) {
                const why = doc.createElement("span");
                why.className = "block text-[10px] font-normal leading-tight opacity-85";
                why.textContent = action.why;
                why.dataset.arkButtonWhy = "";
                b.append(why);
            }
            b.dataset.arkButton = action.id;
            const key = this.o.touch ? null : keyForButton(action.index);
            const title = [action.why, key ? `Key ${key}` : null].filter(Boolean).join(" · ");
            if (title) b.title = title;
            b.addEventListener("click", () => this.o.onAction(action.index));
            this.buttons.append(b);
        }
        if (!this.o.touch) return;
        for (const button of s.buttons) {
            const b = doc.createElement("button");
            b.type = "button";
            b.className = `${BTN} bg-white/25 text-white`;
            b.textContent = button.label ?? HUD_WORDS.buttons[button.id];
            if (button.held) {
                b.addEventListener("pointerdown", () => this.o.onButton(button.id, true));
                for (const type of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(type, () => this.o.onButton(button.id, false));
            } else {
                b.addEventListener("click", () => this.o.onButton(button.id, true));
            }
            this.buttons.append(b);
        }
    }

    /** The stick's knob back in the middle (control ended). */
    reset(): void {
        if (this.knob) this.knob.style.transform = "translate(-50%, -50%)";
    }

    dispose(): void {
        holdLiveLog(this.root.ownerDocument, this, false);
        tuckUnderRow(null, this, false);
        this.root.remove();
    }

    /**
     * PC-FEEL, the owner (coordinator 70, 2026-12-04): "the Clip button is half hidden behind the steering card panel at the
     * top left, and another label is covered by it". The card sits under the page's left stack (Watch, Clip, a hunt's
     * line, its notes: the Watch button's column) wherever that ends, never over it; looked at four times a second.
     */
    private clearStack(): void {
        const panel = this.panel;
        if (!panel) return;
        const now = performance.now();
        if (now - this.stackAt < 250) return;
        this.stackAt = now;
        // (The stack is the page's: found by its Watch button, nothing added to the page's own code, whose first load is at
        // its budget. The live log is put away while steering: `steer-chrome.ts`.)
        tuckUnderRow(this.topRow, this, true);
        const want = `${stackClearTop(this.root)}px`;
        if (panel.style.top !== want) panel.style.top = want;
    }
}

export {PANEL_GAP_PX, PANEL_TOP_PX, panelTop} from "@/ark-scene/control/steer-chrome";
