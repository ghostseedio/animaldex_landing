import {createServerClient} from "@supabase/ssr";
import {cookies} from "next/headers";
import {NextRequest, NextResponse} from "next/server";
import {getSupabaseAuthKey, getSupabasePublicKey, getSupabaseUrl, isSupabaseJwtKey} from "@/lib/supabase-http";
import {getSiteUrl} from "@/lib/site";
import {AUTH_NEXT_COOKIE} from "@/lib/auth-next";
import {SIGNUP_TERMS_COOKIE, SIGNUP_TERMS_COOKIE_MAX_AGE, SIGNUP_TERMS_FIELD, SIGNUP_TERMS_SHOWN} from "@/lib/signup-terms";

type OAuthProvider = "google" | "apple";

const PROVIDERS = new Set<OAuthProvider>(["google", "apple"]);

function sanitizeNextPath(value: string | null) {
    if (!value || !value.startsWith("/") || value.startsWith("//")) return "/app";
    if (value.startsWith("/api/") || value.startsWith("/auth/")) return "/app";
    return value;
}

function accountErrorRedirect(request: NextRequest, nextPath: string, error: string) {
    const locale = nextPath.match(/^\/(en|id)(?:\/|$)/)?.[1] ?? "en";
    // Not `request.url`: behind the proxy its origin is the container's own.
    const url = new URL(`/${locale}/account`, getSiteUrl());
    url.searchParams.set("error", error);
    return NextResponse.redirect(url, 303);
}

function getAuthConfigError() {
    const supabaseUrl = getSupabaseUrl();
    const authKey = getSupabaseAuthKey();
    const anonKey = getSupabasePublicKey();

    if (!supabaseUrl) return "Web sign-in is not configured. Missing SUPABASE_URL.";
    if (!authKey) return "Web sign-in is not configured. Missing SUPABASE_ANON_KEY or SUPABASE_SERVICE_ROLE_KEY.";
    if (anonKey && !isSupabaseJwtKey(anonKey)) {
        return "SUPABASE_ANON_KEY looks invalid. Use the JWT anon key from Supabase Dashboard → Project Settings → API.";
    }

    return null;
}

/**
 * The sign-in buttons POST here. Every start writes a fresh PKCE verifier
 * cookie, so a second start before Google returns (a browser preloading the
 * link on hover, a double click) replaces the verifier and the callback fails
 * with "code challenge does not match previously saved code verifier".
 * Browsers never preload a POST.
 */
export async function POST(request: NextRequest) {
    const form = await request.formData().catch(() => null);
    const provider = form?.get("provider");
    const next = form?.get("next");
    return startOAuth(
        request,
        typeof provider === "string" ? provider as OAuthProvider : null,
        sanitizeNextPath(typeof next === "string" ? next : null),
        // /account shows the Terms line by these buttons (R14); see lib/signup-terms.ts.
        form?.get(SIGNUP_TERMS_FIELD) === SIGNUP_TERMS_SHOWN
    );
}

/** Kept for old links; the account page POSTs (see above). */
export async function GET(request: NextRequest) {
    const requestUrl = new URL(request.url);
    return startOAuth(
        request,
        requestUrl.searchParams.get("provider") as OAuthProvider | null,
        sanitizeNextPath(requestUrl.searchParams.get("next")),
        false
    );
}

async function startOAuth(request: NextRequest, provider: OAuthProvider | null, nextPath: string, termsShown: boolean) {

    if (!provider || !PROVIDERS.has(provider)) {
        return accountErrorRedirect(request, nextPath, "Unsupported sign-in provider.");
    }

    const configError = getAuthConfigError();
    if (configError) return accountErrorRedirect(request, nextPath, configError);

    const supabaseUrl = getSupabaseUrl()!;
    const supabaseAuthKey = getSupabaseAuthKey()!;
    const response = NextResponse.next();
    const cookieStore = cookies();
    const supabase = createServerClient(supabaseUrl, supabaseAuthKey, {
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

    // Behind a proxy, `request.url`'s origin can be the internal host rather
    // than the public one. Supabase silently drops a `redirect_to` that is not
    // on the project's allow-list and sends the user to the Site URL instead —
    // which is how sign-in came back as `https://animaldex.app/?code=…` with
    // nothing to exchange it. Always ask for the canonical origin.
    const callbackUrl = new URL("/auth/callback", getSiteUrl());
    callbackUrl.searchParams.set("next", nextPath);

    const {data, error} = await supabase.auth.signInWithOAuth({
        provider,
        options: {
            redirectTo: callbackUrl.toString(),
            queryParams: provider === "google"
                ? {access_type: "offline", prompt: "select_account"}
                : undefined
        }
    });

    if (error || !data.url) {
        return accountErrorRedirect(request, nextPath, error?.message ?? "OAuth sign-in could not start.");
    }

    const redirectResponse = NextResponse.redirect(data.url, 303);
    response.cookies.getAll().forEach((cookie) => {
        redirectResponse.cookies.set(cookie);
    });
    // Supabase drops a `redirect_to` it does not allow-list and returns to the
    // Site URL, losing `next`; the callback falls back to this.
    redirectResponse.cookies.set({name: AUTH_NEXT_COOKIE, value: nextPath, path: "/", httpOnly: true, sameSite: "lax", maxAge: 600});
    // When this sign-in started from the screen with the Terms line: the callback records the agreement only for an
    // account created after this moment (R14). Any other start clears an earlier one.
    redirectResponse.cookies.set(termsShown
        ? {name: SIGNUP_TERMS_COOKIE, value: String(Date.now()), path: "/", httpOnly: true, sameSite: "lax", maxAge: SIGNUP_TERMS_COOKIE_MAX_AGE}
        : {name: SIGNUP_TERMS_COOKIE, value: "", path: "/", maxAge: 0});

    return redirectResponse;
}
