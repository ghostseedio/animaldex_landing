import "server-only";
import {NextResponse, type NextRequest} from "next/server";
import {arkTalkJson, arkTalkRpc} from "@/data/ark-talk";
import enMessages from "@/data/locales/en.json";
import {getArkMessages} from "@/loaders/ark-words";
import {arkDialogueWords, type ArkDialogueWords} from "@/lib/ark-dialogue";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabasePublicClient, createSupabaseServerClient} from "@/lib/supabase/server";

/** The player's and the strip's words (`arkDialogue` in the locale file), English where the locale lacks one. */
export async function arkDialogueWordsFor(locale: unknown): Promise<ArkDialogueWords> {
    // Any app language (the en/id site files, or an Ark bundle), English key by key where a word is missing.
    const {messages} = await getArkMessages(typeof locale === "string" && locale ? locale : "en").catch(() => ({messages: null}));
    return arkDialogueWords(messages?.arkDialogue, (enMessages as Record<string, unknown>).arkDialogue);
}

/**
 * One read of the animals' conversations. Their text is built from public Ark
 * facts and is the same for everyone, so a signed-out answer is cached 5
 * minutes (as `api/ark/ripple`); a signed-in one is not. `{available: false}`
 * until the function exists. With `?locale=` the answer carries the words it is shown in.
 */
export async function arkDialogueRead(request: NextRequest, name: string, args: Record<string, unknown>) {
    const signedIn = requestHasSupabaseAuthCookie(request.cookies.getAll());
    const client = signedIn ? createSupabaseServerClient() : createSupabasePublicClient();
    if (!client) return arkTalkJson({available: false});
    const {data, missing, failed} = await arkTalkRpc(client, name, args);
    if (failed) return arkTalkJson({error: "unavailable"}, 502);
    if (missing || data === null || data === undefined) return arkTalkJson({available: false});
    const locale = request.nextUrl.searchParams.get("locale");
    const words = locale ? await arkDialogueWordsFor(locale) : undefined;
    return NextResponse.json({available: true, data, words}, {
        headers: {"Cache-Control": signedIn ? "private, no-store" : "public, s-maxage=300, stale-while-revalidate=600"}
    });
}
