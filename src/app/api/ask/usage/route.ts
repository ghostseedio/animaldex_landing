import {NextResponse} from "next/server";

/**
 * USAGE-CLARITY: what the usage chip and panel under the chat's message bar show, in one read. Today's chat messages on the
 * website's pool (`animal_chat_allowance`), today's spoken replies (`my_animal_chat_speech_allowance`), the Credit balance
 * (`credit_balances`) and the last few charges and refunds (`credit_transactions`), all read as the signed-in reader under their
 * own row-level security. Nothing here writes, and nothing here changes what anything costs. Signed out: `signedIn: false` and
 * nothing else (the drawer's own count for them is the anonymous budget).
 *
 * GET ?locale=… (the language of the charges' lines, English without) -> {ok: true, signedIn, credits, chat, speech, recent, canBuy}
 */

import {localeConfig} from "@/i18n";
import {loadLocaleMessages} from "@/loaders/locale";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {ASK_RESPONSE_HEADERS} from "@/lib/ask-animaldex/request";
import {creditTransactionDelta, creditTransactionLabel, decodeCreditTransactions} from "@/lib/credit-history";
import {creditReasonWords} from "@/lib/credit-reason-words";
import {ageBandFor, hasAgeRestrictedMark} from "@/lib/ai-chat-gate";
import {parseSafetyTurn} from "@/lib/ask-animaldex/chat-safety";
import {isYoung} from "@/lib/ask-animaldex/under-18";
import type {AskUsage, UsageChat, UsageCharge, UsageSpeech} from "@/lib/ask-animaldex/usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RECENT_ROWS = 6;

function whole(value: unknown): number | null {
    return typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : null;
}

function chatFrom(raw: unknown): UsageChat | null {
    if (!raw || typeof raw !== "object") return null;
    const row = raw as Record<string, unknown>;
    const remaining = whole(row.remaining);
    const limit = whole(row.limit);
    if (remaining === null || limit === null) return null;
    return {remaining, limit, isPro: row.is_pro === true, resetsAt: typeof row.resets_at === "string" ? row.resets_at : null};
}

function speechFrom(raw: unknown): UsageSpeech | null {
    if (!raw || typeof raw !== "object") return null;
    const row = raw as Record<string, unknown>;
    const remaining = whole(row.remaining);
    const limit = whole(row.limit);
    if (remaining === null || limit === null) return null;
    return {remaining, limit, isPro: row.is_pro === true};
}

export async function GET(request: Request) {
    const empty: AskUsage = {signedIn: false, credits: null, chat: null, speech: null, recent: null, canBuy: true};
    const supabase = createSupabaseServerClient();
    if (!supabase) return NextResponse.json({ok: true, ...empty}, {headers: ASK_RESPONSE_HEADERS});
    const {data: {user}} = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ok: true, ...empty}, {headers: ASK_RESPONSE_HEADERS});

    const [balance, allowance, speech, ledger, profile, rules] = await Promise.all([
        supabase.from("credit_balances").select("balance").eq("user_id", user.id).maybeSingle(),
        supabase.rpc("animal_chat_allowance", {p_surface: "web"}),
        supabase.rpc("my_animal_chat_speech_allowance"),
        supabase
            .from("credit_transactions")
            .select("id,delta,reason,created_at,metadata")
            .eq("user_id", user.id)
            .order("created_at", {ascending: false})
            .limit(RECENT_ROWS),
        supabase.from("profiles").select("birth_year").eq("id", user.id).maybeSingle(),
        supabase.rpc("safety_config_v1")
    ]);

    const credits = !balance.error ? whole(balance.data?.balance) : null;
    const locale = new URL(request.url).searchParams.get("locale") ?? "";
    const reasons = creditReasonWords(localeConfig.locales.includes(locale) ? (await loadLocaleMessages(locale).catch(() => null))?.appCreditReasons : null);
    const recent: UsageCharge[] | null = ledger.error
        ? null
        : decodeCreditTransactions(ledger.data).map((item) => ({
            id: item.id,
            delta: item.delta,
            label: creditTransactionLabel(item, reasons),
            deltaText: creditTransactionDelta(item),
            createdAt: item.createdAt
        }));
    // Under 13 the site closes (the age mark) and nothing asks for a purchase.
    const underThirteen = hasAgeRestrictedMark(request.headers.get("cookie"))
        || (!profile.error && ageBandFor((profile.data as {birth_year?: number | null} | null)?.birth_year ?? null) === "under_13");
    // Under 18, where nothing in a chat asks for a purchase (`under-18.ts`): the balance stays, the button goes.
    const young = !rules.error && isYoung(parseSafetyTurn(rules.data));

    const body: AskUsage = {
        signedIn: true,
        credits,
        chat: allowance.error ? null : chatFrom(allowance.data),
        speech: speech.error ? null : speechFrom(speech.data),
        recent,
        canBuy: !underThirteen && !young
    };
    return NextResponse.json({ok: true, ...body}, {headers: ASK_RESPONSE_HEADERS});
}
