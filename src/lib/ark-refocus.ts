/**
 * REFOCUS (owner 2026-12-20; owner 2026-12-21: "i can't seem to find my crow, the focus on current animal button disappeared"):
 * what the "Back to {name}" chip (`ark-scene/refocus-chip.ts`) shows, decided without the scene so it can be tested.
 *
 * The chat's animal is the one the viewer is with. While a chat is open the chip is about THAT animal and nobody else's:
 *
 *   - It never falls back to another animal because the chat's is not in the scene yet (the other island's, before the
 *     town has joined): it shows with the name the page gave (`hint`), and a tap asks the page's selection to fly there
 *     (it waits for the island, as any pick of a town animal does).
 *   - The director no longer hides it. The director (Watch, or a tapped "Now" line's watch) holds the camera on other
 *     animals for as long as it runs: that is exactly when the viewer has lost the animal. With a chat open the chip looks
 *     where the animal is as ever (a flight only keeps it as it is, no "away" clock running), and its tap stops the director.
 *   - An animal asleep out of sight (a den, a burrow, a building: placed, not drawn) is said plainly ("Crow · Asleep")
 *     instead of pointing an arrow at an empty patch of ground, when the page has its words.
 */

export type RefocusBusyFacts = {
    /** A chat is open: the chip is pinned to its animal. */
    chat: boolean;
    flight: boolean;
    arriving: boolean;
    opening: boolean;
    replay: boolean;
    recording: boolean;
    /** The director (Watch) runs, or a seen act is being watched. */
    directing: boolean;
};

/** "hide": nothing is offered now. "keep": the chip stays as it is and no clock runs. null: look at where the animal is. */
export type RefocusBusy = "hide" | "keep" | null;

export function refocusBusy(facts: RefocusBusyFacts): RefocusBusy {
    // (A replay, a recording and the opening move the camera on their own: no chip, with or without a chat.)
    if (facts.replay || facts.recording || facts.opening) return "hide";
    if (facts.flight || facts.arriving) return facts.chat ? "keep" : "hide";
    // (The director on: with a chat open that is when the animal has been lost, so the chip looks where it is as ever.)
    if (facts.directing) return facts.chat ? null : "hide";
    return null;
}

export type RefocusAnimal = {id: string; name: string; icon: string | null};

export type RefocusPicked = RefocusAnimal & {
    /** In the scene now. False: not placed in it yet (the other island's before the town has joined, or not drawn at all). */
    placed: boolean;
};

export type RefocusTargetFacts = {
    /** The animal of the chat that is open, or null (none). */
    chatId: string | null;
    /** The chat's animal as the scene has it, or null when it has none. */
    chat: RefocusAnimal | null;
    /** What the page said of it (its name and icon), for when the scene has none. */
    hint: RefocusAnimal | null;
    /** The animal steered, followed or selected, as the scene has it. */
    fallback: RefocusAnimal | null;
};

/**
 * The animal the chip is for. With a chat open: that animal, in the scene or not; never a stand-in. Without one: the one
 * steered, followed or selected.
 */
export function refocusTarget(facts: RefocusTargetFacts): RefocusPicked | null {
    if (facts.chatId) {
        if (facts.chat) return {...facts.chat, placed: true};
        if (facts.hint && facts.hint.id === facts.chatId) return {...facts.hint, placed: false};
        return null;
    }
    return facts.fallback ? {...facts.fallback, placed: true} : null;
}

export type RefocusFaceFacts = {
    /** "Back to {name}". */
    template: string;
    name: string;
    /** What it is doing, in the page's words ("Asleep"), when the page has said. */
    where: string | null;
    /** Placed in the scene but not drawn, and asleep: nothing to see where it is. */
    hiddenAsleep: boolean;
    /** In the scene now: where it is can be pointed at. Not yet: no arrow, the tap flies there once it can. */
    placed: boolean;
};

export type RefocusFace = {text: string; arrow: boolean};

/** The chip's words: "Back to Crow" with an arrow toward it, or "Crow · Asleep" without one where there is nothing to point at. */
export function refocusFace(facts: RefocusFaceFacts): RefocusFace {
    const where = facts.where?.trim() ?? "";
    if (facts.hiddenAsleep && where) return {text: `${facts.name} · ${where}`, arrow: false};
    return {text: facts.template.replace("{name}", facts.name), arrow: facts.placed};
}
