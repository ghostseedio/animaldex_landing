import "server-only";
import {cookies} from "next/headers";
import {NextResponse} from "next/server";
import {loadAppFeatureFlags} from "@/data/app-feature-flags";
import {type SeasonDeps, type SeasonReply} from "@/lib/season-route";
import {seasonWordsOf, type SeasonWords} from "@/lib/season-words";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {loadLocaleMessages} from "@/loaders/locale";

/** "Last one standing" on the server: whose question it is (the reader's own session), and the words that go out with an answer. */
export function seasonDeps(): SeasonDeps {
    return {signedIn: requestHasSupabaseAuthCookie(cookies().getAll()), flags: loadAppFeatureFlags, client: createSupabaseServerClient};
}

export async function loadSeasonWords(locale: string): Promise<SeasonWords> {
    const messages = await loadLocaleMessages(locale === "id" ? "id" : "en").catch(() => null);
    return seasonWordsOf(messages?.appSeason);
}

/** Every answer is about one person at one moment. */
export function seasonResponse({status, body}: SeasonReply): NextResponse {
    return NextResponse.json(body, {status, headers: {"Cache-Control": "private, no-store"}});
}
