import assert from "node:assert/strict";
import {test} from "node:test";
import {sanitizeNextPath} from "./safe-next-path";

test("a path on this site is kept", () => {
    assert.equal(sanitizeNextPath("/app"), "/app");
    assert.equal(sanitizeNextPath("/en/account?tab=pro#plans"), "/en/account?tab=pro#plans");
    assert.equal(sanitizeNextPath("/app/import/instagram"), "/app/import/instagram");
});

test("anything that leaves the site, or is not a path, goes to /app", () => {
    for (const next of [
        null,
        "",
        "https://evil.example",
        "//evil.example",
        "/\\evil.example",
        "/\\/evil.example",
        "/\t/evil.example",
        "/\n/evil.example",
        "/%5Cevil.example".replace("%5C", "\\"),
        "/api/auth/oauth",
        "/auth/callback",
        "javascript:alert(1)"
    ]) {
        assert.equal(sanitizeNextPath(next), "/app", String(next));
    }
});

test("the parser agrees: what is kept resolves to this site", () => {
    for (const next of ["/app", "/en/ark?focus=1", "/u/someone/ark"]) {
        assert.equal(new URL(sanitizeNextPath(next), "https://animaldex.app").origin, "https://animaldex.app");
    }
});
