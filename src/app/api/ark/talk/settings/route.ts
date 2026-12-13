import {arkSwitchOn, arkTalkJson, arkTalkOwnAnimals, arkTalkReader, arkTalkRpc} from "@/data/ark-talk";
import {arkTalkId, ARK_TALK_FLAG} from "@/lib/ark-talk";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The owner's say over visitors (`ark_talk_settings_v1` and its three
 * setters, which answer the settings). GET reads them; GET `?animals=1` lists
 * the reader's animals aboard, read only when they open the list. POST changes one:
 * `{enabled}` for all their animals, `{digestEnabled}` for the daily line,
 * `{captureId, allow}` for one animal.
 */
async function withReader(run: (reader: NonNullable<Awaited<ReturnType<typeof arkTalkReader>>>) => Promise<Response>) {
    if (!(await arkSwitchOn(ARK_TALK_FLAG))) return arkTalkJson({available: false});
    const reader = await arkTalkReader();
    return reader ? run(reader) : arkTalkJson({error: "sign_in_required"}, 401);
}

async function answer(reader: NonNullable<Awaited<ReturnType<typeof arkTalkReader>>>, name: string, args: Record<string, unknown>) {
    const {data, missing, failed} = await arkTalkRpc(reader.client, name, args);
    if (missing) return arkTalkJson({available: false});
    return failed || !data || typeof data !== "object"
        ? arkTalkJson({error: "unavailable"}, 502)
        : arkTalkJson({available: true, settings: data});
}

export async function GET(request: Request) {
    if (new URL(request.url).searchParams.get("animals") === "1") {
        return withReader(async (reader) => {
            const animals = await arkTalkOwnAnimals(reader.client);
            return animals ? arkTalkJson({available: true, animals}) : arkTalkJson({error: "unavailable"}, 502);
        });
    }
    return withReader((reader) => answer(reader, "ark_talk_settings_v1", {}));
}

export async function POST(request: Request) {
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const captureId = arkTalkId(body?.captureId);
    const change: [string, Record<string, unknown>] | null = captureId && typeof body?.allow === "boolean"
        ? ["ark_talk_set_animal_v1", {p_capture: captureId, p_allow: body.allow}]
        : typeof body?.enabled === "boolean"
            ? ["ark_talk_set_global_v1", {p_enabled: body.enabled}]
            : typeof body?.digestEnabled === "boolean"
                ? ["ark_talk_set_digest_v1", {p_enabled: body.digestEnabled}]
                : null;
    if (!change) return arkTalkJson({error: "invalid_request"}, 400);
    return withReader((reader) => answer(reader, change[0], change[1]));
}
