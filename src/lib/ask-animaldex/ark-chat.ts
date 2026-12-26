/**
 * The chat is the Ark animal, on the web's own chat (AnimalDex decision 438,
 * docs/ark/chat-is-ark.md; the apps' `generate-applied-insight` since
 * a93902d0). The four edge modules are ported verbatim beside this file
 * (`ark-chat-mention.ts`, `ark-kin-activity.ts`, `ark-chat-self.ts`,
 * `ark-step-thrive.ts`); this file is only the edge function's wiring of
 * them, in the same order, so the web's prompt gets the same Ark lines from
 * the same RPCs:
 *
 * 1. `ark_step`: on the owner's own turn that is not a hello, what a step
 *    that works does for their animals of this kind (voyage_step_thrive_facts_v1);
 * 2. `ark_self` / `ark_my_history` / `ark_card_life_ended`: in the owner's
 *    card thread, that card's own Ark animal speaking in the first person, or
 *    its kind as kin once its life there has ended (voyage_chat_self_facts_v1);
 * 3. `ark_meal`: a hello's one Ark news a day, a meal its animal ate,
 *    claimed first (voyage_chat_mention_facts_v1, voyage_claim_chat_mention_v1);
 * 4. `ark_kin`: what its kin are doing, in a hello when no meal took the day,
 *    or when the turn read says they asked about the Ark
 *    (voyage_ark_kin_facts_v1, voyage_claim_ark_kin_mention_v1).
 *
 * Every read is the service role's, and each is behind the server's own
 * switches (voyage_config `chat_mention`, `ark_kin_activity`, the capture
 * regime): off, nothing is added and the prompt is as it was. Nothing here
 * fails a turn. On the web the owner's chat is always a card's thread
 * (`capture:`), so the card's own Ark animal applies on every owner turn.
 */

import {type ArkChatMentionFacts, arkMealPromptLines, chooseArkMeal, claimArkChatMention, loadArkChatMentionFacts} from "@/lib/ask-animaldex/ark-chat-mention";
import {type ArkKinFacts, arkKinPromptLines, chooseArkKinMention, claimArkKinMention, loadArkKinEnabled, loadArkKinFacts} from "@/lib/ask-animaldex/ark-kin-activity";
import {arkSelfBondFor, type ArkSelfFacts, arkSelfMode, arkSelfPromptLines, diedRecently, loadArkSelfEnabled, loadArkSelfFacts, ownMealEventIds} from "@/lib/ask-animaldex/ark-chat-self";
import {BOND_FLAGS_OFF, type BondDiaryRow, type BondFlags, bondGuardOn, loadBondDiary, loadBondFlags} from "@/lib/ask-animaldex/ark-bond";
import {type BondProfileAdmin, type BondTone, bondTonePromptLines, loadBondTone} from "@/lib/ask-animaldex/ark-bond-profile";
import {BOND_ENGINE_OFF, type BondConfigAdmin, bondActingPromptLines, bondClientDrawsIntent, type BondIntentName, bondIntentPromptLines, bondOfferedIntents, loadBondEngineSwitches} from "@/lib/ask-animaldex/ark-bond-intent";
import {type ArkStepThriveFacts, arkStepThrivePromptLines, loadArkStepThrive} from "@/lib/ask-animaldex/ark-step-thrive";
import {bondAwakeAt} from "@/lib/ask-animaldex/ark-bond-sleep";
import {type ArkRecent, type ArkRecentAdmin, arkRecentPromptLines, loadArkRecent} from "@/lib/ask-animaldex/ark-self-recent";
import {preParseOrder} from "@/lib/ask-animaldex/animal-order-words";
import {callOrderOf, type CallOrderRead} from "@/lib/ask-animaldex/call-order-read";
import type {OrderVocabulary} from "@/lib/ask-animaldex/ark-orders/acts";
import {ordersAllowed} from "@/lib/ask-animaldex/ark-orders/gate";
import {parseRawOrder, type RawOrder} from "@/lib/ask-animaldex/ark-orders/parse";
import {trialNotOrder} from "@/lib/ask-animaldex/trial-ask";
import {bindMention, mentionOutOfReachLines, type MentionRead, type MentionTarget} from "@/lib/ask-animaldex/ark-orders/mentions";
import type {MentionReach} from "@/lib/ask-animaldex/ark-orders/reach";
import {isKindName} from "@/lib/ask-animaldex/ark-orders/resolve";
import {loadOrdersState, type OrdersState} from "@/lib/ask-animaldex/ark-orders/store";
import {animalStateOf, arkOrdersOpenPromptLines, type OrderTurn, runOrderTurn} from "@/lib/ask-animaldex/ark-orders/turn";
import {applyPlan, parsePlanChange, planOutcomeLines, survivalFactLines, type SurvivalTalk} from "@/lib/ask-animaldex/ark-orders/survival-talk";
import {type OrderOffer, orderOffers} from "@/lib/ask-animaldex/ark-orders/order-offers";
import {orderRequestId} from "@/lib/ask-animaldex/ark-orders/store";
// (the apps' lane ARK-AWARE) what the person points at on their screen, and negotiation (`ark-aware/chat.ts`, a byte-for-byte twin).
import {type AwareChatPrep, type AwareDone, awareChatAfter, awareChatAim, coaxFor} from "@/lib/ask-animaldex/ark-aware/chat";
import {awareTextsFor} from "@/lib/ask-animaldex/ark-aware-chat";
import {AWARE_TEXT_EN} from "@/lib/ask-animaldex/ark-aware/strings";
import {chipOrderOf} from "@/lib/ask-animaldex/ark-orders/chip-order";
import type {Atlas} from "@/ark-scene/positions/positions";

