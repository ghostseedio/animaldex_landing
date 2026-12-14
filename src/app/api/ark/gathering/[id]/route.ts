import {arkGatheringRead} from "@/data/ark-gathering";
import {arkTalkJson} from "@/data/ark-talk";
import {arkTalkId} from "@/lib/ark-talk";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET: one of the reader's gatherings (`ark_gathering_v1`). DELETE: forget it (`delete_ark_gathering_v1`). */
async function call(params: {id: string}, name: string) {
    const id = arkTalkId(params.id);
    return id ? arkGatheringRead(name, {p_id: id}) : arkTalkJson({error: "invalid_request"}, 400);
}

export async function GET(_request: Request, {params}: {params: {id: string}}) {
    return call(params, "ark_gathering_v1");
}

export async function DELETE(_request: Request, {params}: {params: {id: string}}) {
    return call(params, "delete_ark_gathering_v1");
}
