import {type NextRequest} from "next/server";
import {arkGatheringForward, arkGatheringRead} from "@/data/ark-gathering";
import {arkTalkJson} from "@/data/ark-talk";
import {arkTalkId} from "@/lib/ark-talk";
import {ARK_GATHERING_QUESTION_MAX} from "@/lib/ark-gathering";
import {askLanguageName, resolveAskRequestId, resolveUtcOffset} from "@/lib/ask-animaldex/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Up to eight turns, one after another.
export const maxDuration = 300;

/** GET: the reader's earlier gatherings (`ark_gatherings_v1`). */
export async function GET() {
    return arkGatheringRead("ark_gatherings_v1", {p_limit: 10});
}

/**
 * POST `{action: "candidates"|"start", kind, animalId|captureId, animalIds?,
 * question?, locale, requestId?, payWithCredits?}`: who can come, or the talk
 * itself as an event stream (`lib/ask-animaldex/ark-gathering-proxy.ts`).
 */
export async function POST(request: NextRequest) {
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const action = body?.action === "candidates" || body?.action === "start" ? body.action : null;
    const animalId = arkTalkId(body?.animalId);
    const captureId = arkTalkId(body?.captureId);
    if (!body || !action || (!animalId && !captureId)) return arkTalkJson({error: "invalid_request"}, 400);
    const kind = body.kind === "ask" ? "ask" as const : "gather" as const;
    const question = kind === "ask" && typeof body.question === "string" ? body.question.trim().slice(0, ARK_GATHERING_QUESTION_MAX) : "";
    if (action === "start" && kind === "ask" && !question) return arkTalkJson({error: "missing_user_question"}, 400);
    return arkGatheringForward(request, {
        action,
        kind,
        animalId,
        captureId,
        animalIds: Array.isArray(body.animalIds) ? body.animalIds.map(arkTalkId).filter((id): id is string => id !== null).slice(0, 3) : [],
        question,
        languageName: askLanguageName(body.locale),
        requestId: resolveAskRequestId(body.requestId),
        payWithCredits: body.payWithCredits === true,
        countryCode: request.headers.get("cf-ipcountry"),
        utcOffsetMinutes: resolveUtcOffset(body.utc_offset_minutes),
        live: body.live === true
    });
}
