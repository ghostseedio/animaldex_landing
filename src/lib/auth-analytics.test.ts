import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {
    AUTH_EVENT_COOKIE,
    authEventFor,
    authEventFromCookieHeader,
    authMethodFromProvider,
    isNewAccount,
    parseAuthEvent,
    serializeAuthEvent
} from "./auth-analytics";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (path: string) => readFileSync(join(repoRoot, path), "utf8");
const NOW = Date.parse("2026-12-10T12:00:00Z");

test("an account made in the last half hour is a sign_up, an older one a login", () => {
    assert.equal(isNewAccount("2026-12-10T11:50:00Z", NOW), true);
    assert.equal(isNewAccount("2026-12-10T11:20:00Z", NOW), false);
    assert.equal(isNewAccount("2026-01-01T00:00:00Z", NOW), false);
    assert.equal(isNewAccount(null, NOW), false);
    assert.equal(isNewAccount("not a date", NOW), false);
    assert.deepEqual(authEventFor({method: "google", accountCreatedAt: "2026-12-10T11:59:00Z", now: NOW}), {name: "sign_up", method: "google"});
    assert.deepEqual(authEventFor({method: "apple", accountCreatedAt: "2025-05-05T00:00:00Z", now: NOW}), {name: "login", method: "apple"});
});

test("the provider becomes GA4's method", () => {
    assert.equal(authMethodFromProvider("google"), "google");
    assert.equal(authMethodFromProvider("apple"), "apple");
    assert.equal(authMethodFromProvider("email"), "email_link");
    assert.equal(authMethodFromProvider(undefined), "password");
});

test("the cookie value round-trips and nothing else is accepted", () => {
    const value = serializeAuthEvent({name: "sign_up", method: "email_link"});
    assert.equal(value, "sign_up.email_link");
    assert.deepEqual(parseAuthEvent(value), {name: "sign_up", method: "email_link"});
    assert.deepEqual(authEventFromCookieHeader(`a=1; ${AUTH_EVENT_COOKIE}=login.password; b=2`), {name: "login", method: "password"});
    for (const bad of ["", "login", "login.", "purchase.google", "login.google.x", "login.person@example.com", "sign_up.<script>"]) {
        assert.equal(parseAuthEvent(bad), null, bad);
    }
    assert.equal(authEventFromCookieHeader("a=1"), null);
});

test("every sign-in route leaves the event and the page reports it without any account detail", () => {
    for (const route of ["src/app/auth/callback/route.ts", "src/app/auth/confirm/route.ts", "src/app/api/auth/login/route.ts"]) {
        assert.match(read(route), /AUTH_EVENT_COOKIE_OPTIONS/, route);
    }
    const reporter = read("src/components/analytics/auth-event-reporter.tsx");
    assert.match(reporter, /trackEvent\(event\.name, \{method: event\.method\}\)/);
    assert.doesNotMatch(reporter, /email|user_id|userId/i);
    assert.match(read("src/app/[locale]/layout.tsx"), /<AuthEventReporter \/>/);
});
