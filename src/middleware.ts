import createIntlMiddleware from "next-intl/middleware";
import {type NextRequest, NextResponse} from "next/server";
import {localeConfig} from "@/i18n";
import {updateSupabaseSession} from "@/lib/supabase/middleware";
import {createDevRequestTimer, finishDevRequestTimer, timeDevStep} from "@/lib/dev-request-timing";
import {
    isProtectedAppPath,
    matchDefaultLocalePrefixedPath,
    middlewareShouldRefreshSession,
    splitLocalePath
} from "@/lib/request-routing";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {traceRequestAmplification} from "@/lib/request-trace";
import {
    applyEnglishOnlyDetailLinkHeader,
    closedSeoNamespaceNotFoundResponse,
    closedSeoRedirectPath,
    resolveClosedSeoNamespacePath
} from "@/lib/closed-seo-namespaces";
import {matchCollapsedIdDetailPath} from "@/lib/english-detail-routes";
import {englishOnlyLocationPath} from "@/lib/english-only-locations";
import {machineLinkHeader} from "@/lib/machine-copies/alternate";
import {wantsMarkdown} from "@/lib/machine-copies/negotiation";
import {COPY_ROUTE_ROOT, negotiatedCopyRoute, publicPathOfCopyRoute} from "@/lib/machine-copies/paths";
import {missingCopyResponse} from "@/lib/machine-copies/response";
import {isUnknownPlace, pageAboveMadeUpAddress} from "@/lib/stored-pages";
import {evaluateAdminApiRequest, isAdminApiPath} from "@/lib/admin-request-policy";
import {getSiteUrl} from "@/lib/site";

const intlMiddleware = createIntlMiddleware(localeConfig);

/**
 * `/api/admin/*` skips locale and session work entirely. A state-changing
 * request that a browser attributes to another site is refused here, before
 * any handler; everything else continues to the handler's own cookie check,
 * marked uncacheable and off-limits to crawlers.
 */
function guardAdminApi(request: NextRequest) {
    const verdict = evaluateAdminApiRequest({
        method: request.method,
        origin: request.headers.get("origin"),
        secFetchSite: request.headers.get("sec-fetch-site"),
        allowedHosts: [request.headers.get("x-forwarded-host"), request.headers.get("host"), getSiteUrl()]
    });

    const response = verdict.allowed
        ? NextResponse.next()
        : NextResponse.json({ok: false, error: "Cross-site request refused"}, {status: 403});
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
}

function redirectToAccount(request: NextRequest, locale: string, sessionResponse?: NextResponse) {
    const signInUrl = request.nextUrl.clone();
    signInUrl.pathname = locale === localeConfig.defaultLocale ? "/account" : `/${locale}/account`;
    signInUrl.search = "";
    signInUrl.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
    const redirect = NextResponse.redirect(signInUrl);

    sessionResponse?.cookies.getAll().forEach((cookie) => {
        redirect.cookies.set(cookie);
    });

    return redirect;
}

/**
 * Supabase drops the `redirect_to` we send when it is not on the project's
 * allow-list and falls back to the Site URL, so a Google sign-in can land on
 * `/?code=…` instead of `/auth/callback?code=…`. Nothing on the marketing root
 * exchanges that code, so the visitor lands back signed out. Forward any auth
 * code that arrives on a site root to the callback, which owns the exchange.
 */
function matchMisroutedAuthCallback(request: NextRequest) {
    const path = request.nextUrl.pathname.replace(/\/$/, "");
    const isSiteRoot = path === "" || localeConfig.locales.includes(path.slice(1));
    if (!isSiteRoot) return null;

    const params = request.nextUrl.searchParams;
    const code = params.get("code");
    const error = params.get("error") ?? params.get("error_description");
    if (!code && !error) return null;

    const callbackUrl = new URL("/auth/callback", request.nextUrl.origin);
    if (code) callbackUrl.searchParams.set("code", code);
    if (params.get("error")) callbackUrl.searchParams.set("error", params.get("error")!);
    if (params.get("error_description")) {
        callbackUrl.searchParams.set("error_description", params.get("error_description")!);
    }
    return callbackUrl;
}

/**
 * A plain `/account` link (the header, a "Sign in" button) carries no `next`,
 * so signing in would land on /app. Fill it from the page the link was on —
 * the Referer, same site only — so sign-in goes back to where the person was.
 * Next's client navigations send the current page as the Referer too.
 */
function matchAccountWithoutNext(request: NextRequest) {
    if (!/^\/(?:(?:en|id)\/)?account\/?$/.test(request.nextUrl.pathname)) return null;
    if (request.nextUrl.searchParams.has("next")) return null;

    const referer = request.headers.get("referer");
    if (!referer) return null;
    let from: URL;
    try {
        from = new URL(referer);
    } catch {
        return null;
    }
    // Behind the proxy `nextUrl.host` can be the internal one; the browser sent the public host.
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host;
    if (from.host !== host) return null;
    if (/^\/(?:(?:en|id)\/)?account(?:\/|$)/.test(from.pathname)) return null;
    if (from.pathname.startsWith("/auth/") || from.pathname.startsWith("/api/")) return null;

    const destination = request.nextUrl.clone();
    destination.searchParams.set("next", `${from.pathname}${from.search}`);
    return destination;
}

/**
 * A guide asked for as Markdown at its own address (`Accept: text/markdown`, as AI assistants send) is answered with its
 * plain-text copy. Browsers never name that type, so for them this is one search in a short string. The address does not
 * change; the copy's route sets the headers that keep the answer out of every cache.
 */
