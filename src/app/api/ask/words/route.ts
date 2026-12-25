import {NextResponse} from "next/server";
import {localeConfig} from "@/i18n";
import {arkCompress, arkPickEncoding} from "@/lib/ark-encoded-body";
import {getAskDrawerLabels} from "@/loaders/ask-labels";

/**
 * The chat's words in the reader's language, read once by `ask-labels-store.ts` instead of being sent with every page.
 * The same for everybody. Compressed here: a route's answer is not by itself, and it would be three times the size.
 */
export async function GET(request: Request) {
    const asked = new URL(request.url).searchParams.get("locale") ?? "";
    const locale = localeConfig.locales.includes(asked) ? asked : localeConfig.defaultLocale;

    const json = Buffer.from(JSON.stringify(await getAskDrawerLabels(locale)));
    const encoding = arkPickEncoding(request.headers.get("accept-encoding"));
    const body = encoding ? await arkCompress(json, encoding) : json;

    return new NextResponse(new Uint8Array(body), {
        headers: {
            "Cache-Control": "public, max-age=300, s-maxage=300, stale-while-revalidate=86400",
            "Content-Type": "application/json",
            ...(encoding ? {"Content-Encoding": encoding} : {}),
            Vary: "Accept-Encoding"
        }
    });
}
