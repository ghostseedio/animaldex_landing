#!/usr/bin/env python3
"""ORDERS web twin (lane orders-chat, 2026-12-18): ports the app repo's Deno tests of the pure Orders modules to node:test,
by mechanical rewrites only (assert calls, Deno.test, import specifiers). Run by scripts/sync-orders-from-app.sh after the
modules are copied. The tests that need web-specific setup (the end-to-end turn, the identity of the web read) are written by
hand in src/lib/ask-animaldex-orders-*.test.ts and are not touched here.

usage: python3 scripts/port-orders-tests-from-app.py <app checkout> <web checkout>
"""
import os, re, sys

APP, WEB = sys.argv[1], sys.argv[2]
SRC = os.path.join(APP, "supabase/functions/_shared")

ALIASES = [
    (re.compile(r"^ark-orders/slug\.ts$"), lambda m: "@/lib/ask-animaldex/ark-orders-chat"),
    (re.compile(r"^ark-will/([\w-]+)\.ts$"), lambda m: f"@/ark-scene/will/{m.group(1)}"),
    (re.compile(r"^ark-bond\.ts$"), lambda m: "@/lib/ask-animaldex/ark-bond"),
    # (lane FABLE-AWARENESS: the diary's digest test also reads the self facts and what happened lately)
    (re.compile(r"^(ark-chat-self|ark-self-recent)\.ts$"), lambda m: f"@/lib/ask-animaldex/{m.group(1)}"),
    (re.compile(r"^ark-orders/([\w-]+)\.ts$"), lambda m: f"@/lib/ask-animaldex/ark-orders/{m.group(1)}"),
    (re.compile(r"^ark-aware/([\w-]+)\.ts$"), lambda m: f"@/lib/ask-animaldex/ark-aware/{m.group(1)}"),
    (re.compile(r"^(animal-order-[\w-]+)\.ts$"), lambda m: f"@/lib/ask-animaldex/{m.group(1)}"),
    (re.compile(r"^animal-reply-length\.ts$"), lambda m: "@/lib/ask-animaldex/reply-length"),
]

# The edge's slug test is the apps' own (loadSpeciesSlug); the web has its own helper (ark-orders-chat.ts), so its test replaces it.
WEB_SLUG_TEST = """test("the slug: the Ark's own model slug, else the packet's, cached; the question the read is asked", async () => {
    resetOrderSlugCache();
    let reads = 0;
    const admin = (table: string | null) => ({
        from: () => ({
            select: () => ({
                eq: () => ({
                    maybeSingle: () => {
                        reads++;
                        return Promise.resolve({data: table === "voyage_species" ? {model_slug: "sea-otter"} : null});
                    }
                })
            })
        })
    });
    assert.deepEqual(await loadOrderSpeciesSlug(admin("voyage_species"), "id-1", "common-sea-otter"), "sea-otter");
    assert.deepEqual(await loadOrderSpeciesSlug(admin("voyage_species"), "id-1", "common-sea-otter"), "sea-otter");
    assert.deepEqual(reads, 1);
    // A kind the Ark has no row for: the packet's slug.
    assert.deepEqual(await loadOrderSpeciesSlug(admin(null), "id-2", "plains-zebra"), "plains-zebra");
    const broken = {from: () => { throw new Error("down"); }};
    assert.deepEqual(await loadOrderSpeciesSlug(broken as never, "id-3", "plains-zebra"), "plains-zebra");
    assert.deepEqual(await loadOrderSpeciesSlug(broken as never, "id-4", null), null);
    // The read's order question: its own acts and the places, null for a kind the will engine has no row for.
    assert.deepEqual(orderAskFor(null), null);
    const ask = orderAskFor(await orderVocabularyFor(admin("voyage_species"), "id-1", null));
    assert.ok(ask?.acts.startsWith("shell_tool"));
    assert.ok(ask?.places.includes("water"));
    assert.deepEqual(await orderVocabularyFor(admin(null), "id-5", "no-such-animal"), null);
});

"""


