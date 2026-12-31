/**
 * The apps' remote switches on the web (AnimalDex migration
 * 20261104161000_app_feature_flags): `app_feature_flags_v1()` answers
 * `{"key": true|false, ...}` to anyone, anon included. A key the answer
 * lacks, or an answer that cannot be read, is off, as in the apps: a client
 * never shows a feature the server has not switched on.
 *
 * Development only: `ANIMALDEX_DEV_ALL_FLAGS=1` turns every switch the
 * website reads on, the web's version of the apps' DEBUG all-flags-on
 * override. Never in production.
 *
 * Pure; the server read is `data/app-feature-flags.ts`, the browser's
 * `components/use-app-feature-flag.ts`.
 */

export type AppFeatureFlags = Readonly<Record<string, boolean>>;

const KEY = /^[a-z][a-z0-9_]{1,62}$/;

/**
 * The switches the website reads: iOS `AppFeature`, every key. Off hides the
 * way in (the row, the button, the section); a link straight to one says
 * "Not available right now" (`app/_components/paused-feature.tsx`).
 */
export const WEB_FEATURE_FLAGS = [
    "talk_front_door",
    "guide_sales",
    "creator_earnings",
    "trades",
    "card_packs",
    "instagram_import",
    "sponsored_challenges",
    "arena_stakes",
    // 3.4 Companions S4: the chat refuses a turn on a card whose Ark animal is gone (`lib/ark-chat-death-lock.ts`).
    "ark_chat_death_lock",
    // Animal Bond: the intent chips under a reply, and `/api/ark/intent` (`lib/ask-animaldex/intent-chip.ts`).
    "bond_chat_intents",
    // Talking to other people's Ark animals, and the animals' own conversations (ark-talk-others; `lib/ark-talk.ts`).
    "ark_talk_others",
    "ark_talk_voices",
    "ark_animal_dialogues",
    "ark_dialogue_voices",
    "ark_talk_digest",
    // The owner's animal and whoever can really reach it, talking together (`lib/ark-gathering.ts`).
    "ark_gatherings",
    // 3.6 Ark cards (lane WEB-CARDS, CONTRACT-CARDS §8): the cards at all, the needs strip, the Circle, the return stack, the replay in a card.
    "ark_cards",
    "ark_needs_ui",
    "ark_circle",
    "ark_return_stack",
    "ark_order_replays",
    // The chat with one's own animal shows its two kinds, the lesson and the Ark (`lib/talk-kinds.ts`).
    "talk_two_kinds",
    // The weekly season (`lib/season.ts`). On, the server still answers null to whoever may not see it.
    "season"
] as const;

/** (`one_ark_everybody` is the website's alone: the weekly Ark is there for everybody, and the pages show nothing of the Ark of before.) */
export type WebFeatureFlag = typeof WEB_FEATURE_FLAGS[number] | "one_ark_everybody";

/** The RPC's answer as switches: only real keys with a boolean value. */
export function decodeAppFeatureFlags(raw: unknown): AppFeatureFlags {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const flags: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
        if (KEY.test(key) && typeof value === "boolean") flags[key] = value;
    }
    return flags;
}

/** On only when the server said true for this key. */
export function isAppFeatureOn(flags: AppFeatureFlags | null | undefined, key: string): boolean {
    return flags?.[key] === true;
}

/** Whether the development override is on: never in production, whatever the environment says. */
export function devAllFlagsOn(env: {NODE_ENV?: string; ANIMALDEX_DEV_ALL_FLAGS?: string}): boolean {
    return env.NODE_ENV !== "production" && env.ANIMALDEX_DEV_ALL_FLAGS === "1";
}

/** The switches with the development override applied: every switch the website reads, on. */
export function withDevOverride(flags: AppFeatureFlags, allOn: boolean): AppFeatureFlags {
    if (!allOn) return flags;
    return {...flags, ...Object.fromEntries(WEB_FEATURE_FLAGS.map((key) => [key, true]))};
}