export type ArkChatAdmin = {
    rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{data: unknown; error: {message: string} | null}>;
};

/** What the turn read says about this turn, as far as the Ark is concerned. */
export type ArkChatRead = {ark?: true; safety: boolean; /** Orders: the read's own `order` object, when it was asked and found one. */ order?: Record<string, unknown>; /** (lane ARK-AWARE) The read's own `coax` object: the person talks a declined order round. */ coax?: Record<string, unknown>; /** Survival world: the read's own `plan` object. */ plan?: Record<string, unknown>; /** The read's depth (an order-only turn is a light one). */ depth?: "light" | "full" | null} | null;

export type ArkChatTurn = {
    userId: string;
    /** The chat's canonical species. */
    speciesProfileId: string;
    /** The card's thread; null for a species thread. */
    captureId: string | null;
    greeting: boolean;
    call: boolean;
    /** CALL-FAST: keeps a call's two reads for its turn (`call-shelf.ts`). */
    keep?: <T>(name: string, load: () => Promise<T>) => Promise<T>;
};

export type ArkChatReads = {
    meal: Promise<ArkChatMentionFacts | null>;
    step: Promise<ArkStepThriveFacts | null>;
    kin: Promise<ArkKinFacts | null>;
    self: Promise<ArkSelfFacts | null>;
    /** Animal Bond (`ark-bond.ts`): its switches (one cached read a minute), all off outside a card's thread. */
    bond: Promise<BondFlags>;
    /** bond_diary: the animal's own diary, read only when the turn read says they asked about the Ark. */
    diary: Promise<BondDiaryRow[] | null>;
    /** bond_profile: this card's tone (animal_bond_profiles), for one line in the user turn. */
    tone: Promise<BondTone | null>;
    /** Orders (`ark-orders/gate.ts`): on for this account, in the owner's own card thread; false when not asked. */
    orders: Promise<boolean>;
    /** Orders: the judge's state (trust, today's counts, the Ark day), read beside the facts when on. */
    ordersState: Promise<OrdersState | null>;
    /**
     * FABLE-AWARENESS (the apps' CHAT-ARK-MEMORY, `ark-self-recent.ts`): its open injuries, the notable diary rows of the last 48 h and the
     * Ark notes it sent, on every owner turn in its card thread but a hello, while bond_diary is on. The web chat never read this: asked
     * "how's your face" after a fight, the web animal denied it (the apps' 12-21 bug, still open here).
     */
    recent: Promise<ArkRecent | null>;
};

/**
 * The recent read also reads a table (the notes it sent). A stub admin that has only `rpc` (tests) gets an empty table,
 * so the read still answers from the diary and the injuries.
 */
function recentAdmin(admin: ArkChatAdmin): ArkRecentAdmin {
    if (typeof (admin as unknown as {from?: unknown}).from === "function") return admin as unknown as ArkRecentAdmin;
    const empty = {data: [] as unknown, error: null};
    const query: Record<string, unknown> = {then: (resolve: (value: typeof empty) => unknown) => Promise.resolve(empty).then(resolve)};
    for (const method of ["eq", "gte", "order", "limit"]) query[method] = () => query;
    return {rpc: (fn, args) => admin.rpc(fn, args), from: () => ({select: () => query as never})};
}

function startRecentRead(admin: ArkChatAdmin, turn: ArkChatTurn, bond: Promise<BondFlags>, self: Promise<ArkSelfFacts | null>): Promise<ArkRecent | null> {
    if (!turn.captureId || turn.greeting) return none();
    return bond.then((flags) =>
        flags.bond_diary
            ? loadArkRecent(recentAdmin(admin), {
                userId: turn.userId,
                captureId: turn.captureId!,
                animalId: self.then((facts) => (facts?.status === "alive" || facts?.status === "recovering" ? facts.animalId : null), () => null),
                now: new Date()
            })
            : null
    );
}

const none = <T>() => Promise.resolve(null as T | null);

/**
 * Whether the turn read also asks its Ark question (the edge's `askArk`): in a
 * card's thread when either switch is on, else with the kin switch. False when
 * it cannot be read.
 */
export function arkChatAsksArk(admin: ArkChatAdmin, params: {captureThread: boolean}): Promise<boolean> {
    const asked = params.captureThread
        ? Promise.all([loadArkKinEnabled(admin), loadArkSelfEnabled(admin)]).then(([kin, self]) => kin || self)
        : loadArkKinEnabled(admin);
    return asked.catch(() => false);
}

/**
 * The reads, started beside the loop as the edge starts them, for the owner's
 * own turn (never a call). A question's kin facts wait for the turn read; a
 * hello's for the switch alone.
 */