# (source test, destination, per-file extra substitutions)
PORTS = [
    ("animal-order-words.test.ts", "src/lib/ask-animaldex-orders-words.test.ts", []),
    ("animal-order-words-locales.test.ts", "src/lib/ask-animaldex-orders-words-locales.test.ts", []),
    ("animal-reply-length-orders.test.ts", "src/lib/ask-animaldex-orders-reply-length.test.ts", [("replyLengthFor", "askReplyLengthFor")]),
    ("ark-orders/ark-orders.test.ts", "src/lib/ask-animaldex-orders-units.test.ts", []),
    # @mention orders (lane SERVER-MENTIONS): the judge's reasons for an aimed one. (ark-orders/mentions.test.ts also tests the hints and the
    # edge's mention-suggestions endpoint: the web carries its binding tests by hand, src/lib/ask-animaldex-orders-mentions.test.ts.)
    ("ark-will/mentions.test.ts", "src/lib/ask-animaldex-orders-mentions-will.test.ts", []),
    # Friendship and the diary (lane web-chat-port): the befriend act's words, vocabulary and gate, the will's judge for it, and the
    # Bond diary's Orders, practice and friendship rows.
    ("animal-order-befriend.test.ts", "src/lib/ask-animaldex-orders-befriend.test.ts", []),
    ("ark-will/befriend.test.ts", "src/lib/ask-animaldex-orders-befriend-will.test.ts", []),
    # What the person points at on screen, and negotiation (lane ARK-AWARE): the chat's three steps, over stub admins.
    ("ark-aware/chat.test.ts", "src/lib/ask-animaldex-aware-chat.test.ts", []),
    ("ark-bond-orders.test.ts", "src/lib/ask-animaldex-ark-bond-orders.test.ts", []),
    ("ark-bond-practice.test.ts", "src/lib/ask-animaldex-ark-bond-practice.test.ts", []),
    ("ark-bond-social.test.ts", "src/lib/ask-animaldex-ark-bond-social.test.ts", []),
    # What the animal knows of its own Ark life (lane FABLE-AWARENESS, 2026-12-22): the diary's digest (a row told only from its own
    # side, repeats as one line, what matters first), the brood, the life so far, the call's short lines, the person's last orders.
    # It runs the web's hand port of ark-chat-self.ts against the app's own expectations, so that copy cannot drift unseen again.
    ("ark-bond-digest.test.ts", "src/lib/ask-animaldex-ark-bond-digest.test.ts", []),
]


def port(name, dest, extra):
    path = os.path.join(SRC, name)
    if not os.path.exists(path):
        return False
    text = open(path, encoding="utf-8").read()
    rel_dir = os.path.dirname(name)

    def swap(m):
        spec = m.group(2)
        if not spec.startswith("."):
            return m.group(0)
        target = os.path.normpath(os.path.join(rel_dir, spec))
        for rx, make in ALIASES:
            mm = rx.match(target)
            if mm:
                return f'{m.group(1)}"{make(mm)}"'
        raise SystemExit(f"{name}: no web location for {spec}")

    if name == "ark-bond-practice.test.ts":
        # The last block pins the SQL's thresholds against the ENGINE's stepBoost (ark-ecology, not carried on the web): the app's own test keeps it.
        text = text[: text.rfind("\n", 0, text.index("// The engine's own number") - 1) + 1]
        text = re.sub(r'import \{[^}]*\} from "\./ark-ecology/[\w-]+\.ts";\n', "", text)
        text = text.replace("assert, assertAlmostEquals, assertEquals", "assert, assertEquals")
    text = re.sub(r'(from\s+)"([^"]+)"', swap, text)
    # The assert library: Deno's std -> node's strict assert, one default import.
    names = re.search(r'import \{([^}]*)\} from "jsr:@std/assert@1";', text)
    text = re.sub(r'import \{[^}]*\} from "jsr:@std/assert@1";\n', 'import assert from "node:assert/strict";\nimport test from "node:test";\n', text)
    text = re.sub(r"\bassertEquals\(", "assert.deepEqual(", text)
    text = re.sub(r"\bassertNotEquals\(", "assert.notDeepEqual(", text)
    text = re.sub(r"(?<![.\w])assert\(", "assert.ok(", text)
    text = text.replace("Deno.test(", "test(")
    for a, b in extra:
        text = re.sub(rf"\b{a}\b", b, text)
    if name == "ark-orders/ark-orders.test.ts":
        # (the edge's slug test -> the web's own)
        text = re.sub(r"import \{[^}]*\} from \"@/lib/ask-animaldex/ark-orders-chat\";\n", "", text)
        text = text.replace('import assert from "node:assert/strict";', 'import {loadOrderSpeciesSlug, orderAskFor, orderVocabularyFor, resetOrderSlugCache} from "@/lib/ask-animaldex/ark-orders-chat";\nimport assert from "node:assert/strict";', 1)
        a = text.index('test("the slug:')
        b = text.index('test("the put')
        text = text[:a] + WEB_SLUG_TEST + text[b:]
    header = f"// Web port of AnimalDex supabase/functions/_shared/{name} (node:test; written by scripts/port-orders-tests-from-app.py: assert calls and import specifiers only).\n"
    out = os.path.join(WEB, dest)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    data = (header + text).encode("utf-8")
    if not (os.path.exists(out) and open(out, "rb").read() == data):
        open(out, "wb").write(data)
    return True


done = [dest for name, dest, extra in PORTS if port(name, dest, extra)]
print("orders tests ported:", ", ".join(done))
