import {NextResponse} from "next/server";
import {localeConfig} from "@/i18n";
import {getAskDrawerLabels} from "@/loaders/ask-labels";

/**
 * The chat's words in the reader's language, read when a chat opens (`ask-labels-store.ts`) instead of being sent with
 * every page. The same for everybody.
 */
export async function GET(request: Request) {
    const asked = new URL(request.url).searchParams.get("locale") ?? "";
    const locale = localeConfig.locales.includes(asked) ? asked : localeConfig.defaultLocale;

    return NextResponse.json(await getAskDrawerLabels(locale), {
        headers: {"Cache-Control": "public, max-age=300, s-maxage=300, stale-while-revalidate=86400"}
    });
}
