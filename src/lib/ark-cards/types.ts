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
    type: "open_ark" | "play_replay" | "share_replay" | "send_message" | "let_decide" | "open_circle" | "open_animal" | "talk" | "open_url";
    label: string;
    captureId: string | null;
    orderId: string | null;
    token: string | null;
    /** `send_message`: what is sent as the person's own message. */
    text: string | null;
    animalId: string | null;
    url: string | null;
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
export type ArkMarker = {tMs: number; kind: "warning" | "escape" | "catch" | "arrived" | "hunter_left" | "other"; label: string};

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

export type ArkOrderResult = {
    outcome: "done" | "partly" | "own_way" | "interrupted" | "refused" | "cannot";
    outcomeLabel: string;
    reason: {code: string; label: string} | null;
    hint: {text: string; action: ArkCardAction | null} | null;
    /** The animal's own account (a server template, 0 tokens); null for a refusal. */
    account: string | null;
    settledAt: string | null;
    beats: ArkBeat[];
    stillUrl: string | null;
    replay: ArkReplay | null;
    /** A quiet next move in words ("Try again later"); null: none. */
    next: string | null;
    actions: ArkCardAction[];
};

export type ArkOrderCard = {
    variant: "order";
    id: string;
    seq: number;
    updatedAt: string | null;
    a11y: string;
    animal: ArkCardAnimal;
    order: {orderId: string; turnRequestId: string | null; createdAt: string | null; startedAt: string | null; layer: "scene" | "engine" | null; theirWords: string | null};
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
};

export type ArkCard = ArkOrderCard | ArkCircleCard | ArkCircleLinkCard | ArkNeedsCard | ArkReturnStackCard | ArkStoryCard;
