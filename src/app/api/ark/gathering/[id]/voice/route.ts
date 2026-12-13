import {arkGatheringForward, arkGatheringRead} from "@/data/ark-gathering";
import {arkTalkJson} from "@/data/ark-talk";
import {arkTalkId} from "@/lib/ark-talk";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The first listener's clips are made while they wait.
export const maxDuration = 120;

/**
 * A gathering's voices. GET is the price (`ark_gathering_voice_quote_v1`);
 * POST `{requestId}` unlocks and returns them (the chat function's `voice`),
 * which charges once per request id and is free where the database says so.
 */
export async function GET(_request: Request, {params}: {params: {id: string}}) {
    const id = arkTalkId(params.id);
    return id ? arkGatheringRead("ark_gathering_voice_quote_v1", {p_id: id}) : arkTalkJson({error: "invalid_request"}, 400);
}

export async function POST(request: Request, {params}: {params: {id: string}}) {
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const id = arkTalkId(params.id);
    const requestId = arkTalkId(body?.requestId);
    if (!id || !requestId) return arkTalkJson({error: "invalid_request"}, 400);
    return arkGatheringForward(request, {action: "voice", gatheringId: id, requestId});
}
