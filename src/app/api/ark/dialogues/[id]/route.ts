import {type NextRequest} from "next/server";
import {arkDialogueRead} from "@/data/ark-dialogues";
import {arkSwitchOn, arkTalkJson} from "@/data/ark-talk";
import {arkTalkId, ARK_DIALOGUES_FLAG} from "@/lib/ark-talk";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET: one conversation, line by line, with its audio once voiced (`ark_dialogue_v1`). */
export async function GET(request: NextRequest, {params}: {params: {id: string}}) {
    if (!(await arkSwitchOn(ARK_DIALOGUES_FLAG))) return arkTalkJson({available: false});
    const id = arkTalkId(params.id);
    return id ? arkDialogueRead(request, "ark_dialogue_v1", {p_id: id}) : arkTalkJson({error: "invalid_request"}, 400);
}
