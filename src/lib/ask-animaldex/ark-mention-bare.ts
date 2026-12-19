/**
 * A bare @mention in the web chat (SHOWCASE, owner 2026-12-19, his crab chat: he sent only "@GreatEgret" and got a story line and the generic
 * chips). The web twin of the apps' wiring in generate-applied-insight (the `bareMention` branch of the orders block): when the message is
 * nothing but @mentions, no order was made, and the person's own animal is aboard, the animal gives its own one-line take on that animal
 * (what it is to it, how far it is) and asks what they want it to do about it; the choices come as `done.mention_choices`
 * (`src/lib/ark-mention-choices.ts` is the wire type the chat draws). "Bare" is structural (isBareMention), never a word list.
 *
 * The distance is the chat's own measure on the Ark's atlas (`ark-orders/reach.ts`); without it (the engine's order_reach switch off, another
 * world, the atlas not readable in time) the choices come without a distance, and the acts that need reaching the animal are all offered.
 */
import type {Atlas} from "@/ark-scene/positions/positions";
import {reachEnds, type MentionRead} from "@/lib/ask-animaldex/ark-orders/mentions";
import {isBareMention, mentionChoiceLines, mentionChoices, mentionHintTexts, mentionRelation, type MentionChoices} from "@/lib/ask-animaldex/ark-orders/mention-choices";
import {HINT_ORDER_ACT, type MentionHintAct} from "@/lib/ask-animaldex/ark-orders/mention-hints";
import {measureReach, type MentionReach} from "@/lib/ask-animaldex/ark-orders/reach";

const MENTION_HINT_ACTS = Object.keys(HINT_ORDER_ACT) as MentionHintAct[];

export type BareMentionInput = {
    /** The database's read of the mentioned cards (null: none, off, or unreadable). */
    read: MentionRead | null;
    question: string;
    /** The build says "showcase", typed chat. */
    drawsShowcase: boolean;
    /** The owner's own card thread, the animal aboard and alive, nothing sensitive, no hello. */
    eligible: boolean;
    /** The checked account's Ark animal: the read must be about it. */
    actorAnimalId: string | null;
    /** An order was judged this turn: not a bare mention. */
    orderMade: boolean;
    befriend: boolean;
    userId: string;
    admin: Parameters<typeof mentionHintTexts>[0];
    atlas: Promise<Atlas | null> | null;
    level: Promise<number | null> | null;
};

/** The choices and the animal's lines for this turn, or null when the message is not a bare mention (or cannot be answered as one). */
export async function bareMentionChoices(input: BareMentionInput): Promise<{choices: MentionChoices; lines: string[]} | null> {
    const read = input.read;
    if (!read || read.targets.length === 0 || !input.drawsShowcase || !input.eligible || input.orderMade) return null;
    if (!input.actorAnimalId || read.actor.animalId !== input.actorAnimalId) return null;
    if (!isBareMention(input.question, read.targets.map((target) => target.token))) return null;
    const target = read.targets[0];
    const atlas = input.atlas ? await input.atlas.catch(() => null) : null;
    const ends = atlas ? reachEnds(read, target) : null;
    let reach: MentionReach | null = null;
    if (atlas && ends) {
        try {
            reach = measureReach(atlas, ends.from, ends.to, input.level ? await input.level.catch(() => null) : null);
        } catch {
            reach = null;
        }
    }
    // (The person's words for every hint act, one read; the pair's own acts are chosen in mentionChoices.)
    const texts = target.state === "here" ? await mentionHintTexts(input.admin, input.userId, MENTION_HINT_ACTS) : {};
    const choices = mentionChoices({read, target, befriend: input.befriend, reach, texts});
    return {choices, lines: mentionChoiceLines({target, relation: mentionRelation(read.actor.slug, target.slug), choices})};
}
