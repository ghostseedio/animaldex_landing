import {createServerClient} from "@supabase/ssr";
import {cookies} from "next/headers";
import {NextResponse} from "next/server";
import {getSupabasePublicKey, getSupabaseUrl} from "@/lib/supabase-http";
import {ensureAuthenticatedProfileRows} from "@/lib/supabase/auth-bootstrap";
import {getSiteUrl} from "@/lib/site";
import {AUTH_NEXT_COOKIE} from "@/lib/auth-next";
import {FIRST_TOUCH_COOKIE} from "@/lib/first-touch";
import {AUTH_EVENT_COOKIE, AUTH_EVENT_COOKIE_OPTIONS, authEventFor, authMethodFromProvider, serializeAuthEvent} from "@/lib/auth-analytics";
import {recordWebFunnelSignup} from "@/lib/web-funnel-server";
import {isSignupFromTermsScreen, parseSignupTermsCookie, recordSignupTermsWithin, SIGNUP_TERMS_COOKIE} from "@/lib/signup-terms";

export const dynamic = "force-dynamic";

function sanitizeNextPath(value: string | null) {
    if (!value || !value.startsWith("/") || value.startsWith("//")) return "/app";
    if (value.startsWith("/api/") || value.startsWith("/auth/")) return "/app";
    return value;
}

function accountPathFor(nextPath: string) {
    const locale = nextPath.match(/^\/(en|id)(?:\/|$)/)?.[1];
    return locale ? `/${locale}/account` : "/account";
}

export async function GET(request: Request) {
    const requestUrl = new URL(request.url);
    // Behind the proxy `request.url` carries the container's own address
    // (http://localhost:3000), so every redirect built on it sent people off
    // animaldex.app. Redirect on the canonical origin, as /api/auth/oauth does.
    const origin = getSiteUrl();
    const code = requestUrl.searchParams.get("code");
    const providerError = requestUrl.searchParams.get("error_description") ?? requestUrl.searchParams.get("error");
    // `next` can be lost on the way back (see AUTH_NEXT_COOKIE); the cookie set
    // when sign-in started still knows where the person was.
    const nextPath = sanitizeNextPath(requestUrl.searchParams.get("next") ?? cookies().get(AUTH_NEXT_COOKIE)?.value ?? null);

    const supabaseUrl = getSupabaseUrl();
    const supabaseAnonKey = getSupabasePublicKey();

    if (providerError) {
        const redirectUrl = new URL(accountPathFor(nextPath), origin);
        redirectUrl.searchParams.set("error", providerError);
        return NextResponse.redirect(redirectUrl);
    }

    if (!supabaseUrl || !supabaseAnonKey || !code) {
        const redirectUrl = new URL(accountPathFor(nextPath), origin);
        redirectUrl.searchParams.set("error", "Sign-in callback is not configured.");
        return NextResponse.redirect(redirectUrl);
    }

    const cookieStore = cookies();
    const response = NextResponse.redirect(new URL(nextPath, origin));
    response.cookies.set(AUTH_NEXT_COOKIE, "", {path: "/", maxAge: 0});
    const termsStartedAt = parseSignupTermsCookie(cookieStore.get(SIGNUP_TERMS_COOKIE)?.value);
    response.cookies.set(SIGNUP_TERMS_COOKIE, "", {path: "/", maxAge: 0});
    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
        cookies: {
            get(name) {
                return cookieStore.get(name)?.value;
            },
            set(name, value, options) {
                cookieStore.set({name, value, ...options});
                response.cookies.set({name, value, ...options});
            },
            remove(name, options) {
                cookieStore.set({name, value: "", ...options});
                response.cookies.set({name, value: "", ...options});
            }
        }
    });

    const {data, error} = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
        const redirectUrl = new URL(accountPathFor(nextPath), origin);
        redirectUrl.searchParams.set("error", error.message);
        return NextResponse.redirect(redirectUrl);
    }

    try {
        await ensureAuthenticatedProfileRows(supabase);
    } catch (bootstrapError) {
        const redirectUrl = new URL(accountPathFor(nextPath), origin);
        redirectUrl.searchParams.set("error", bootstrapError instanceof Error ? bootstrapError.message : "Could not initialize account.");
        return NextResponse.redirect(redirectUrl);
    }

    // Terms at sign-up (R14): a brand-new account made from /account, whose sign-in buttons sit under "By continuing
    // you agree to the Terms and Community Guidelines", gets the agreement recorded as the app's Terms gate records it
    // (accept_terms_v1, current version, 'web'). Here, not on the first app load: this runs once, on the server, knows
    // the account's creation time and the screen it came from, and lands before the app's gate would ask. Awaited
    // briefly so the app opens already agreed; a failure only means the gate asks, as it does today.
    if (isSignupFromTermsScreen({startedAt: termsStartedAt, accountCreatedAt: data.user?.created_at})) {
        const outcome = await recordSignupTermsWithin(supabase);
        if (outcome === "failed" || outcome === "unavailable") console.warn("[auth/callback] sign-up terms not recorded:", outcome);
    }

    // The front-door funnel's signup step, for a visitor in the home hero test.
    recordWebFunnelSignup({firstTouchCookie: cookieStore.get(FIRST_TOUCH_COOKIE)?.value, accountCreatedAt: data.user?.created_at, path: nextPath});

    // GA4 sign_up / login for the browser to send (lib/auth-analytics): the method only, nothing about the person.
    response.cookies.set(AUTH_EVENT_COOKIE, serializeAuthEvent(authEventFor({
        method: authMethodFromProvider(data.user?.app_metadata?.provider),
        accountCreatedAt: data.user?.created_at
    })), AUTH_EVENT_COOKIE_OPTIONS);

    return response;
}
