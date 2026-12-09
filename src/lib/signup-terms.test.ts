import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {
    isSignupFromTermsScreen,
    parseSignupTermsCookie,
    recordSignupTermsAcceptance,
    recordSignupTermsWithin,
    SIGNUP_TERMS_COOKIE,
    SIGNUP_TERMS_FIELD,
    SIGNUP_TERMS_SHOWN
} from "@/lib/signup-terms";
import {COMMUNITY_TERMS_KEY} from "@/lib/community-terms";
import {parseTermsStatus, rememberServerAgreement} from "@/lib/updated-terms";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const readRepo = (path: string) => readFileSync(join(repoRoot, path), "utf8");

const NOW = Date.UTC(2026, 11, 9, 12, 0, 0);

test("sign-up terms: only an account created by this sign-in counts", () => {
    const startedAt = NOW - 40_000;
    // Made seconds after the sign-in started on /account: a new account.
    assert.equal(isSignupFromTermsScreen({startedAt, accountCreatedAt: new Date(NOW - 5_000).toISOString(), now: NOW}), true);
    // Made a minute before (the auth server's clock a little behind ours): still this sign-in.
    assert.equal(isSignupFromTermsScreen({startedAt, accountCreatedAt: new Date(startedAt - 60_000).toISOString(), now: NOW}), true);
    // An existing account signing in: never.
    assert.equal(isSignupFromTermsScreen({startedAt, accountCreatedAt: new Date(NOW - 10 * 60_000).toISOString(), now: NOW}), false);
    assert.equal(isSignupFromTermsScreen({startedAt, accountCreatedAt: "2026-10-01T00:00:00Z", now: NOW}), false);
    // No line on screen (no cookie, the old GET start) or no creation time: never.
    assert.equal(isSignupFromTermsScreen({startedAt: null, accountCreatedAt: new Date(NOW).toISOString(), now: NOW}), false);
    assert.equal(isSignupFromTermsScreen({startedAt, accountCreatedAt: null, now: NOW}), false);
    assert.equal(isSignupFromTermsScreen({startedAt, accountCreatedAt: "nonsense", now: NOW}), false);
});

test("sign-up terms: the cookie holds a plausible start time or nothing", () => {
    assert.equal(parseSignupTermsCookie(String(NOW - 30_000), NOW), NOW - 30_000);
    assert.equal(parseSignupTermsCookie(undefined, NOW), null);
    assert.equal(parseSignupTermsCookie("", NOW), null);
    assert.equal(parseSignupTermsCookie("yes", NOW), null);
    assert.equal(parseSignupTermsCookie(String(NOW - 60 * 60_000), NOW), null, "an hour old: not this sign-in");
    assert.equal(parseSignupTermsCookie(String(NOW + 60 * 60_000), NOW), null, "from the future");
});

function fakeSupabase(answers: Record<string, {data: unknown; error: {message: string} | null}>) {
    const calls: Array<{fn: string; args?: Record<string, unknown>}> = [];
    return {
        calls,
        rpc(fn: string, args?: Record<string, unknown>) {
            calls.push({fn, args});
            return Promise.resolve(answers[fn] ?? {data: null, error: {message: "PGRST202"}});
        }
    };
}

test("sign-up terms: records the server's current version, as the Updated Terms gate does", async () => {
    const supabase = fakeSupabase({
        terms_status_v1: {data: {version: "2026-11-17", accepted: false, accepted_at: null}, error: null},
        accept_terms_v1: {data: {version: "2026-11-17", accepted: true, accepted_at: "2026-12-09T12:00:00Z"}, error: null}
    });
    assert.equal(await recordSignupTermsAcceptance(supabase), "recorded");
    assert.deepEqual(supabase.calls, [
        {fn: "terms_status_v1", args: undefined},
        {fn: "accept_terms_v1", args: {p_version: "2026-11-17", p_platform: "web"}}
    ]);
    // The gate's own call has the same shape.
    const gate = readRepo("src/app/[locale]/(authenticated)/app/_components/updated-terms-gate.tsx");
    assert.match(gate, /rpc\("accept_terms_v1", \{p_version: status\.version, p_platform: "web"\}\)/);
});

