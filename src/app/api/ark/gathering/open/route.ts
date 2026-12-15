import {type NextRequest} from "next/server";
import {arkGatheringOn, arkGatheringWordsFor} from "@/data/ark-gathering";
import {arkTalkJson, arkTalkReader, arkTalkRpc} from "@/data/ark-talk";
import {arkTalkId} from "@/lib/ark-talk";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET ?animal=<ark animal id> or ?capture=<capture id>, &locale=: may this
 * reader's animal gather (`ark_gathering_open_v1`), with the words the sheet is
 * shown in: `{open, words}`.
 */
export async function GET(request: NextRequest) {
    const animal = arkTalkId(request.nextUrl.searchParams.get("animal"));
    const capture = arkTalkId(request.nextUrl.searchParams.get("capture"));
    if (!animal && !capture) return arkTalkJson({error: "invalid_request"}, 400);
    const words = await arkGatheringWordsFor(request.nextUrl.searchParams.get("locale"));
    const closed = (reason: string) => arkTalkJson({open: {can_gather: false, reason}, words});
    const reader = await arkTalkReader();
    if (!reader) return closed("sign_in_required");
    if (!(await arkGatheringOn(reader))) return closed("off");
    const {data, missing, failed} = await arkTalkRpc(reader.client, "ark_gathering_open_v1", animal ? {p_animal: animal} : {p_capture: capture});
    if (missing) return closed("off");
    if (failed || !data || typeof data !== "object") return arkTalkJson({error: "unavailable"}, 502);
    return arkTalkJson({open: data, words});
}