function matchMarkdownRequest(request: NextRequest) {
    if (!wantsMarkdown(request.headers.get("accept"))) return null;
    const route = request.method === "GET" || request.method === "HEAD" ? negotiatedCopyRoute(request.nextUrl.pathname) : null;
    if (!route) return null;
    const destination = request.nextUrl.clone();
    destination.pathname = route;
    destination.search = "";
    return destination;
}

/**
 * Middleware stays broad so next-intl can handle `as-needed` locale routing
 * and legacy public URLs keep working. That does **not** mean every public
 * request may contact Supabase.
 *
 * Safe split:
 * - Locale/redirect work always runs (no network).
 * - Auth/session refresh runs only when a Supabase auth cookie is present or
 *   the path is a protected `/app/*` gate.
 * - Protected routes without a cookie redirect locally — no `getUser()`.
 * - CMS vanity slugs are resolved in the catch-all route, never here.
 * - Authorization for APIs and RSC still uses server `auth.getUser()`.
 */
export async function middleware(request: NextRequest) {
    if (isAdminApiPath(request.nextUrl.pathname)) {
        return guardAdminApi(request);
    }

    const timer = createDevRequestTimer("middleware", {path: request.nextUrl.pathname});
    try {
        const misroutedAuthCallback = matchMisroutedAuthCallback(request);
        if (misroutedAuthCallback) {
            return NextResponse.redirect(misroutedAuthCallback);
        }

        const accountWithNext = matchAccountWithoutNext(request);
        if (accountWithNext) {
            return NextResponse.redirect(accountWithNext);
        }

        // Collapse external /en URLs here (not next.config) so next-intl's
        // internal /en rewrite for as-needed English cannot self-redirect.
        const defaultLocalePrefixed = matchDefaultLocalePrefixedPath(request.nextUrl.pathname);
        if (defaultLocalePrefixed != null) {
            const destination = request.nextUrl.clone();
            destination.pathname = defaultLocalePrefixed;
            return NextResponse.redirect(destination, 308);
        }

        const collapsed = matchCollapsedIdDetailPath(request.nextUrl.pathname);
        if (collapsed) {
            const destination = request.nextUrl.clone();
            destination.pathname = collapsed.englishPath;
            return NextResponse.redirect(destination, 308);
        }

        // A location guide whose text exists in English only has no Indonesian page.
        const englishLocation = englishOnlyLocationPath(request.nextUrl.pathname);
        if (englishLocation) {
            const destination = request.nextUrl.clone();
            destination.pathname = englishLocation;
            return NextResponse.redirect(destination, 308);
        }

        // "/md/animals/red-fox" is where the rewrites for "/animals/red-fox.md" end, not a second address for it.
        if (request.nextUrl.pathname.startsWith(`${COPY_ROUTE_ROOT}/`)) {
            const copyPath = publicPathOfCopyRoute(request.nextUrl.pathname);
            if (!copyPath) return missingCopyResponse();
            const destination = request.nextUrl.clone();
            destination.pathname = copyPath;
            return NextResponse.redirect(destination, 308);
        }

        const closedNamespace = resolveClosedSeoNamespacePath(request.nextUrl.pathname);
        if (closedNamespace?.action === "block") {
            const moved = closedSeoRedirectPath(request.nextUrl.pathname);
            if (moved) {
                const destination = request.nextUrl.clone();
                destination.pathname = moved;
                return NextResponse.redirect(destination, 308);
            }
            return closedSeoNamespaceNotFoundResponse();
        }

        // Not for good: a later release may have a page there.
        const above = pageAboveMadeUpAddress(request.nextUrl.pathname);
        if (above) {
            const destination = request.nextUrl.clone();
            destination.pathname = above;
            return NextResponse.redirect(destination, 307);
        }

        const markdownCopy = matchMarkdownRequest(request);
        if (markdownCopy) {
            return NextResponse.rewrite(markdownCopy);
        }

        const response = applyEnglishOnlyDetailLinkHeader(intlMiddleware(request), request);
        const {locale} = splitLocalePath(request.nextUrl.pathname);
        const hasAuthCookie = requestHasSupabaseAuthCookie(request.cookies.getAll());
        const isProtected = isProtectedAppPath(request.nextUrl.pathname);

        if (!middlewareShouldRefreshSession(request.nextUrl.pathname, hasAuthCookie)) {
            traceRequestAmplification("middleware-public-anonymous", {path: request.nextUrl.pathname});
            // next-intl sets NEXT_LOCALE whenever the request has no cookie.
            // That Set-Cookie header forces private/no-store and a Function
            // invocation on every crawler GET. Locale lives in the URL.
            response.headers.delete("set-cookie");
            response.headers.append("Link", machineLinkHeader(isUnknownPlace(request.nextUrl.pathname) ? "" : request.nextUrl.pathname));
            return response;
        }

        if (isProtected && !hasAuthCookie) {
            traceRequestAmplification("middleware-protected-anonymous-redirect", {path: request.nextUrl.pathname});
            return redirectToAccount(request, locale);
        }

        const session = await timeDevStep(timer, "supabase.session", () => updateSupabaseSession(request, response));

        if (isProtected && !session.user) {
            traceRequestAmplification("middleware-protected-invalid-session", {path: request.nextUrl.pathname});
            return redirectToAccount(request, locale, session.response);
        }

        return applyEnglishOnlyDetailLinkHeader(session.response, request);
    } finally {
        finishDevRequestTimer(timer, {path: request.nextUrl.pathname});
    }
}

// The first rule leaves every address with a full stop in it alone, as it is a file's. A person's name may hold one too
// ("/u/ana.maria"), and without the language this file puts in front of it their page was "not found": so profiles are named.
export const config = {
    matcher: ["/((?!api|admin|_next|.*\\..*|legal|auth|get(?:/|$)).*)", "/u/:path*", "/:locale(en|id)/u/:path*", "/api/admin/:path*"]
};
