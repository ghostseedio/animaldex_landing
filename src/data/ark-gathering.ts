import "server-only";
import enMessages from "@/data/locales/en.json";
import {isArkSiteLanguage} from "@/lib/ark-languages";
import {getArkMessages} from "@/loaders/ark-words";
import {loadLocaleMessages} from "@/loaders/locale";
import {arkSwitchOn, arkTalkJson, arkTalkReader, arkTalkRpc, type ArkTalkReader} from "@/data/ark-talk";
import {decodeAppFeatureFlags, isAppFeatureOn} from "@/lib/app-feature-flags";
import {arkGatheringWords, ARK_GATHERINGS_FLAG, type ArkGatheringWords} from "@/lib/ark-gathering";
import {forwardArkGathering, type ArkGatheringTurn} from "@/lib/ask-animaldex/ark-gathering-proxy";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {getSupabasePublicKey, getSupabaseUrl} from "@/lib/supabase-http";

/** The server's part of Ark gatherings: the switch, the words, the reads and the pass-through to the chat function. */

/**
 * The public switch, or, while it is off, the tester list, which only
 * `app_feature_flags_v1` asked with the reader's own session answers.
 */
export async function arkGatheringOn(reader: ArkTalkReader | null): Promise<boolean> {
    if (await arkSwitchOn(ARK_GATHERINGS_FLAG)) return true;
    if (!reader) return false;
    const {data} = await arkTalkRpc(reader.client, "app_feature_flags_v1", {});
    return isAppFeatureOn(decodeAppFeatureFlags(data), ARK_GATHERINGS_FLAG);
}

export async function arkGatheringWordsFor(locale: unknown): Promise<ArkGatheringWords> {
    // Any app language (the en/id site files, or an Ark bundle), English key by key where a word is missing.
    const {language, messages} = await getArkMessages(typeof locale === "string" && locale ? locale : "en").catch(() => ({language: "en" as const, messages: null}));
    const english = enMessages as Record<string, unknown>;
    // The round arrow's name is the chat's own, which only the site's files hold.
    const site = language !== "en" && isArkSiteLanguage(language) ? await loadLocaleMessages(language).catch(() => null) : null;
    const wordsOf = (gathering: unknown, chat: unknown) => ({
        ...(gathering as Record<string, unknown> | undefined),
        latestMessages: (chat as Record<string, unknown> | undefined)?.latestMessages
    });
    return arkGatheringWords(wordsOf(messages?.arkGathering, (site as Record<string, unknown> | null)?.askAnimalDex), wordsOf(english.arkGathering, english.askAnimalDex));
}

/** One of the reader's own gathering functions, as `{available, data}`. */
export async function arkGatheringRead(name: string, args: Record<string, unknown>): Promise<Response> {
    const reader = await arkTalkReader();
    if (!reader) return arkTalkJson({error: "sign_in_required"}, 401);
    if (!(await arkGatheringOn(reader))) return arkTalkJson({available: false});
    const {data, missing, failed} = await arkTalkRpc(reader.client, name, args);
    if (failed) return arkTalkJson({error: "unavailable"}, 502);
    return missing ? arkTalkJson({available: false}) : arkTalkJson({available: true, data});
}

/** One turn to the chat function with the reader's own token. It gates itself; the web only needs the session. */
export async function arkGatheringForward(request: Request, turn: ArkGatheringTurn): Promise<Response> {
    const reader = await arkTalkReader();
    if (!reader) return arkTalkJson({error: "sign_in_required"}, 401);
    if (!(await arkGatheringOn(reader))) return arkTalkJson({ok: true, result: null, reason: "off"});
    const token = (await createSupabaseServerClient()?.auth.getSession())?.data.session?.access_token;
    const url = getSupabaseUrl();
    const apiKey = getSupabasePublicKey();
    if (!token) return arkTalkJson({error: "sign_in_required"}, 401);
    if (!url || !apiKey) return arkTalkJson({error: "unavailable"}, 503);
    return forwardArkGathering(turn, {url, apiKey, token, signal: request.signal});
}
