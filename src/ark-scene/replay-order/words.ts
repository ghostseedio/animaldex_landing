/**
 * Order replays, lane R2: the player's words in English (`ark.orderReplay` in the locale files: en/id in the site's
 * files, every other app language in `src/data/locales/ark/<lang>.json`). The page reads them in the reader's language
 * from `/api/ark/order-replay` (`words`), English key by key where one is missing.
 *
 * Beats: what the animal is doing, one short line each (captions and the text replay), from the room's beat names
 * (`ark-control/order-wire.ts` ORDER_STEP_BEATS). `beats.acts`: an act's hold ("{act}": the act in the reader's words, `acts`).
 * Acts: one word for each thing an animal can be seen doing where it stands ("Eating"); `actWord` finds it from the act's id,
 * many ids to one word, and an id nobody has written a word for reads `other`. An id is never shown to anyone.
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
    },
    acts: {
        sleep: "Sleeping",
        rest: "Resting",
        eat: "Eating",
        drink: "Drinking",
        groom: "Grooming",
        watch: "Keeping watch",
        call: "Calling",
        dig: "Digging",
        bury: "Burying itself",
        roll: "Rolling about",
        jump: "Jumping",
        stay: "Staying put",
        apart: "Keeping its distance",
        greet: "Saying hello",
        decline: "Turning a mate away",
        nest: "Building its nest",
        hide: "Hiding",
        hunt: "Hunting",
        fish: "Fishing",
        food: "Looking for food",
        store: "Hiding food for later",
        play: "Playing",
        stretch: "Stretching",
        bathe: "Bathing",
        dust: "Bathing in dust",
        mud: "Wallowing in mud",
        court: "Courting",
        challenge: "Challenging a rival",
        bask: "Basking in the sun",
        display: "Showing off",
        mark: "Leaving its scent",
        scent: "Following a scent",
        lay: "Laying eggs",
        dry: "Drying its wings",
        cosy: "Getting comfortable",
        wait: "Lying in wait",
        defend: "Protecting itself",
        warn: "Raising the alarm",
        drum: "Pecking at the bark",
        other: "Busy"
    }
} as const;

type Groups = "beats" | "acts";
export type OrderReplayWords = {[K in keyof typeof ORDER_REPLAY_ENGLISH]: K extends Groups ? Record<keyof (typeof ORDER_REPLAY_ENGLISH)[K], string> : string};
type ActWord = keyof typeof ORDER_REPLAY_ENGLISH.acts;

/**
 * The acts said with each word, besides the act of the word's own name ("eat"): the built-in ones
 * (`ark-control/order-plans.ts` BUILTIN_ACTS) and every kind's own (`ark-control/behaviours.ts`, what they look like in its
 * lines). A new act belongs here: `src/lib/ark-order-replay-viewer.test.ts` names the ones without a word.
 */
const SAID_WITH: Partial<Record<ActWord, string>> = {
    eat: "ground_feed snail_extract shell_tool anvil_smash",
    drink: "flower_hover",
    groom: "groom_self preen_stretch",
    watch: "look_out",
    call: "call_bout court_call",
    dig: "root_dig dig_burrow burrow_dig bank_burrow",
    bury: "bury_sand",
    apart: "stay_apart",
    greet: "welcome",
    decline: "not_now_mate",
    nest: "build_nest nest_build dummy_nests",
    hunt: "pounce hawk_insects perch_drop perch_drop_insect perch_drop_insect_feet hover_drop",
    fish: "chase_fish wade_spear air_plunge talon_grab perch_plunge river_fish pouch_scoop",
    food: "dabble probe_feed worm_pull bill_sweep stick_tool scratch_feed",
    store: "cache_food",
    play: "play_run",
    stretch: "stretch_yawn",
    dust: "dust_bathe",
    mud: "wallow",
    court: "court_display court_headbob court_dance display_flight",
    challenge: "contest_plain wrestle horn_clash antler_clash lizard_contest box_spar jaw_spar",
    bask: "bask_sun",
    display: "strut_display pushup",
    mark: "scent_mark",
    scent: "sniff_trail",
    lay: "beach_nest dip_lay",
    dry: "wing_dry",
    cosy: "knead_settle",
    wait: "edge_ambush sit_snap",
    warn: "defence.thump",
    drum: "drum_bark"
};

/** The word an act is said with (`other`: none written for it). */
export function actWord(act: string): ActWord {
    if (Object.keys(ORDER_REPLAY_ENGLISH.acts).includes(act)) return act as ActWord;
    for (const [word, ids] of Object.entries(SAID_WITH)) if (ids.split(" ").includes(act)) return word as ActWord;
    return act.startsWith("defence.") ? "defend" : "other";
}

/** A locale's `ark.orderReplay` over English, key by key (an unknown or empty value keeps English). */
export function orderReplayWords(given: unknown): OrderReplayWords {
    const out = JSON.parse(JSON.stringify(ORDER_REPLAY_ENGLISH)) as OrderReplayWords;
    const over = (into: Record<string, unknown>, from: unknown) => {
        if (!from || typeof from !== "object") return;
        for (const key of Object.keys(into)) {
            const v = (from as Record<string, unknown>)[key];
            if (typeof into[key] !== "string") over(into[key] as Record<string, unknown>, v);
            else if (typeof v === "string" && v.trim()) into[key] = v;
        }
    };
    over(out, given);
    return out;
}

/** `{name}` filled (a missing value leaves its placeholder). */
export function fillWords(template: string, values: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}
