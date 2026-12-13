import {type NextRequest} from "next/server";
import {arkSwitchOn, arkTalkJson, arkTalkReader, arkTalkRpc, arkTalkWordsFor} from "@/data/ark-talk";
import {arkTalkId, ARK_TALK_FLAG} from "@/lib/ark-talk";
import {createSupabasePublicClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET ?animal=<ark animal id>&locale=: may this reader talk to that animal
 * (`ark_talk_open_v1`), with the words the chat is shown in: `{open, words}`
 * (`lib/ark-talk.ts`). Signed out it answers `sign_in_required`, with the
 * animal's public header where the database gives it. With the switch off, or
 * before the function exists, the answer is `off`.
 */
export async function GET(request: NextRequest) {
    const animalId = arkTalkId(request.nextUrl.searchParams.get("animal"));
    if (!animalId) return arkTalkJson({error: "invalid_request"}, 400);
    const words = await arkTalkWordsFor(request.nextUrl.searchParams.get("locale"));
    const closed = (reason: string, row: unknown = null) => arkTalkJson({
        open: {...(row && typeof row === "object" ? row : {}), animal_id: animalId, can_talk: false, reason},
        words
    });
    if (!(await arkSwitchOn(ARK_TALK_FLAG))) return closed("off");

    const reader = await arkTalkReader();
    if (!reader) {
        // Not granted to anon everywhere: a refusal still says "sign in".
        const answer = await createSupabasePublicClient()?.rpc("ark_talk_open_v1", {p_animal: animalId});
        return closed("sign_in_required", answer?.data);
    }
    const {data, missing, failed} = await arkTalkRpc(reader.client, "ark_talk_open_v1", {p_animal: animalId});
    if (missing) return closed("off");
    if (failed || !data || typeof data !== "object") return arkTalkJson({error: "unavailable"}, 502);
    return arkTalkJson({open: data, words});
}
