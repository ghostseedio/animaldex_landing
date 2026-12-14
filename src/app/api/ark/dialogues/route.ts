import {type NextRequest} from "next/server";
import {arkDialogueRead} from "@/data/ark-dialogues";
import {arkSwitchOn, arkTalkJson} from "@/data/ark-talk";
import {arkTalkId, ARK_DIALOGUES_FLAG} from "@/lib/ark-talk";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX = 40;

/**
 * GET ?animal=&limit= : the conversations one animal was in
 * (`ark_dialogues_for_animal_v1`); without `animal`, the newest of all
 * (`ark_dialogues_feed_v1`, `?before=` an ISO time for the next page).
 */
export async function GET(request: NextRequest) {
    if (!(await arkSwitchOn(ARK_DIALOGUES_FLAG))) return arkTalkJson({available: false});
    const params = request.nextUrl.searchParams;
    const limit = Math.min(MAX, Math.max(1, Math.floor(Number(params.get("limit")) || 12)));
    const animal = params.get("animal");
    if (animal !== null) {
        const animalId = arkTalkId(animal);
        return animalId
            ? arkDialogueRead(request, "ark_dialogues_for_animal_v1", {p_animal: animalId, p_limit: limit})
            : arkTalkJson({error: "invalid_request"}, 400);
    }
    const before = params.get("before");
    return arkDialogueRead(request, "ark_dialogues_feed_v1", {
        p_limit: limit,
        p_before: before && Number.isFinite(Date.parse(before)) ? new Date(before).toISOString() : null
    });
}
