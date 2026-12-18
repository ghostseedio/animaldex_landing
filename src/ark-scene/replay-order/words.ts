/**
 * Order replays, lane R2: the player's words in English (`ark.orderReplay` in the locale files: en/id in the site's
 * files, every other app language in `src/data/locales/ark/<lang>.json`). The page reads them in the reader's language
 * from `/api/ark/order-replay` (`words`), English key by key where one is missing.
 *
 * Beats: what the animal is doing, one short line each (captions and the text replay), from the room's beat names
 * (`ark-control/order-wire.ts` ORDER_STEP_BEATS). `acts`: an act's hold ("{act}": the act's own name from the order).
 * Relations: an icon and a word, never colour alone. No user name is ever in these words; an owner's public name is only
 * shown where the server sends one (Show my name), after `{owner}` in `ownerLabel`.
 */

export const ORDER_REPLAY_ENGLISH = {
    play: "Play",
    pause: "Pause",
    again: "Play again",
    back5: "Back 5 seconds",
    forward5: "Forward 5 seconds",
    speed: "Speed {speed}",
    captionsOn: "Captions on",
    captionsOff: "Captions off",
    timeline: "{elapsed} of {total}",
    loading: "Getting the replay…",
    noReplay: "No replay for this one",
    expired: "Replay no longer kept",
    failed: "This replay could not be played",
    whatHappened: "What happened",
    skipped: "Skipped ahead",
    markerWarning: "Warning",
    markerEscape: "Escape",
    markerCatch: "Caught",
    you: "{animal} (you)",
    friend: "friend",
    rival: "rival",
    predator: "predator",
    otherPlayer: "another player's",
    ownerLabel: "{label} · {owner}",
    pageTitle: "{animal} on the Ark",
    pageDescription: "A replay of a {animal} on the AnimalDex Ark, recorded as it happened.",
    pageCta: "Open the Ark",
    frameTitle: "Replay of a {animal} on the Ark",
    beats: {
        walk: "On its way",
        run: "Running",
        stalk: "Stalking",
        spin: "Spinning round",
        jump: "Jumping",
        acts: "{act}",
        dizzy: "Dizzy",
        yawn: "Tired out",
        bored: "Bored of it",
        refuse: "Not doing that",
        cannot: "Can't do that",
        alert: "On alert",
        alarm_call: "Raising the alarm",
        look: "Looking round",
        lost_nerve: "Lost its nerve",
        walk_back: "Heading back",
        threat: "Threat display",
        settle: "Settling",
        face: "Looks at you",
        look_back: "Looks back",
        wander_off: "Wanders off"
    }
} as const;

export type OrderReplayWords = {[K in keyof typeof ORDER_REPLAY_ENGLISH]: K extends "beats" ? Record<keyof typeof ORDER_REPLAY_ENGLISH.beats, string> : string};

/** A locale's `ark.orderReplay` over English, key by key (an unknown or empty value keeps English). */
export function orderReplayWords(given: unknown): OrderReplayWords {
    const out = JSON.parse(JSON.stringify(ORDER_REPLAY_ENGLISH)) as OrderReplayWords;
    if (!given || typeof given !== "object") return out;
    const g = given as Record<string, unknown>;
    for (const key of Object.keys(out) as Array<keyof OrderReplayWords>) {
        if (key === "beats") continue;
        const v = g[key];
        if (typeof v === "string" && v.trim()) (out as Record<string, unknown>)[key] = v;
    }
    const beats = g.beats && typeof g.beats === "object" ? (g.beats as Record<string, unknown>) : {};
    for (const key of Object.keys(out.beats) as Array<keyof OrderReplayWords["beats"]>) {
        const v = beats[key];
        if (typeof v === "string" && v.trim()) out.beats[key] = v;
    }
    return out;
}

/** `{name}` filled (a missing value leaves its placeholder). */
export function fillWords(template: string, values: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}
