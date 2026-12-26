/**
 * `call_prepare` on the stream route (CALL-FAST, `call-shelf.ts`): who may have a call's reads made ahead, and what goes back to the page.
 *
 * Server only.
 */
import {createSupabaseServerClient, createSupabaseServiceClient} from "@/lib/supabase/server";
import {askCallsOffered} from "@/lib/ask-animaldex/call-gate";
import {resolveAskSubject, resolveAskViewer, resolveUtcOffset} from "@/lib/ask-animaldex/request";
import {loadAgeBand} from "@/lib/ask-animaldex/age-band";
import {chatsClosed} from "@/lib/ask-animaldex/closed-chats";
import {callPrepareOn, CALL_SHELF_FRESH_MS, callShelfKey, callShelves, callSignIns} from "@/lib/ask-animaldex/call-shelf";
import {callHum, callHumOn, type CallHum} from "@/lib/ask-animaldex/call-hum";
import {googleCallKey, googleCallVoice} from "@/lib/ask-animaldex/call-voice-google";
import {googleVoiceSession} from "@/lib/ask-animaldex/google-voice-stream";

export type CallPrepareAnswer = {prepared: boolean; hum_on?: boolean; hum?: CallHum};

/** The token this request signs in with, read from the request or its cookie: no call to the server. */
export async function callAccessToken(request: Request): Promise<string | null> {
    const header = request.headers.get("authorization");
    if (header?.startsWith("Bearer ")) return header.slice("Bearer ".length).trim() || null;
    try {
        const session = await createSupabaseServerClient()?.auth.getSession();
        return session?.data.session?.access_token ?? null;
    } catch {
        return null;
    }
}

/**
 * Before anything is read for a `call_prepare`. Null: go on and read. Else the answer: nothing is to be read (switched off, not signed in,
 * not a call, under 13, chats closed there), or the reads are here already.
 */
export async function callPrepareGate(request: Request, body: Record<string, unknown>): Promise<CallPrepareAnswer | null> {
    const no = {prepared: false};
    if (!callPrepareOn(process.env.CALL_PREPARE) || body.ark_animal_id !== undefined) return no;
    const subject = resolveAskSubject(body.subject);
    if (subject.scope !== "species") return no;
    const token = await callAccessToken(request);
    const known = token ? callSignIns.find(token) : null;
    const viewer = await resolveAskViewer(request, known);
    const service = createSupabaseServiceClient();
    if (!service || !viewer.userId || !askCallsOffered(viewer.signedIn)) return no;
    if (token && !known) callSignIns.note(token, viewer.userId, viewer.isPro);
    // Asked twice for the same words: the reads are here already.
    const shelf = callShelves.find(callShelfKey({userId: viewer.userId, captureId: subject.captureId, slug: subject.slug, language: body.locale}));
    if (shelf && body.wants_hum !== true && (shelf.age ?? Infinity) < CALL_SHELF_FRESH_MS) return {prepared: true, hum_on: callHumOn(process.env.CALL_HUM)};
    const [ageBand, closed] = await Promise.all([
        loadAgeBand(service, viewer.userId),
        chatsClosed(service, viewer.userId, {clock: resolveUtcOffset(body.utc_offset_minutes), country: request.headers.get("cf-ipcountry")})
    ]);
    return ageBand === "under_13" || closed ? no : null;
}

/** The answer once the reads are in: the "Hmm" switch, and its takes where they were asked for. Also opens the voice's connection. */
export async function callPrepareAnswer(params: {voiceKey: string | null; locale: unknown; wantsHum: boolean}): Promise<CallPrepareAnswer> {
    const humOn = callHumOn(process.env.CALL_HUM);
    const apiKey = googleCallKey();
    // Only where this animal's calls are spoken by Google, in this language.
    const google = apiKey && params.voiceKey ? googleCallVoice(params.voiceKey, typeof params.locale === "string" ? params.locale : null) : null;
    if (!apiKey || !google) return {prepared: true, hum_on: humOn};
    try {
        if (process.env.CALL_VOICE_STREAM?.trim().toLowerCase() !== "off") googleVoiceSession();
    } catch {
        // The first sentence opens it then.
    }
    const hum = humOn && params.wantsHum ? await callHum({voiceKey: params.voiceKey!, apiKey}) : null;
    return {prepared: true, hum_on: humOn, ...(hum ? {hum} : {})};
}