export function startArkChatReads(
    admin: ArkChatAdmin,
    turn: ArkChatTurn,
    turnRead: Promise<ArkChatRead> | null,
    /** Orders: the gate, asked by the route in the owner's own card thread (null: not asked, so nothing about Orders happens). */
    ordersGate: Promise<boolean> | null = null
): ArkChatReads {
    if (turn.call && turn.keep) {
        // CALL-FAST (`call-shelf.ts`): the same two reads, perhaps made while they were still talking.
        const both = turn.keep("ark_call", async () => {
            const read = startArkChatReads(admin, {...turn, keep: undefined}, null);
            return {self: await read.self, recent: await read.recent};
        });
        return {
            meal: none(), step: none(), kin: none(), self: both.then((kept) => kept.self), bond: Promise.resolve(BOND_FLAGS_OFF), diary: none(), tone: none(),
            orders: Promise.resolve(false), ordersState: none(), recent: both.then((kept) => kept.recent)
        };
    }
    if (turn.call) {
        // FABLE-AWARENESS (the edge's callSelfThread): a voice call in a card's thread reads its Ark animal and what happened to it
        // lately, and nothing else of the chat's reads (no orders, intents, kin or meal). Before, a call read nothing, so on a
        // call the animal knew nothing of its own Ark life.
        const callBond: Promise<BondFlags> = turn.captureId ? loadBondFlags(admin).catch(() => BOND_FLAGS_OFF) : Promise.resolve(BOND_FLAGS_OFF);
        const callSelf: Promise<ArkSelfFacts | null> = turn.captureId
            ? loadArkSelfEnabled(admin).then((on) => (on ? loadArkSelfFacts(admin, {userId: turn.userId, captureId: turn.captureId!}) : null)).catch(() => null)
            : none();
        const callRecent = startRecentRead(admin, turn, callBond, callSelf).catch(() => null);
        return {
            meal: none(), step: none(), kin: none(), self: callSelf, bond: Promise.resolve(BOND_FLAGS_OFF), diary: none(), tone: none(),
            orders: Promise.resolve(false), ordersState: none(), recent: callRecent
        };
    }
    const ids = {userId: turn.userId, speciesProfileId: turn.speciesProfileId};
    const bond: Promise<BondFlags> = turn.captureId ? loadBondFlags(admin).catch(() => BOND_FLAGS_OFF) : Promise.resolve(BOND_FLAGS_OFF);
    // Orders: on for this account (ark_orders and its tester list), only in a card's thread. On, the facts read is the v2 one
    // (it also carries what the judge reads) and the judge's state is read beside it.
    const orders: Promise<boolean> = turn.captureId && ordersGate ? ordersGate.catch(() => false) : Promise.resolve(false);
    const reads: ArkChatReads = {
        meal: turn.greeting ? loadArkChatMentionFacts(admin, ids) : none(),
        step: turn.greeting ? none() : loadArkStepThrive(admin, ids),
        kin: turn.greeting
            ? loadArkKinEnabled(admin).then((on) => (on ? loadArkKinFacts(admin, {...ids, asked: false}) : null))
            : (turnRead ?? Promise.resolve(null)).then((read) => (read?.ark === true ? loadArkKinFacts(admin, {...ids, asked: true}) : null)),
        self: turn.captureId
            ? loadArkSelfEnabled(admin).then((on) =>
                on
                    ? Promise.all([bond, orders]).then(([flags, ordersOn]) =>
                        loadArkSelfFacts(admin, {userId: turn.userId, captureId: turn.captureId!, ...(flags.bond_needs_v2 || ordersOn ? {v2: true} : {})})
                    )
                    : null
            )
            : none(),
        bond,
        diary: turn.captureId && !turn.greeting
            ? bond.then((flags) =>
                flags.bond_diary
                    ? (turnRead ?? Promise.resolve(null)).then((read) =>
                        read?.ark === true ? loadBondDiary(admin, {userId: turn.userId, captureId: turn.captureId!, now: new Date()}) : null
                    )
                    : null
            )
            : none(),
        tone: turn.captureId
            ? bond.then((flags) => (flags.bond_profile ? loadBondTone(admin as unknown as BondProfileAdmin, {userId: turn.userId, captureId: turn.captureId!}) : null))
            : none(),
        orders,
        ordersState: turn.captureId ? orders.then((on) => (on ? loadOrdersState(admin, {userId: turn.userId, captureId: turn.captureId!}) : null)) : none(),
        recent: none()
    };
    reads.recent = startRecentRead(admin, turn, bond, reads.self.catch(() => null));
    // Each is awaited only when the turn needs it: none may reject unheard.
    for (const read of Object.values(reads)) read.catch(() => undefined);
    return {
        meal: reads.meal.catch(() => null),
        step: reads.step.catch(() => null),
        kin: reads.kin.catch(() => null),
        self: reads.self.catch(() => null),
        bond: reads.bond.catch(() => BOND_FLAGS_OFF),
        diary: reads.diary.catch(() => null),
        tone: reads.tone.catch(() => null),
        orders: reads.orders.catch(() => false),
        ordersState: reads.ordersState.catch(() => null),
        recent: reads.recent.catch(() => null)
    };
}

