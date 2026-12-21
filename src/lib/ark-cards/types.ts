import type {ArkSnap} from "@/lib/ark-snap";

/**
 * The 3.6 Ark cards as the web draws them (lane WEB-CARDS). One capability token, `ark_card`, with a version (`v`) in
 * the payload; every card (order, replay, circle, circle_link, needs, return_stack, friend, legend, recap, warning) is
 * a variant of it, so later variants ship from the server alone (DECISIONS-UX U11). The server lays each card out and
 * words it in the reader's language (CONTRACT-CARDS.md, `_shared/ark-cards/`); these are the DECODED shapes
 * (`decode.ts` reads the payload leniently): the components never see raw JSON, and a variant or a shape this build does
 * not know decodes to nothing and draws nothing.
 */

/** A button the server put on a card. `type` says what a tap does; unknown types are dropped by the decoder. */
export type ArkCardAction = {
    type: "open_ark" | "play_replay" | "share_replay" | "send_message" | "let_decide" | "open_circle" | "open_animal" | "talk" | "open_url" | "support";
    label: string;
    captureId: string | null;
    orderId: string | null;
    token: string | null;
    /** `send_message`: what is sent as the person's own message. */
    text: string | null;
    animalId: string | null;
    url: string | null;
    /** ARK-PERIL `support` ("You've got this"): the peril's step (`peril_k`). */
    perilK?: number | null;
    /** ARK-PERIL `open_ark` "Guide it live": open the Ark steering the animal (`?guide=1`). */
    guide?: boolean;
};

/**
 * ARK-PERIL (CONTRACT-PERIL.md 10.1, amendment 1): a warning's danger, as the server words it. Every word is in `title` / `lines`;
 * this is only what the client draws beside them: the kind of danger (its shape), when the animal acts (`decideBy`, the countdown),
 * whether the person already said "You've got this", and how it ended.
 */
export type ArkPeril = {
    type: "predator" | "flood" | "food" | "drought" | "fire" | "other";
    k: number | null;
    /** When the window closes and the animal acts (ms since epoch), or null. */
    decideBy: number | null;
    supported: boolean;
    /** caught | close_call | passed | moved | gone, once it is over. */
    outcome: string | null;
    /** PERIL-CARD-LIVE: when the peril opened (ms since epoch), or null (an older server, a hazard). */
    startedAt: number | null;
    /** When its window ends by itself (ms), on a live card only; once past, the card is no longer live whatever its state says. */
    untilAt: number | null;
    /** When it ended (ms), on a passed card only. */
    endedAt: number | null;
    /**
     * PREDATOR-LIVE: `urgent` (the hunter's chance of coming is 25% or more; pushed, a red card) or `quiet` (a calm "a predator is hunting nearby, it
     * may not come"; never pushed). Absent from the server (an older one, a flood, food, drought or fire card) reads as `urgent`.
     */
    urgency: "urgent" | "quiet";
    /** PREDATOR-LIVE: the hunter's chance of coming, as a whole percent 0-100, or null when the server sends none. The server's own lines say it in words. */
    attempt: number | null;
};

/** The animal a card is about: its name and its species icon art (never AI art). */
export type ArkCardAnimal = {
    captureId: string | null;
    name: string;
    /** The species slug ("plains-zebra"). */
    kind: string | null;
    iconUrl: string | null;
};

export type ArkTrackStep = {key: "sent" | "on_it" | "done"; label: string; state: "done" | "current" | "todo"};

/** One beat of the replay ("0:04 warning"), in milliseconds. */
export type ArkBeat = {tMs: number; kind: string; text: string};
export type ArkMarker = {tMs: number; kind: "warning" | "escape" | "catch" | "arrived" | "hunter_left" | "friend" | "other"; label: string};

/** `pending` shows "Getting the replay…"; `none` the account and the beats only; `expired` "Replay no longer kept". */
export type ArkReplay = {
    state: "pending" | "ready" | "none" | "expired";
    orderId: string | null;
    token: string | null;
    durationMs: number | null;
    posterUrl: string | null;
    mp4Url: string | null;
    /** The slim player's page (`/ark/replay.html?token=…`), absolute. */
    viewerUrl: string | null;
    markers: ArkMarker[];
    /** The server's word for the state ("Getting the replay…", "No replay for this one"); null: none. */
    label: string | null;
};

