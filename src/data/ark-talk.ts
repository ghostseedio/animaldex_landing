import "server-only";
import type {SupabaseClient} from "@supabase/supabase-js";
import enMessages from "@/data/locales/en.json";
import {loadAppFeatureFlags} from "@/data/app-feature-flags";
import {getAppCapturesChecked} from "@/data/authenticated-app";
import {loadLocaleMessages} from "@/loaders/locale";
import {decodeAppFeatureFlags, isAppFeatureOn} from "@/lib/app-feature-flags";
import {arkTalkId, arkTalkWords, ARK_TALK_FLAG, type ArkTalkWords} from "@/lib/ark-talk";
import {isMissingArkFunction} from "@/lib/ark-story";
import {ARK_LIVES_SERVER_MAX, decodeArkCaptureLives} from "@/lib/ark-capture-lives";
import {arkTalkUnavailable, forwardArkTalkTurn} from "@/lib/ask-animaldex/ark-talk-proxy";
import {dedupeCurrentQuestion} from "@/lib/ask-animaldex/companion";
import {
    ASK_RESPONSE_HEADERS,
    askLanguageName,
    resolveAskHistory,
    resolveAskQuestion,
    resolveAskRequestId,
    resolveAskViewer
} from "@/lib/ask-animaldex/request";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {getSupabasePublicKey, getSupabaseUrl} from "@/lib/supabase-http";

/** The server's part of talking to other people's Ark animals: the switch, the reader, the words and the turn. */

export function arkTalkJson(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {status, headers: {"Content-Type": "application/json", ...ASK_RESPONSE_HEADERS}});
}

export async function arkSwitchOn(flag: string): Promise<boolean> {
    return isAppFeatureOn(await loadAppFeatureFlags(), flag);
}

export type ArkTalkReader = {client: SupabaseClient; userId: string};

/** The signed-in reader's own client, or null when signed out. */
export async function arkTalkReader(): Promise<ArkTalkReader | null> {
    const client = createSupabaseServerClient();
    if (!client) return null;
    const {data: {user}} = await client.auth.getUser();
    return user ? {client, userId: user.id} : null;
}

/**
 * Are visits open to this reader: the public switch, or, while it is off, the
 * tester list, which only `app_feature_flags_v1` asked with the reader's own
 * session answers (so it is never cached or shared).
 */
export async function arkTalkOn(reader?: ArkTalkReader | null): Promise<boolean> {
    if (await arkSwitchOn(ARK_TALK_FLAG)) return true;
    const who = reader === undefined ? await arkTalkReader() : reader;
    if (!who) return false;
    const {data} = await arkTalkRpc(who.client, "app_feature_flags_v1", {});
    return isAppFeatureOn(decodeAppFeatureFlags(data), ARK_TALK_FLAG);
}

export async function arkTalkWordsFor(locale: unknown): Promise<ArkTalkWords> {
    const code = typeof locale === "string" && /^[a-z]{2}$/i.test(locale) ? locale.toLowerCase() : "en";
    const own = await loadLocaleMessages(code).catch(() => null);
    return arkTalkWords(own?.askAnimalDex?.arkTalk, (enMessages as Record<string, any>).askAnimalDex.arkTalk);
}

/**
 * One RPC as the reader, answered as JSON. A function this database does not
 * have yet reads as `missing`, not as a failure.
 */
export async function arkTalkRpc(
    client: SupabaseClient,
    name: string,
    args: Record<string, unknown>
): Promise<{data: unknown; missing: boolean; failed: boolean}> {
    const {data, error} = await client.rpc(name, args);
    if (!error) return {data, missing: false, failed: false};
    const missing = isMissingArkFunction(error);
    if (!missing) console.warn(`[ark-talk] ${name} failed`, error.message.slice(0, 200));
    return {data: null, missing, failed: !missing};
}

export type ArkTalkOwnAnimal = {captureId: string; name: string; imageSrc: string | null};

/** The reader's own animals aboard the Ark, for the owner's one-by-one controls. */
export async function arkTalkOwnAnimals(client: SupabaseClient): Promise<ArkTalkOwnAnimal[] | null> {
    const {captures, failed} = await getAppCapturesChecked();
    if (failed) return null;
    const aboard: ArkTalkOwnAnimal[] = [];
    for (let at = 0; at < captures.length; at += ARK_LIVES_SERVER_MAX) {
        const part = captures.slice(at, at + ARK_LIVES_SERVER_MAX);
        const ids = part.map((capture) => capture.captureId.toLowerCase());
        const {data, missing, failed: unread} = await arkTalkRpc(client, "ark_capture_lives_v1", {p_capture_ids: ids});
        if (missing || unread) return null;
        const lives = decodeArkCaptureLives(data, ids);
        for (const capture of part) {
            const status = lives[capture.captureId.toLowerCase()]?.status;
            if (status === "alive" || status === "recovering") {
                aboard.push({captureId: capture.captureId.toLowerCase(), name: capture.displayName || capture.animalName, imageSrc: capture.imageSrc || null});
            }
        }
    }
    return aboard;
}

/**
 * `/api/ask/stream` with `ark_animal_id`: the turn belongs to the chat
 * function (`ark-talk-proxy.ts`). Nothing of this route's own runs for it, no
 * allowance, prompt or history.
 */
export async function arkTalkTurn(request: Request, body: Record<string, unknown>): Promise<Response> {
    if (!(await arkTalkOn())) return arkTalkUnavailable("off");
    const animalId = arkTalkId(body.ark_animal_id);
    if (!animalId) return arkTalkJson({error: "invalid_request"}, 400);
    const question = resolveAskQuestion(body.question);
    if (!question) return arkTalkJson({error: "invalid_question"}, 400);
    const viewer = await resolveAskViewer(request);
    if (!viewer.signedIn) return arkTalkJson({error: "sign_in_required"}, 401);

    const header = request.headers.get("authorization");
    const token = header?.startsWith("Bearer ")
        ? header.slice("Bearer ".length).trim()
        : (await createSupabaseServerClient()?.auth.getSession())?.data.session?.access_token;
    const url = getSupabaseUrl();
    const apiKey = getSupabasePublicKey();
    if (!token) return arkTalkJson({error: "sign_in_required"}, 401);
    if (!url || !apiKey) return arkTalkJson({error: "unavailable"}, 503);

    return forwardArkTalkTurn({
        animalId,
        speciesProfileId: arkTalkId(body.species_profile_id),
        question,
        history: dedupeCurrentQuestion(resolveAskHistory(body.history), question),
        languageName: askLanguageName(body.locale),
        requestId: resolveAskRequestId(body.requestId),
        payWithCredits: body.payWithCredits === true,
        countryCode: request.headers.get("cf-ipcountry")
    }, {url, apiKey, token, signal: request.signal});
}