export type ArkChatLines = {
    lines: string[];
    /** After the reply: a question about the Ark spends the day's one Ark reference, if nothing has yet. */
    afterReply: (() => Promise<void>) | null;
    /** For the timing line: which Ark lines went in. */
    noted: {self: string | null; meal: boolean; kin: "greeting" | "asked" | null; step: boolean; /** FABLE-AWARENESS: `ark_my_recent` went in. */ recent?: boolean};
    /** Animal Bond (`ark-bond-intent.ts`): the intents this turn offered (an INTENT line naming one becomes `done.intent_chip`); [] when off. */
    intents: BondIntentName[];
    /** Animal Bond's post-filter runs this turn: any Bond switch is on (CONTRACT: bond_guard, or any other). */
    bondGuard: boolean;
    /** bond_profile is on and the animal speaks as itself: the memory pass also returns a tone delta. */
    bondProfile: boolean;
    /** Orders: a command the animal's own rules already judged is a short reply from the small model (`routeChatTurn`, `askReplyLengthFor`). */
    orderOnly: boolean;
    /** Orders: the turn's timing notes (`order`, `order_act`, `order_decision`), empty when no order was judged. */
    orderNotes: Record<string, unknown>;
    /** CHAT-TUNE: the orders its own act list says it can really do now (the one next chip may be one); [] when none (no order flow, an order this turn, a call). */
    orderChoices: OrderOffer[];
    /** Ark cards (`ark-cards/turn.ts`): the put's derived request id when this turn judged and WROTE an order (how the card finds it); null otherwise. */
    orderRequestId: string | null;
    /** (lane ARK-AWARE) The chips under the reply (`done.aware`): which animal on screen, "lead me closer", a counter-offer; null: none. */
    awareDone: AwareDone | null;
    /** (AWARE-FIX) An order was judged this turn: the reply is about it only (no lesson, Trial, step, chart or photo block, no next chip). */
    orderTurn: boolean;
    /** (AWARE-FIX) The animal's few words (yes / not now) if its reply comes out empty on an order turn; null otherwise. */
    orderEmptyAnswer: string | null;
};

/** Orders, for one turn: what the route knows that the Ark reads do not. */
export type ArkChatOrders = {
    /** This animal's vocabulary (null: the will engine has no row for the kind, so nothing is judged). */
    vocabulary: OrderVocabulary | null;
    /** What they said, for the words' own read when no turn read was made. */
    message: string;
    /** The chat's language name ("Spanish"). */
    language: string | null;
    /** The animal's own names in this chat. */
    names: Array<string | null | undefined>;
    /** The chat turn's own request id: a retried turn is the same order. */
    requestId: string;
    /** (AWARE-FIX) The request's `order_act`, cleaned (`chip-order.ts orderActFromRequest`): a chip that is an order; null: none. */
    chipAct?: string | null;
    /**
     * VOICE-CONTROL (the apps' `call-order-read.ts`): present only on a live call. The small model's read of a sentence that may be an order
     * (null: plain words already, so none was asked). On a call plain words need no read; else a read that answered decides (an order of the
     * kind's own acts, or talk), and only when it gave no answer in time do the words stand in. Absent: a typed turn, exactly what it was.
     */
    callRead?: Promise<CallOrderRead | null> | null;
    /** A typed message with no turn read (or none in time): the small question's own answer (`typed-order-read.ts`). */
    typedRead?: Promise<CallOrderRead | null> | null;
    /** Friendship (`ark-orders/befriend.ts`): the chat offers the act `befriend` (the vocabulary then lists it). Absent or false: the words are read as they were. */
    befriend?: boolean;
    /**
     * @mention orders (the apps' lane SERVER-MENTIONS, `ark-orders/mentions.ts`): what the database answered for the cards the message
     * mentions (nobody's word but the card ids). An order aimed at one of them is aimed at THAT animal; one the asker cannot reach now
     * makes no order and the animal says so honestly. `reachOf` (lane ORDER-DISTANCE, `order_reach` on and the atlas read): the measured
     * distance to a `here` target; absent: the zone rule (`too_far_away`). Absent or no targets: the turn is what it was.
     */
    mentions?: {read: MentionRead | null; reachOf?: ((target: MentionTarget) => MentionReach | null) | null};
    /**
     * (the apps' lane ARK-AWARE, `ark-aware/chat.ts`) The animals on the person's screen (`visible_animals`, a tap's `tapped_animal_id`) as the
     * database re-read them, and an open negotiation; `atlas` / `level` (the engine's reach switches on): whether its animal can make one out.
     * Absent (ark_aware off for this person, nothing on screen and no deal): the turn is what it was.
     */
    aware?: {prep: AwareChatPrep; atlas: Atlas | null; level: number | null};
    /**
     * Survival world (`ark-orders/survival-talk.ts`): what survival_talk_v1 answered (absent: off for this person), and, for a plain
     * imperative whose turn read was skipped, the plan read running beside the reply (never waited for).
     */
    survival?: {talk: SurvivalTalk; planRead: Promise<{plan?: Record<string, unknown>; safety?: boolean} | null> | null};
};

/** (AWARE-FIX, the edge's ORDER_TURN_ONLY_LINE) On a turn where an order was judged, the reply is about that order and nothing else. */
export const ORDER_TURN_ONLY_LINE =
    "order_turn_only — this whole reply is about that order and nothing else: no lesson, no teaching, no Trial, no step, no chart, no photo, no story and no question back. Just say, in your own voice, what you will do (or will not) and why, the way ark_order says.";

