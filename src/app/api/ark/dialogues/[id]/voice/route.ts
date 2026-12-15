import {arkSwitchOn, arkTalkJson, arkTalkReader, arkTalkRpc} from "@/data/ark-talk";
import {arkTalkId, ARK_DIALOGUE_VOICES_FLAG} from "@/lib/ark-talk";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * A conversation's voices. GET is the price (`ark_dialogue_voice_quote_v1`);
 * POST `{requestId}` unlocks them (`ark_dialogue_voice_v1`), which charges
 * once per request id and is free where the database says so. While they are
 * being made the player reads the conversation again.
 */
async function answer(params: {id: string}, name: string, args: (id: string) => Record<string, unknown> | null) {
    if (!(await arkSwitchOn(ARK_DIALOGUE_VOICES_FLAG))) return arkTalkJson({available: false});
    const id = arkTalkId(params.id);
    const input = id ? args(id) : null;
    if (!input) return arkTalkJson({error: "invalid_request"}, 400);
    const reader = await arkTalkReader();
    if (!reader) return arkTalkJson({error: "sign_in_required"}, 401);
    const {data, missing, failed} = await arkTalkRpc(reader.client, name, input);
    if (failed) return arkTalkJson({error: "unavailable"}, 502);
    return missing ? arkTalkJson({available: false}) : arkTalkJson({available: true, data});
}

export async function GET(_request: Request, {params}: {params: {id: string}}) {
    return answer(params, "ark_dialogue_voice_quote_v1", (id) => ({p_id: id}));
}

export async function POST(request: Request, {params}: {params: {id: string}}) {
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const requestId = arkTalkId(body?.requestId);
    return answer(params, "ark_dialogue_voice_v1", (id) => (requestId ? {p_id: id, p_request: requestId} : null));
}
