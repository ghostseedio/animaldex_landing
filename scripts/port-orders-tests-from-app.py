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
    (re.compile(r"^ark-will/([\w-]+)\.ts$"), lambda m: f"@/ark-scene/will/{m.group(1)}"),
    (re.compile(r"^ark-orders/([\w-]+)\.ts$"), lambda m: f"@/lib/ask-animaldex/ark-orders/{m.group(1)}"),
    (re.compile(r"^(animal-order-[\w-]+)\.ts$"), lambda m: f"@/lib/ask-animaldex/{m.group(1)}"),
    (re.compile(r"^animal-reply-length\.ts$"), lambda m: "@/lib/ask-animaldex/reply-length"),
]

# (source test, destination, per-file extra substitutions)
PORTS = [
    ("animal-order-words.test.ts", "src/lib/ask-animaldex-orders-words.test.ts", []),
    ("animal-order-words-locales.test.ts", "src/lib/ask-animaldex-orders-words-locales.test.ts", []),
    ("animal-reply-length-orders.test.ts", "src/lib/ask-animaldex-orders-reply-length.test.ts", [("replyLengthFor", "askReplyLengthFor")]),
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
    header = f"// Web port of AnimalDex supabase/functions/_shared/{name} (node:test; written by scripts/port-orders-tests-from-app.py: assert calls and import specifiers only).\n"
    out = os.path.join(WEB, dest)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    data = (header + text).encode("utf-8")
    if not (os.path.exists(out) and open(out, "rb").read() == data):
        open(out, "wb").write(data)
    return True


done = [dest for name, dest, extra in PORTS if port(name, dest, extra)]
print("orders tests ported:", ", ".join(done))