/** One short fact chip ("Lion nearby", "I'm tired today", "New friend: Mallard"). `icon` is a shape key, never a colour; an unknown key draws a plain dot. */
export type ArkStoryItem = {key: string; icon: string; text: string};
/** A titled row of chips ("Right now" on an open order, "What changed" on a result): at most three. */
export type ArkStoryChips = {title: string; items: ArkStoryItem[]};
/** The beat it is doing right now, in its own voice ("Creeping in, low and quiet…"), and how many beats so far. */
export type ArkOrderLive = {kind: string; text: string; atMs: number | null; count: number};
/** The turning point of what happened (a real beat or event): where the replay's key moment is. `title` is "The moment". */
export type ArkOrderMoment = {tMs: number; kind: string; text: string; title: string};
/** A deal for a real need ("Let me eat first, then I'll do it"): `first` is sent as the person's message, then `then` once that order settled. */
export type ArkOrderDeal = {text: string; label: string; first: string; then: string; thenLabel: string};
/** `order.eta`: when it should be done. `inTemplate` is the server's "In about {1}" ({1}: the client's own minutes), `due` its "Any moment now". */
export type ArkOrderEta = {atMs: number; inTemplate: string; due: string};
/** `order.notify`: the bell on an open order. `on` is the person's own choice for this order, or (`chosen` false) their Ark notifications switch. */
export type ArkOrderNotify = {on: boolean; chosen: boolean; label: string; hint: string | null};
/** `result.photo`: a real Ark still of the animal where an engine-layer order left it. `pending`: being taken; `none`: nothing is drawn. */
export type ArkOrderPhoto = {state: "pending" | "ready" | "none"; snap: ArkSnap | null};

export type ArkOrderResult = {
    outcome: "done" | "partly" | "own_way" | "interrupted" | "refused" | "cannot";
    outcomeLabel: string;
    /** `refuse` (the animal decided not to) or `cannot` (it can't); null unless refused. */
    refusalKind?: "refuse" | "cannot" | null;
    reason: {code: string; label: string} | null;
    hint: {text: string; action: ArkCardAction | null} | null;
    /** The animal's own account (a server template, 0 tokens); null for a refusal. */
    account: string | null;
    /** "2" of "10" for a partly-done count (the account says it in words; the row adds "2 / 10"). */
    did?: number | null;
    planned?: number | null;
    settledAt: string | null;
    beats: ArkBeat[];
    stillUrl: string | null;
    replay: ArkReplay | null;
    /** A quiet next move in words ("Try again later"); null: none. */
    next: string | null;
    actions: ArkCardAction[];
    /** (Order story) what changed for real, the turning point, a deal for a real need. Absent or null when the server sends none. */
    changed?: ArkStoryChips | null;
    moment?: ArkOrderMoment | null;
    deal?: ArkOrderDeal | null;
    /** (Order ETA) the animal where it ended up: a real Ark still (engine-layer orders; scene orders have the replay). */
    photo?: ArkOrderPhoto | null;
};

export type ArkOrderCard = {
    variant: "order";
    id: string;
    seq: number;
    updatedAt: string | null;
    a11y: string;
    animal: ArkCardAnimal;
    order: {
        orderId: string;
        turnRequestId: string | null;
        createdAt: string | null;
        startedAt: string | null;
        layer: "scene" | "engine" | null;
        theirWords: string | null;
        /** The act the order asked for (a code: kept for deciding whether Who's around is offered, never shown; iOS `order.act`). */
        act?: string | null;
        /**
         * Open cards only (a card kept by an older build lacks them: absent reads as null). `stakes`: what is around it now;
         * `live`: the beat it is doing now (`on_it`); `eta` / `notify`: when it should be done and the bell; `awayM`: how far
         * it walks to the animal the order is aimed at, in metres, as measured when the order was judged.
         */
        stakes?: ArkStoryChips | null;
        live?: ArkOrderLive | null;
        eta?: ArkOrderEta | null;
        notify?: ArkOrderNotify | null;
        awayM?: number | null;
    };
    state: "sent" | "on_it" | "waiting" | "result";
    title: string;
    statusLine: string | null;
    /** Null for a refusal: the judge answered at once, nothing was "on it". */
    track: ArkTrackStep[] | null;
    /** "Order: Going to the water. Step 2 of 3: On it." for the track element; null for a refusal. */
    trackA11y: string | null;
    actions: ArkCardAction[];
    result: ArkOrderResult | null;
};

