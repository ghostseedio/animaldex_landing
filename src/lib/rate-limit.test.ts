import assert from "node:assert/strict";
import {test} from "node:test";
import {getRequestIdentifier, normalizeClientAddress} from "./rate-limit";

function request(headers: Record<string, string>) {
    return new Request("https://animaldex.app/api/ask/stream", {headers});
}

test("the client address is Cloudflare's, never the first forwarded entry the client typed", () => {
    assert.equal(
        getRequestIdentifier(request({"x-forwarded-for": "1.2.3.4, 198.51.100.7", "cf-connecting-ip": "198.51.100.7"})),
        "198.51.100.7"
    );
    // A new made-up first entry per request no longer makes a new allowance.
    const one = getRequestIdentifier(request({"x-forwarded-for": "9.9.9.1, 198.51.100.7", "cf-connecting-ip": "198.51.100.7"}));
    const two = getRequestIdentifier(request({"x-forwarded-for": "9.9.9.2, 198.51.100.7", "cf-connecting-ip": "198.51.100.7"}));
    assert.equal(one, two);
});

test("without Cloudflare's header: the proxy's own view, then the last forwarded entry", () => {
    assert.equal(getRequestIdentifier(request({"x-forwarded-for": "9.9.9.9, 203.0.113.5", "x-real-ip": "203.0.113.5"})), "203.0.113.5");
    assert.equal(getRequestIdentifier(request({"x-forwarded-for": "9.9.9.9, 203.0.113.5"})), "203.0.113.5");
    assert.equal(getRequestIdentifier(request({})), "unknown");
    assert.equal(getRequestIdentifier(request({"cf-connecting-ip": "not an address", "x-real-ip": "203.0.113.5"})), "203.0.113.5");
});

test("an IPv6 address counts as its /64, so rotating inside it does not reset a limit", () => {
    assert.equal(normalizeClientAddress("2001:db8:85a3:1:aaaa:bbbb:cccc:dddd"), "2001:db8:85a3:1::/64");
    assert.equal(normalizeClientAddress("2001:0db8:85a3:0001::1"), "2001:db8:85a3:1::/64");
    assert.equal(normalizeClientAddress("2001:db8:85a3:1::1"), normalizeClientAddress("2001:db8:85a3:1:ffff:ffff:ffff:ffff"));
    assert.notEqual(normalizeClientAddress("2001:db8:85a3:1::1"), normalizeClientAddress("2001:db8:85a3:2::1"));
    assert.equal(normalizeClientAddress("::ffff:203.0.113.7"), "203.0.113.7");
    assert.equal(normalizeClientAddress("203.0.113.7"), "203.0.113.7");
    assert.equal(normalizeClientAddress(""), null);
    assert.equal(normalizeClientAddress("<script>"), null);
});
