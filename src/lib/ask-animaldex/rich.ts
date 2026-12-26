/**
 * Rich answers on the web (docs/rich-chat/SPEC.md, sections 1.1 and 4.4),
 * the pure half: what a one-to-one turn says it can draw, how many
 * monospace characters fit across the reply column, and whether a reply
 * answered a real problem. Pure, so it is tested.
 */

import {ASK_RICH_COLUMNS_MAX, ASK_RICH_COLUMNS_MIN, askRichColumns} from "@/lib/ask-animaldex/prompt";
import {ASK_CHAT_BLOCK_VISUALS} from "@/lib/ask-animaldex/visuals";
import {ASK_SNAP_VISUAL} from "@/lib/ark-snap";
import {BOND_INTENT_VISUAL} from "@/lib/ask-animaldex/ark-bond-intent";
import {ARK_CARD_VISUAL} from "@/lib/ark-cards/turn";
import {SHOWCASE_VISUAL} from "@/lib/ask-animaldex/data-chart";
import {ORDER_CHIP_VISUAL} from "@/lib/ask-animaldex/next";
import {ARK_AROUND_VISUAL} from "@/lib/ask-animaldex/ark-around-prompt";
import {TALK_CHAT_VISUAL} from "@/lib/ask-animaldex/talk-chat";
import {ZOO_WAIT_VISUAL} from "@/lib/zoo-wait";

/**
 * `supported_visuals` for one turn: the owner's cards (`ownerVisuals`) on
 * their own chat, "step" on every other one-to-one turn (the chat draws a
 * public chat's step preview, `AskStepPreviewSection`; the server sets one only
 * for a client that says so), and "rich" on every one-to-one animal turn whose
 * column was measured. Calls never send it (the call's turns go as they always have).
 *
 * `chatBlocks` (off unless the chat says so): the chat supplies
 * `AnimalChatBlockContext`, so its replies draw the animal's Trial loops and
 * pictures (`animal-chat-blocks.tsx`, 2026-11-07); every one-to-one turn then
 * says "loop" and "image". Never on a call. "rich" stays last.
 *
 * `snap` (off unless the chat says so): the chat draws the animal's own still from
 * the Ark (ARK-SNAPS 2026-12-14, `animal-chat-blocks.tsx`), in either form of its
 * fence. Only the owner's own card chat says it (the server only offers one there,
 * and only while the switch and the tester gate are on); a public chat never does.
 * Needs `chatBlocks`. On a call too (SNAP-FIX 2026-12-19: the call screen draws it over the call). Before "next" and "rich".
 *
 * `intent` (Animal Bond, 12-15): the chat draws the animal's wish chip under a reply (`intent-chip.ts`) and sends its
 * tap to the Ark. Only the owner's own card chat says it; the server offers no wish (and the animal never speaks of a
 * button) to a client that does not. Never on a call. Before "next" and "rich".
 *
 * `nextChip` (3.4 C34-TALK, `next-chip.ts`): the chat draws the one "what's
 * next" chip under the newest reply, so every one-to-one turn says "next" and
 * the animal may offer one (the server's `done.next`). Never on a call; before
 * "rich", which stays last.
 */
/** VOICE-PARITY: the `supported_visuals` entry that says this call's screen draws cards beside the call (the server's voice-parity.ts). */
export const VOICE_CARDS_VISUAL = "voice_cards";

