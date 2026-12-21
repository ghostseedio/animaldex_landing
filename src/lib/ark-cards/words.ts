/**
 * The client's own words for the 3.6 Ark cards on the web (lane WEB-CARDS, 2026-12-18). What a card SAYS about one animal
 * (the order's title and status, the outcome, the reason, the hint, the account, the track's step names, the Circle's
 * bands and lines, the needs' words, the return stack's last card) is laid out and worded by the server in the reader's
 * language (`supabase/i18n/ark-cards`, CONTRACT-CARDS.md), so it ships with no web change. Only the client's chrome is
 * here: the replay player's controls, the "no connection" and "couldn't load" states, the screen-reader helpers, and a
 * fallback for any word a payload leaves out. English here; the same keys sit under `companions.ark.cards` in `en.json`,
 * `id.json` and the 43 `ark/*.json` overlays (a locale that lacks one reads the English, key by key: `companionWords`).
 * No look-ahead anywhere (decision 389): nothing here promises what will happen.
 */

export const ARK_CARD_WORDS_EN = {
    track: {
        /** "Still on it", once ten minutes have passed with no word from the Ark (the server's own line wins when it sends one). */
        stillOnIt: "Still on it",
        /** The client's own line from the order's time, when the server's status line is the bare "Started". */
        started: "started {age}"
    },
    replay: {
        play: "Play the replay",
        close: "Close the replay",
        full: "Full screen",
        noPlayer: "This browser can't play the replay. Here is what happened:",
        loading: "Loading the replay…",
        /** "Warning at 0:04" for a key moment's button. */
        marker: "{label} at {time}",
        shared: "Link copied",
        shareFailed: "Couldn't copy the link",
        /** The player's name for a screen reader: "Replay, 14 seconds". */
        label: "Replay, {seconds} seconds"
    },
    state: {
        offline: "Waiting for connection",
        error: "Couldn't reach the Ark. Your order is saved; I'll check again.",
        retry: "Check again"
    },
    circle: {
        loading: "Loading the circle…",
        /** The device's last copy, shown when there is no connection. */
        saved: "Saved copy",
        error: "Couldn't load {name}'s circle",
        tryAgain: "Try again",
        /** The Bond screen's band: "Circle", "See all", "Show less". */
        heading: "Circle",
        seeAll: "See all",
        showLess: "Show less",
        /** The closeness pips, for a screen reader when the server sent none: "Closeness: 3 of 4". */
        strength: "Closeness: {n} of {of}"
    },
    needs: {
        strip: "{name}'s needs",
        updated: "updated {age}",
        offline: "offline",
        close: "Close"
    },
    stack: {
        label: "While {name} was on the Ark",
        card: "Moment {n} of {total}",
        next: "Next",
        previous: "Back",
        close: "Close",
        /** STACK-FIX: a card's own button in the drawer's stack, and the drawer's row and dialog name. */
        talkTo: "Talk to {name}",
        away: "While you were away"
    },
    /**
     * ARK-PERIL: the countdown on a live danger warning ("42 min left to help"; `{time}` is the reader's own minutes), then "It's deciding now".
     * PERIL-CARD-LIVE: the status line under its title and the notice for a tap on a danger that has ended: `{time}` is how long it has been close
     * and `{ago}` how long ago it ended, both in the reader's own units ("1 hr 5 min", "12 min. ago").
     */
    peril: {
        timeLeft: "{time} left to help",
        deciding: "It's deciding now",
        stillClose: "Still close · for {time}",
        /** PREDATOR-LIVE: the same line for a quiet warning (the hunter may not come). */
        huntingNearby: "Hunting nearby · for {time}",
        rightNow: "Right now",
        ended: "Ended {ago}",
        endedNow: "Ended just now",
        over: "That danger is over"
    }
};

export type ArkCardWords = typeof ARK_CARD_WORDS_EN;

/** `{name}` and the like, filled; a key the template does not name is ignored, an unfilled one stays as written. */
export function fillCardWords(template: string, values: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}