test("sign-up terms: nothing written when already agreed, and a missing RPC never throws", async () => {
    const agreed = fakeSupabase({terms_status_v1: {data: {version: "v", accepted: true, accepted_at: "x"}, error: null}});
    assert.equal(await recordSignupTermsAcceptance(agreed), "already");
    assert.deepEqual(agreed.calls.map((call) => call.fn), ["terms_status_v1"]);
    assert.equal(await recordSignupTermsAcceptance(fakeSupabase({})), "unavailable");
    const refused = fakeSupabase({
        terms_status_v1: {data: {version: "v", accepted: false}, error: null},
        accept_terms_v1: {data: null, error: {message: "terms_version_outdated"}}
    });
    assert.equal(await recordSignupTermsAcceptance(refused), "failed");
    const hangs = {rpc: () => new Promise<never>(() => undefined)};
    assert.equal(await recordSignupTermsWithin(hangs, 20), "failed");
    const throws = {rpc: () => Promise.reject(new Error("offline"))};
    assert.equal(await recordSignupTermsWithin(throws, 1000), "failed");
});

test("sign-up terms: an agreement read from the server skips the first-post Community Terms gate", () => {
    const store = new Map<string, string>();
    const storage = {getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value)};
    // Never agreed (an existing user): nothing remembered, the gates still ask.
    assert.equal(rememberServerAgreement(storage, "u1", parseTermsStatus({version: "v", accepted: false})), false);
    assert.equal(rememberServerAgreement(storage, "u1", null), false);
    assert.equal(rememberServerAgreement(storage, null, parseTermsStatus({version: "v", accepted: true})), false);
    assert.equal(store.get(COMMUNITY_TERMS_KEY), undefined);
    // Agreed at sign-up (or in an app): remembered, so the capture flow's gate is skipped.
    assert.equal(rememberServerAgreement(storage, "u1", parseTermsStatus({version: "v", accepted: true, accepted_at: "x"})), true);
    assert.equal(store.get(COMMUNITY_TERMS_KEY), "true");
});

test("sign-up terms: the wiring from /account's buttons to the callback", () => {
    const form = readRepo("src/app/[locale]/(composited)/account/account-login-form.tsx");
    assert.match(form, /\[SIGNUP_TERMS_FIELD, SIGNUP_TERMS_SHOWN\]/);
    assert.match(form, /\{guidelines\}/);
    // The line sits with the buttons that make accounts, before the email form.
    assert.ok(form.indexOf("<TermsLine") > form.indexOf("{labels.continueWithApple}"));
    assert.ok(form.indexOf("<TermsLine") < form.indexOf("{labels.emailSeparator}"));
    const oauth = readRepo("src/app/api/auth/oauth/route.ts");
    assert.match(oauth, /form\?\.get\(SIGNUP_TERMS_FIELD\) === SIGNUP_TERMS_SHOWN/);
    assert.match(oauth, /SIGNUP_TERMS_COOKIE/);
    const callback = readRepo("src/app/auth/callback/route.ts");
    assert.match(callback, /isSignupFromTermsScreen\(\{startedAt: termsStartedAt, accountCreatedAt: data\.user\?\.created_at\}\)/);
    assert.ok(callback.indexOf("await recordSignupTermsWithin(supabase)") > callback.indexOf("await ensureAuthenticatedProfileRows(supabase)"));
    // Email sign-in only signs existing accounts in: it never records.
    assert.doesNotMatch(readRepo("src/app/api/auth/login/route.ts"), /accept_terms_v1|signup-terms/);
    assert.equal(SIGNUP_TERMS_FIELD, "terms");
    assert.equal(SIGNUP_TERMS_SHOWN, "shown");
    assert.match(SIGNUP_TERMS_COOKIE, /^[a-z_]+$/);
    // The words, en and id (the sign-in screen is site text, en/id only).
    for (const code of ["en", "id"]) {
        const account = JSON.parse(readRepo(`src/data/locales/${code}.json`)).account;
        for (const placeholder of ["{terms}", "{guidelines}", "{privacy}"]) assert.ok(account.termsLine.includes(placeholder), `${code} ${placeholder}`);
        assert.equal(typeof account.guidelinesLink, "string");
    }
    assert.match(JSON.parse(readRepo("src/data/locales/en.json")).account.termsLine, /^By continuing you agree to the \{terms\} and \{guidelines\}\./);
});
