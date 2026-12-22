/**
 * A photo, view or film on a call (SNAP-FIX 2026-12-19, iOS `AssistantSnapSpec.firstBlock(inReply:)`): the animal's answer on a
 * call may carry one `animaldex-snap` fence; the call screen draws it over the call (top right) and the chat keeps it with the
 * reply. This reads the first one out of the answer's text. Pure.
 */

import {decodeAskVisual, type AskSnapSpec} from "@/lib/ask-animaldex/visuals";

const OPENER = "```animaldex-snap";

/** The first photo block in a whole reply, or null (no fence, an unfinished one, or one that names no snap). */
export function firstSnapSpecInReply(reply: string | null | undefined): AskSnapSpec | null {
    if (!reply) return null;
    const start = reply.indexOf(OPENER);
    if (start < 0) return null;
    const rest = reply.slice(start + OPENER.length);
    const end = rest.indexOf("```");
    if (end < 0) return null;
    const visual = decodeAskVisual("animaldex-snap", rest.slice(0, end).trim());
    return visual?.kind === "snap" ? visual.spec : null;
}
