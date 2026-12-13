import {type NextRequest} from "next/server";
import {arkSwitchOn, arkTalkJson, arkTalkReader, arkTalkRpc} from "@/data/ark-talk";
import {arkTalkId, arkTalkThreadRows, ARK_TALK_FLAG} from "@/lib/ark-talk";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The reader's own conversation with another person's Ark animal. GET
 * ?animal= reads it (`ark_talk_thread_v1`); DELETE ?animal= removes it
 * (`delete_ark_talk_thread_v1`). It is kept apart from their own animals'
 * chats and is only ever theirs.
 */
async function turn(request: NextRequest, run: (context: {animalId: string; reader: NonNullable<Awaited<ReturnType<typeof arkTalkReader>>>}) => Promise<Response>) {
    const animalId = arkTalkId(request.nextUrl.searchParams.get("animal"));
    if (!animalId) return arkTalkJson({error: "invalid_request"}, 400);
    if (!(await arkSwitchOn(ARK_TALK_FLAG))) return arkTalkJson({available: false, messages: []});
    const reader = await arkTalkReader();
    if (!reader) return arkTalkJson({error: "sign_in_required"}, 401);
    return run({animalId, reader});
}

export async function GET(request: NextRequest) {
    return turn(request, async ({animalId, reader}) => {
        const {data, missing, failed} = await arkTalkRpc(reader.client, "ark_talk_thread_v1", {p_animal: animalId, p_limit: 60});
        if (failed) return arkTalkJson({error: "unavailable"}, 502);
        return arkTalkJson({available: !missing, messages: arkTalkThreadRows(data)});
    });
}

export async function DELETE(request: NextRequest) {
    return turn(request, async ({animalId, reader}) => {
        const {missing, failed} = await arkTalkRpc(reader.client, "delete_ark_talk_thread_v1", {p_animal: animalId});
        return failed || missing ? arkTalkJson({error: "unavailable"}, 502) : arkTalkJson({ok: true});
    });
}
