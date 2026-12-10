import {randomUUID} from "node:crypto";
import {NextResponse, type NextRequest} from "next/server";
import {getLinkDestination, getLinkRecordedPath, parseGetLink} from "@/lib/get-link";
import {serverAppStoreProviderToken} from "@/lib/store-links";
import {storePlatformFromUserAgent} from "@/lib/store-platform";
import {getSiteUrl} from "@/lib/site";
import {FUNNEL_VARIANT, isNonHumanAgent} from "@/lib/web-funnel";
import {recordWebFunnelEvent} from "@/lib/web-funnel-server";
import {sendGaServerEvent} from "@/lib/ga-measurement-protocol";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {"Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow"} as const;

/**
 * GET /get, /get/<source>, /get/<source>/<medium>: the smart link for social
 * posts, descriptions and bios (lib/get-link). iPhone and iPad go to the App
 * Store, Android to Google Play, everything else to the home page's app
 * section with the campaign in the URL. A phone visit is recorded as a
 * `store_click` in web_funnel_events (path `/get/<source>/<medium>`) and, when
 * a GA4 API secret is set, as `store_link_clicked` in GA4; link-preview
 * crawlers and bots are redirected but never counted. Never fails: whatever
 * goes wrong with the counting, the visitor still lands.
 */
export async function GET(request: NextRequest, {params}: {params: {link?: string[]}}) {
    const userAgent = request.headers.get("user-agent");
    const link = parseGetLink(params.link, request.nextUrl.searchParams);
    const store = storePlatformFromUserAgent(userAgent);
    const destination = getLinkDestination({link, store, siteUrl: getSiteUrl(), providerToken: serverAppStoreProviderToken()});

    if (store && !isNonHumanAgent(userAgent)) {
        const visitorId = randomUUID().replace(/-/g, "");
        await Promise.allSettled([
            recordWebFunnelEvent({event: "store_click", variant: FUNNEL_VARIANT, visitorId, chipKind: null, path: getLinkRecordedPath(link)}),
            sendGaServerEvent({
                clientId: visitorId,
                name: "store_link_clicked",
                params: {platform: store === "app_store" ? "ios" : "android", placement: "get_link", ui_source: link.source, ui_medium: link.medium, ui_campaign: link.campaign}
            })
        ]);
    }
    return NextResponse.redirect(destination, {status: 302, headers: HEADERS});
}