/**
 * The Ark's lines for this turn, after the loop's own (the edge's order:
 * step, self, meal, kin). `speaks`: a hello the model will write (a referral,
 * or the day's free hello taken); a canned hello claims nothing.
 */
export async function arkChatPromptLines(admin: ArkChatAdmin, reads: ArkChatReads, turn: ArkChatTurn & {
    speaks: boolean;
    focusSensitive: boolean;
    read: ArkChatRead;
    now: Date;
    /** The request's `supported_visuals`: a wish is offered only to a build that says "intent" (it draws the chip). */
    visuals?: unknown;
    /** Orders (`ark-orders/`): only with the gate on for this account; absent, nothing about Orders happens. */
    orders?: ArkChatOrders;
}): Promise<ArkChatLines> {
    const lines: string[] = [];
    const noted: ArkChatLines["noted"] = {self: null, meal: false, kin: null, step: false};
    const audience = "owner" as const;
    // FABLE-AWARENESS (the edge's callSelfThread block): a voice call in the card's thread. Only the identity, the state and what
    // happened lately, in the call's short lines, or, once its life there has ended, that its kind speaks as kin. Nothing chat-only.
    if (turn.call) {
        const callFacts = await reads.self;
        const callMode = arkSelfMode(callFacts, {audience, call: false, captureThread: Boolean(turn.captureId)});
        if (callMode) {
            const callQuiet = turn.focusSensitive || turn.read?.safety === true;
            lines.push(...arkSelfPromptLines(callFacts, {mode: callMode, greeting: false, asked: false, quiet: callQuiet, now: turn.now, call: true}));
            if (callMode === "self" && !callQuiet) {
                const recentLines = arkRecentPromptLines(await reads.recent, turn.now, {call: true});
                lines.push(...recentLines);
                noted.recent = recentLines.length > 0;
            }
            noted.self = `call_${callMode}`;
        }
        return {
            lines, afterReply: null, noted, intents: [], bondGuard: false, bondProfile: false, orderOnly: false, orderNotes: {},
            orderRequestId: null, orderChoices: [], awareDone: null, orderTurn: false, orderEmptyAnswer: null
        };
    }
    // Captures + thrive: facts and a principle, only in the capture regime with animals aboard.
    const step = arkStepThrivePromptLines(turn.greeting ? null : await reads.step, {
        audience,
        call: turn.call,
        greeting: turn.greeting,
        focusSensitive: turn.focusSensitive
    });
    lines.push(...step);
    noted.step = step.length > 0;
    // Decision 438: in its own card's thread the companion is the Ark animal that card brought aboard ("self"), or,
    // once that animal's life there has ended, its kind speaking as kin ("kin_after_death"). A hard focus or a read that
    // says someone is hurting them gets the identity alone.
    const self = await reads.self;
    const selfMode = arkSelfMode(self, {audience, call: turn.call, captureThread: Boolean(turn.captureId)});
    // Animal Bond: the switches (cached), and the diary only when bond_diary is on.
    const bondFlags = selfMode ? await reads.bond : BOND_FLAGS_OFF;
    const arkBond = arkSelfBondFor(bondFlags, bondFlags.bond_diary ? await reads.diary : null, self, turn.now);
    if (selfMode) {
        lines.push(...arkSelfPromptLines(self, {
            mode: selfMode,
            greeting: turn.greeting,
            asked: !turn.greeting && turn.read?.ark === true && !turn.read.safety,
            quiet: turn.focusSensitive || turn.read?.safety === true,
            now: turn.now,
            ...(arkBond ? {bond: arkBond} : {})
        }));
        noted.self = selfMode;
        // FABLE-AWARENESS (the apps' CHAT-ARK-MEMORY): what happened to it lately and how it is because of it, on every turn but a
        // hello or a quiet one, with what they asked it to do lately and what came of it (the orders state this turn already reads).
        if (selfMode === "self" && !turn.greeting && !(turn.focusSensitive || turn.read?.safety === true)) {
            const recentRead = await reads.recent;
            const recentOrders = recentRead ? (await reads.ordersState)?.orders ?? null : null;
            const recentLines = arkRecentPromptLines(recentRead ? {...recentRead, orders: recentOrders} : recentRead, turn.now);
            lines.push(...recentLines);
            noted.recent = recentLines.length > 0;
        }
    }
    // Animal Bond (bond_profile): one tone line, only while the animal speaks as itself and the turn is not quiet.
    if (selfMode === "self" && bondFlags.bond_profile && !(turn.focusSensitive || turn.read?.safety === true)) {
        lines.push(...bondTonePromptLines(await reads.tone));
    }
    // Orders (`ark-orders/`; ark_orders and its tester list): when they tell the animal to do something on the Ark, its own
    // rules judge it (the will engine: no model), the order is written (the scene plays it now, the engine settles it at its
    // tick) and the reply only says the decision (`ark_order`, in this user turn only, in place of `ark_no_acting`). The order
    // is the turn read's (it was given this animal's own acts), or, when no read was made, the words' own
    // (`animal-order-words.ts`). The edge's generate-applied-insight does the same, in the same order.
    let orderTurn: OrderTurn | null = null;
    let orderOnly = false;
    let orderNotes: Record<string, unknown> = {};
    let orderRequestIdForCards: string | null = null;
    let orderChoices: OrderOffer[] = [];
    let awareDone: AwareDone | null = null;
    let orderEmptyAnswer: string | null = null;
    // Orders can act this turn (on for this account, the animal aboard and alive, its kind judged, its state read).
    let ordersReady = false;
    // Survival world: the plan was settled this turn and the reply is told about it.
    let planSettled = false;
    if (
        turn.orders?.vocabulary && selfMode === "self" && self?.status === "alive" && turn.captureId && !turn.greeting && !turn.call &&
        !(turn.focusSensitive || turn.read?.safety === true) && await reads.orders
    ) {
        const vocabulary = turn.orders.vocabulary;
        const ordersState = await reads.ordersState;
        // (AWARE-FIX) What it said on its own just before (its warning, its offer): the person's message may answer it.
        if (turn.orders.aware) lines.push(...await turn.orders.aware.prep.saidLines);
        if (ordersState) {
            ordersReady = true;
            // AWARE-FIX: a chip that is an order decides first (its act, never a model's reading of its words).
            const fromChip = turn.orders.chipAct ? chipOrderOf(turn.orders.chipAct, vocabulary, turn.orders.message) : null;
            if (turn.orders.chipAct) orderNotes = {...orderNotes, order_chip: {id: turn.orders.chipAct, ok: Boolean(fromChip)}};
            const fromRead = !fromChip && turn.read?.order ? parseRawOrder(turn.read.order, vocabulary) : null;
            // (No turn read, or none in time: the small question's own answer, "that is talk" included.)
            const typedAlone = !fromChip && !turn.read && turn.orders.typedRead ? await turn.orders.typedRead.catch(() => null) : null;
            // A read that answered decided; the words only stand in when no read was made.
            const fromWords = !fromChip && !turn.read && !fromRead && !typedAlone
                ? preParseOrder(turn.orders.message, {language: turn.orders.language, names: turn.orders.names, knownKind: isKindName, vocabulary, befriend: turn.orders.befriend === true})
                : null;
            // VOICE-CONTROL: on a call the small read of the sentence decides unless the words are already plain (the edge does the same).
            const onCall = turn.orders.callRead !== undefined;
            const callRead = onCall && !fromChip && !fromWords?.confident && turn.orders.callRead
                ? await turn.orders.callRead.catch(() => null)
                : null;
            const callOrder = onCall && !fromChip ? callOrderOf(fromWords, callRead) : null;
            if (callOrder && (turn.orders.callRead || callOrder.order)) {
                orderNotes = {...orderNotes, call_order: {from: callOrder.from, order: callOrder.order?.act ?? null, words: fromWords?.order.act ?? null, read: callRead ? (callRead.order?.act ?? "talk") : null}};
            }
            let raw: RawOrder | null = fromChip ?? fromRead ?? (callOrder ? callOrder.order : typedAlone?.order ?? fromWords?.order) ?? null;
            // "Let's do a Trial together" (the survival card's button) is a wish for its lesson, never an act on the Ark (`trial-ask.ts`).
            if (raw && !fromChip && trialNotOrder(turn.orders.message, raw.act)) raw = null;
            // @mention orders (`ark-orders/mentions.ts`; the edge does the same, in the same order): an order aimed at a mentioned animal is
            // aimed at THAT animal; one the asker cannot reach now (not aboard, gone, the other island, a fence) makes no order, and the
            // animal says so honestly. Only the card's own Ark animal's read counts.
            const mentionRead = turn.orders.mentions?.read ?? null;
            if (mentionRead && mentionRead.actor.animalId === self.animalId && mentionRead.targets.length > 0) {
                const bound = bindMention(raw, mentionRead, vocabulary.species.slug, turn.orders.mentions?.reachOf ?? null);
                if (bound.kind === "aimed") raw = bound.raw;
                else if (bound.kind === "out_of_reach") {
                    raw = null;
                    lines.push(...mentionOutOfReachLines(bound.target, bound.act));
                    orderNotes = {...orderNotes, mention: {state: bound.target.state, act: bound.act}};
                }
                if (bound.kind === "aimed") {
                    const reach = bound.raw.target_animal?.reach;
                    orderNotes = {
                        ...orderNotes,
                        mention: {state: "here", act: bound.raw.act, aimed: Boolean(bound.raw.target_animal), ...(reach ? {reach_ok: reach.ok, walk_m: reach.walk_m, reach_m: reach.reach_m} : {})}
                    };
                }
            }
            // ARK-AWARE (the apps' `ark-aware/chat.ts`; the edge does the same, in the same order): the animal on their screen the order points
            // at (a tap decides; it must be able to make it out), "which one?", or the declined order talked round again. A @mention wins.
            const awareHere = turn.orders.aware ?? null;
            let awareAim: Awaited<ReturnType<typeof awareChatAim>> | null = null;
            let awareTexts: Record<string, string> = {};
            // (A chip's order is aimed at nobody unless the person tapped an animal for it.)
            if (awareHere && !raw?.target_animal && !(fromChip && !awareHere.prep.tapped)) {
                awareTexts = await awareTextsFor(admin, turn.userId);
                awareAim = await awareChatAim({
                    prep: awareHere.prep, raw, mentionAimed: false, readOrder: turn.read?.order ?? null, readCoax: turn.read?.coax ?? null,
                    actorSlug: vocabulary.species.slug, atlas: awareHere.atlas, level: awareHere.level, texts: awareTexts, message: turn.orders.message
                });
                raw = awareAim.raw;
                lines.push(...awareAim.lines);
                awareDone = awareAim.done;
                if (awareAim.note) orderNotes = {...orderNotes, aware: awareAim.note};
            }
            const awareCoax = awareAim?.coax && self.animalId
                ? await coaxFor(admin as never, {
                    userId: turn.userId, captureId: turn.captureId, animalId: self.animalId, coax: awareAim.coax, trust: ordersState.trust.trust,
                    danger: (self.state?.huntersHere.length ?? 0) > 0
                })
                : undefined;
            if (raw) {
                orderTurn = await runOrderTurn({
                    ...(awareCoax ? {coax: awareCoax} : {}),
                    admin,
                    userId: turn.userId,
                    captureId: turn.captureId,
                    turnRequestId: turn.orders.requestId,
                    raw,
                    vocabulary,
                    facts: self,
                    state: ordersState,
                    awake: bondAwakeAt({activity: self.activity, animalId: self.animalId, kindSpeciesProfileId: self.kindSpeciesProfileId, aboardSince: self.aboardSince}),
                    now: turn.now
                });
            }
            // Survival world (`survival-talk.ts`; the edge does the same): its real present, and what this message changes about how it
            // lives from now on. A plain imperative's plan read is never waited for: the plan is stored after.
            const survival = turn.orders.survival;
            if (survival) {
                const facts = self;
                const captureId = turn.captureId;
                const message = turn.orders.message;
                const judged = orderTurn
                    ? {act: orderTurn.order.act, decision: orderTurn.voice.decision, why: orderTurn.voice.why}
                    : null;
                const settle = async (read: {plan?: Record<string, unknown>; safety?: boolean} | null | undefined) => {
                    const change = read && read.safety !== true ? parsePlanChange(read.plan) : null;
                    return change
                        ? applyPlan({
                            admin: admin as never, userId: turn.userId, captureId, talk: survival.talk, change, message, vocabulary,
                            facts, state: ordersState,
                            awake: bondAwakeAt({activity: facts.activity, animalId: facts.animalId, kindSpeciesProfileId: facts.kindSpeciesProfileId, aboardSince: facts.aboardSince}),
                            now: turn.now, ordered: judged
                        })
                        : null;
                };
                lines.push(...survivalFactLines(survival.talk));
                if (survival.planRead) {
                    void survival.planRead.then(settle).then((outcome) => {
                        if (outcome) console.log("survival_plan", JSON.stringify({late: true, kept: outcome.kept, not_possible: outcome.notPossible.length, lives: outcome.lives}));
                    }).catch(() => undefined);
                } else {
                    const outcome = await settle(turn.read).catch(() => null);
                    if (outcome) {
                        const said = planOutcomeLines(outcome);
                        lines.push(...said);
                        planSettled = said.length > 0;
                        orderNotes = {...orderNotes, survival_plan: {kept: outcome.kept, not_possible: outcome.notPossible.length, lives: outcome.lives}};
                    }
                }
            }
            if (orderTurn) {
                lines.push(...orderTurn.lines, ORDER_TURN_ONLY_LINE);
                {
                    const words = await awareTextsFor(admin, turn.userId);
                    const key = ["accept", "partial", "own_way"].includes(orderTurn.voice.decision) ? "aware.order.yes" : "aware.order.no";
                    orderEmptyAnswer = words[key] ?? AWARE_TEXT_EN[key] ?? null;
                }
                // A command the rules already judged is a short reply from the small model: a light read, or a plain
                // imperative that needed no read (DESIGN §8.3).
                orderOnly = turn.read?.depth === "light" || Boolean(fromChip) || (fromWords?.confident === true && !turn.read);
                orderNotes = {...orderNotes, order: {...orderTurn.note, only: orderOnly}, order_act: orderTurn.note.act, order_decision: orderTurn.note.decision};
                if (orderTurn.put.ok) orderRequestIdForCards = await orderRequestId(turn.orders.requestId);
                // The judge's own trust change, once, never waited on (the edge runs it after its response).
                void orderTurn.commit().catch(() => undefined);
                // ARK-AWARE: a counter-offer from real state, the negotiation kept open or closed, a promise recorded.
                if (awareHere && self.animalId && raw) {
                    const after = await awareChatAfter({
                        admin: admin as never, userId: turn.userId, captureId: turn.captureId, animalId: self.animalId, prep: awareHere.prep,
                        aim: awareAim ?? {raw, lines: [], done: null, coax: null, target: null, note: null}, raw, decision: orderTurn.decision,
                        judgeAlso: orderTurn.judgeAlso, trust: ordersState.trust.trust, huntersHere: (self.state?.huntersHere.length ?? 0) > 0,
                        texts: Object.keys(awareTexts).length > 0 ? awareTexts : await awareTextsFor(admin, turn.userId), nowMs: Date.now()
                    });
                    lines.push(...after.lines);
                    if (after.done) awareDone = after.done;
                }
            } else if (!raw && !turn.call) {
                // CHAT-TUNE: no order this turn: what they could give it now, from its own act list in its real state (never a model call).
                try {
                    orderChoices = orderOffers({
                        vocabulary,
                        state: animalStateOf(
                            self,
                            vocabulary.species.zone,
                            bondAwakeAt({activity: self.activity, animalId: self.animalId, kindSpeciesProfileId: self.kindSpeciesProfileId, aboardSince: self.aboardSince}),
                            turn.now
                        ),
                        home: self.place.area
                    });
                } catch {
                    orderChoices = [];
                }
            }
        }
    }
    // Animal Bond (bond_chat_intents): the wishes this animal may take today, in the user turn only; none on a hello, a
    // call or a quiet turn. Each needs its engine switch too (voyage_config, cached), so no chip is offered that the
    // engine would refuse as off.
    const bondQuiet = turn.focusSensitive || turn.read?.safety === true;
    let intents: BondIntentName[] = [];
    if (selfMode === "self" && !turn.greeting && !bondQuiet && bondFlags.bond_chat_intents && !orderTurn) {
        if (!turn.call && bondClientDrawsIntent(turn.visuals)) {
            const engine = await loadBondEngineSwitches(admin as unknown as BondConfigAdmin).catch(() => BOND_ENGINE_OFF);
            intents = bondOfferedIntents(self, bondFlags, engine, turn.visuals);
            lines.push(...bondIntentPromptLines(intents));
        }
        // Whatever else they ask it to DO on the Ark, it is honest about (12-15): never acted out as done, the nearest
        // wish offered when one fits, and to a client that draws no chip nothing is promised at all. (With Orders able to
        // act this turn, the `ark_orders_open` line below says it instead: "nobody moves you by typing" would be untrue.)
        if (!ordersReady) lines.push(...bondActingPromptLines(intents));
    }
    // Orders on and nothing ordered this turn (a question, a story, "what can I ask you?"): the animal is told it decides, and
    // that nothing is acted out in the chat. It replaces ark_no_acting for this person (the edge does the same).
    if (ordersReady && !orderTurn && !planSettled && !turn.greeting && !bondQuiet) {
        lines.push(...arkOrdersOpenPromptLines());
        orderNotes = {...orderNotes, orders_open: true};
    }
    // In the days after its card's animal died, that thread's hello carries no other Ark news.
    const quietAfterDeath = selfMode === "kin_after_death" && diedRecently(self, turn.now);
    const ownMeals = selfMode === "self" ? ownMealEventIds(self) : new Set<string>();
    // The Ark meal: only when the hello's model will speak, claimed now so it is the person's one Ark mention today.
    let mealClaimed = false;
    if (turn.greeting && turn.speaks && !quietAfterDeath) {
        const facts = await reads.meal;
        const meal = chooseArkMeal(facts, {greeting: true, audience, call: turn.call, focusSensitive: turn.focusSensitive, now: turn.now});
        if (meal && facts?.speciesProfileId && await claimArkChatMention(admin, {userId: turn.userId, speciesProfileId: facts.speciesProfileId, meal})) {
            lines.push(...arkMealPromptLines(meal, turn.now, {own: ownMeals.has(meal.eventId), self: selfMode === "self"}));
            mealClaimed = true;
            noted.meal = true;
        }
    }
    // The kin share the meal's one Ark reference a day: a hello takes it only when no meal did (claimed now); a question
    // about the Ark is answered from the facts and spends the day after the reply, if nothing has yet.
    let afterReply: ArkChatLines["afterReply"] = null;
    const kinGreeting = turn.greeting && turn.speaks;
    const kinAsked = !turn.greeting && turn.read?.ark === true && !turn.read.safety;
    const kinVoice = {self: selfMode === "self", selfAboard: selfMode === "self" && self?.status === "alive"};
    if ((kinGreeting || kinAsked) && !(kinGreeting && quietAfterDeath)) {
        const kinFacts = await reads.kin;
        const kinMode = chooseArkKinMention(kinFacts, {
            greeting: kinGreeting,
            asked: kinAsked,
            audience,
            call: turn.call,
            focusSensitive: turn.focusSensitive,
            mealClaimed,
            now: turn.now
        });
        const kind = kinFacts?.speciesProfileId ?? null;
        if (kinMode === "greeting" && kind) {
            if (await claimArkKinMention(admin, {userId: turn.userId, speciesProfileId: kind})) {
                lines.push(...arkKinPromptLines(kinFacts, kinMode, turn.now, kinVoice));
                noted.kin = "greeting";
            }
        } else if (kinMode === "asked" && kind) {
            lines.push(...arkKinPromptLines(kinFacts, kinMode, turn.now, kinVoice));
            noted.kin = "asked";
            if (!kinFacts?.claimedToday) {
                afterReply = async () => {
                    await claimArkKinMention(admin, {userId: turn.userId, speciesProfileId: kind});
                };
            }
        }
    }
    return {
        lines, afterReply, noted, intents, bondGuard: bondGuardOn(await reads.bond), bondProfile: selfMode === "self" && bondFlags.bond_profile, orderOnly, orderNotes,
        orderRequestId: orderRequestIdForCards, orderChoices, awareDone, orderTurn: Boolean(orderTurn), orderEmptyAnswer
    };
}