export type ArkStrength = {key: string; label: string; pips: number | null; of: number | null; glyph: "heart" | "diamond" | "claw" | null};

export type ArkCircleOther = {animalId: string | null; name: string; kind: string | null; iconUrl: string | null; ownerLabel: string | null};

/** `since` is when the pair first met (ISO): shown with the OS relative-date formatter, the server sends no date words. */
export type ArkCircleEntry = {other: ArkCircleOther; strength: ArkStrength | null; lines: string[]; since: string | null; a11y: string; actions: ArkCardAction[]};

export type ArkCircleBandKey = "friends" | "rivals" | "feared" | "owes" | "missed";
export type ArkCircleBand = {key: ArkCircleBandKey; label: string; count: number; entries: ArkCircleEntry[]};

export type ArkCircleCard = {
    variant: "circle";
    id: string;
    seq: number;
    a11y: string;
    animal: ArkCardAnimal;
    title: string;
    empty: boolean;
    emptyText: string | null;
    bands: ArkCircleBand[];
    actions: ArkCardAction[];
};

/** The chat's link to the Circle: the top faces and "See Luna's circle". */
export type ArkCircleLinkCard = {
    variant: "circle_link";
    id: string;
    seq: number;
    a11y: string;
    animal: ArkCardAnimal;
    title: string;
    faces: Array<ArkCircleOther & {strength: ArkStrength | null}>;
    actions: ArkCardAction[];
};

export type ArkNeedKey = "hunger" | "fear" | "energy" | "trust";

export type ArkNeedItem = {
    key: ArkNeedKey;
    label: string;
    /** The state in one word ("Hungry"): the main way a need is said. */
    word: string;
    /** More pips is better; null for trust (words only, U3). */
    pips: number | null;
    of: number | null;
    tone: "good" | "ok" | "bad" | null;
    detail: {text: string; at: string | null} | null;
    a11y: string;
};

export type ArkNeedsCard = {
    variant: "needs";
    id: string;
    seq: number;
    updatedAt: string | null;
    a11y: string;
    animal: ArkCardAnimal;
    title: string;
    items: ArkNeedItem[];
    actions: ArkCardAction[];
};

export type ArkStackItem = {
    id: string;
    kind: string;
    kindLabel: string;
    text: string;
    at: string | null;
    animal: ArkCardAnimal | null;
    posterUrl: string | null;
    replay: ArkReplay | null;
    actions: ArkCardAction[];
    a11y: string;
};

export type ArkReturnStackCard = {
    variant: "return_stack";
    id: string;
    seq: number;
    a11y: string;
    items: ArkStackItem[];
    last: {text: string; actions: ArkCardAction[]};
    skipLabel: string;
};

/** A friend made, a legend, a recap, a warning, a standalone replay: label, title, lines, media, actions. */
export type ArkStoryCard = {
    variant: "friend" | "legend" | "recap" | "warning" | "replay";
    id: string;
    seq: number;
    a11y: string;
    animal: ArkCardAnimal | null;
    label: string | null;
    title: string | null;
    lines: string[];
    tone: "good" | "alert" | "neutral" | null;
    /** A warning's state: `live` (act now) or `passed` (it's over; no buttons). */
    state: "live" | "passed" | null;
    posterUrl: string | null;
    mp4Url: string | null;
    replay: ArkReplay | null;
    actions: ArkCardAction[];
    /** ARK-PERIL: a warning about a real danger (`ark_peril_cards_v1`), and the animal message it belongs under. */
    peril?: ArkPeril | null;
    messageId?: string | null;
};

export type ArkCard = ArkOrderCard | ArkCircleCard | ArkCircleLinkCard | ArkNeedsCard | ArkReturnStackCard | ArkStoryCard;