export function askTurnVisuals(params: {
    ownerVisuals: readonly string[] | null;
    richColumns: number | null | undefined;
    call?: boolean;
    chatBlocks?: boolean;
    snap?: boolean;
    intent?: boolean;
    nextChip?: boolean;
    /** 3.6 Ark cards (`ark_card`, lane WEB-CARDS): the owner's own chat draws them; the server drops the token for anyone else. */
    arkCard?: boolean;
    /**
     * SHOWCASE (2026-12-19): the chat draws real charts (`animaldex-datachart`, `data-chart.ts`), the lesson / domain / chart chips and
     * the choices under a bare @mention (`ark-mention-choices.ts`). Typed chat only, never a call.
     */
    showcase?: boolean;
    /** AROUND-ME (2026-12-19): the chat draws the `animaldex-around` block (who is around the animal, its day). Typed chat only. */
    around?: boolean;
    /**
     * VOICE-PARITY (owner 2026-12-22): this call's screen draws steps, Trials, the Warmup and (with `arkCard`) the Ark's cards beside
     * the call, so the server runs the loop on it as in the chat. A call only.
     */
    voiceCards?: boolean;
    /** The new Talk (`talk-chat.ts`): the owner's own card chat draws the animals a reply sends them on to and the lesson's new part; on a call too. */
    talk?: boolean;
    /** The zoo wait (`lib/zoo-wait.ts`): the owner's own card chat draws how long until its release in place of the message bar; on a call too. */
    zooWait?: boolean;
}): {supported_visuals?: string[]; text_columns?: number} {
    const visuals = [...(params.ownerVisuals ?? [])];
    if (!params.call && !visuals.includes("step")) visuals.push("step");
    if (params.chatBlocks && !params.call) {
        for (const name of ASK_CHAT_BLOCK_VISUALS) {
            if (!visuals.includes(name)) visuals.push(name);
        }
    }
    // SNAP-FIX (2026-12-19): the call screen shows a photo, view or film the animal sends over the call (`call-snap-media.tsx`), so a
    // call says "snap" too (and only that of the chat's pictures).
    if (params.chatBlocks && params.snap && !visuals.includes(ASK_SNAP_VISUAL)) visuals.push(ASK_SNAP_VISUAL);
    if (params.intent && !params.call && !visuals.includes(BOND_INTENT_VISUAL)) visuals.push(BOND_INTENT_VISUAL);
    if (params.nextChip && !params.call && !visuals.includes("next")) visuals.push("next");
    if (params.arkCard && (!params.call || params.voiceCards) && !visuals.includes(ARK_CARD_VISUAL)) visuals.push(ARK_CARD_VISUAL);
    if (params.call && params.voiceCards && !visuals.includes(VOICE_CARDS_VISUAL)) visuals.push(VOICE_CARDS_VISUAL);
    if (params.showcase && !params.call && !visuals.includes(SHOWCASE_VISUAL)) visuals.push(SHOWCASE_VISUAL);
    // CHAT-TUNE: a real order as the one next chip ("Hide in the reeds"), for a chat that draws both the chip and the showcase.
    if (params.showcase && params.nextChip && !params.call && !visuals.includes(ORDER_CHIP_VISUAL)) visuals.push(ORDER_CHIP_VISUAL);
    if (params.around && !params.call && !visuals.includes(ARK_AROUND_VISUAL)) visuals.push(ARK_AROUND_VISUAL);
    if (params.talk && !visuals.includes(TALK_CHAT_VISUAL)) visuals.push(TALK_CHAT_VISUAL);
    if (params.zooWait && !visuals.includes(ZOO_WAIT_VISUAL)) visuals.push(ZOO_WAIT_VISUAL);
    const rich = !params.call && typeof params.richColumns === "number" && Number.isFinite(params.richColumns);
    if (rich) visuals.push("rich");
    return {
        ...(visuals.length > 0 ? {supported_visuals: visuals} : {}),
        ...(rich ? {text_columns: askRichColumns(params.richColumns)} : {})
    };
}

/**
 * What a debate's stream says it draws (2026-11-07): its bubbles draw
 * markdown, text diagrams and tables (`AskReplyBubbles`), so the apps'
 * function lets the turns draw a little ("rich"; its
 * `animalGroupDrawingRules`), with the column's width when the page measured it.
 */
export function askDebateVisuals(textColumns: unknown): {supported_visuals: string[]; text_columns?: number} {
    const measured = typeof textColumns === "number" && Number.isFinite(textColumns);
    return {supported_visuals: ["rich"], ...(measured ? {text_columns: askRichColumns(textColumns)} : {})};
}

/**
 * How many characters of the diagram font fit across a width: the floor of
 * the width over the advance of "M", clamped to what the server takes.
 * `advance` is null (or zero) before the font could be measured: then the
 * width is read at 13 px JetBrains Mono's 7.8 px.
 */
/** The diagram font's advance at the panel's size: JetBrains Mono's fixed 600/1000 em at 13 px (WEB-16). */
export const ASK_DIAGRAM_ADVANCE_PX = 13 * 0.6;

export function askTextColumns(width: number, advance: number | null = null): number {
    const step = advance && advance > 0 ? advance : ASK_DIAGRAM_ADVANCE_PX;
    const columns = Math.floor(Math.max(0, width) / step);
    return Math.min(ASK_RICH_COLUMNS_MAX, Math.max(ASK_RICH_COLUMNS_MIN, columns));
}

/**
 * A reply that answered a real problem: it holds a heading or a numbered
 * list, which the rich rules keep for problems, decisions and plans and
 * never put in a hello or small talk (SPEC section 4.4). Read from the
 * reply's structure, never from its words. Fenced blocks don't count.
 */
export function askReplyIsRealProblem(text: string): boolean {
    let inFence = false;
    for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
        const line = raw.trim();
        if (line.startsWith("```")) {
            inFence = !inFence;
            continue;
        }
        if (inFence) continue;
        if (/^#{1,6}\s+\S/.test(line)) return true;
        if (/^\d{1,2}[.)]\s+\S/.test(line)) return true;
    }
    return false;
}

/**
 * What Copy puts on the clipboard (SPEC section 1.4): the reply's own
 * markdown, its headings, tables and text diagrams as written, without the
 * fenced `animaldex-*` blocks (the hidden cards and the drawings' JSON).
 */
export function askCopyText(raw: string): string {
    return raw
        .replace(/\r\n/g, "\n")
        .replace(/```animaldex-[\w-]*[^\n]*\n[\s\S]*?(```|$)/g, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}
