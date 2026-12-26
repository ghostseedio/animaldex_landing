#!/bin/bash
# ORDERS web twin (lane orders-chat, 2026-12-18): copies the app repo's pure Orders modules into this repo, rewriting only
# the import specifiers, and (re)writes the pin of the will engine's copy. Idempotent: run it again after the will lane
# or the locale lexicons change, then run `npx tsx --test src/lib/ark-will-pin.test.ts src/lib/ask-animaldex-orders-*.test.ts`.
#
#   APP=/path/to/AnimalDex-checkout bash scripts/sync-orders-from-app.sh        (default: the orders-chat worktree)
#   WEB=/path/to/landing-checkout   (default: the checkout this script lives in; lane web-chat-port, 2026-12-18)
#
# What goes where (source = $APP/supabase/functions/_shared/):
#   ark-orders/{acts,befriend,parse,gate,resolve,store,turn,mentions,can-be-seen,kept-offers,order-offers}.ts, order-acts.json  -> src/lib/ask-animaldex/ark-orders/   (slug.ts is the edge's: the web has the slug in its packet)
#   ark-bond.ts (the Bond diary: its Orders, practice and friendship rows) -> src/lib/ask-animaldex/ark-bond.ts   (two import specifiers rewritten; lane web-chat-port)
#   ark-together-chain.ts (friends together: the help chain, which ark-bond.ts imports) -> src/lib/ask-animaldex/ark-together-chain.ts
#   ark-self-recent.ts, ark-injuries.ts, ark-ecology/injury-effects.ts (lane FABLE-AWARENESS: `ark_my_recent`, its open injuries)
#                                          -> src/lib/ask-animaldex/{ark-self-recent,ark-injuries,ark-injury-effects}.ts
#   animal-order-words.ts, animal-order-lexicon.ts, animal-order-lexicon-*.ts -> src/lib/ask-animaldex/
#   safe-log.ts (what a log line may say of an error) -> src/lib/ask-animaldex/
#   lesson-answers.ts ("Your answers" on the card)                         -> src/lib/ask-animaldex/
#   call-order-read.ts (VOICE-CONTROL: the read of an order said on a call), typed-order-read.ts (the same for a typed message), reply-shape.ts -> src/lib/ask-animaldex/
#   ark-aware/{chat,seen,negotiate,strings}.ts (lane ARK-AWARE: what the person points at on screen, negotiation, the chat's chips; the
#                                          look's own modules (triggers, caps, guide, lesson, model) are the edge function's only) -> src/lib/ask-animaldex/ark-aware/
#   ark-will/*  (not the tests, not golden-roblox.json)                  -> src/ark-scene/will/        (the engine's own rules)
#   ark-ecology/{rng,temperament}.ts                                     -> src/ark-scene/ark-ecology/ (what ark-will/hash.ts imports)
#   src/ark-scene/ark-ecology/types.ts is NOT a copy: the engine's types.ts (95 KB, it imports the whole engine's types) is
#   not needed here, temperament.ts only reads {config.temperament} of a World and {id} of an Animal, so a small
#   stand-in with those two shapes is written (and kept by this script).
#
# The will engine's copy is NOT byte for byte: this repo's TypeScript is 4.9.5, which cannot read the Deno source's
# `.ts` import specifiers, `with { type: "json" }` or `export type *`. Three mechanical rewrites make it readable, nothing
# else changes, and src/ark-scene/will/PIN.json holds BOTH hashes (the web file's and the Deno source's); the test
# src/lib/ark-will-pin.test.ts undoes the rewrites and checks the source hash, so the copy can never drift from the source.
set -e

APP="${APP:-/Users/lennybeadle/AnimalDex-work/wt/orders-chat}"
WEB="${WEB:-$(cd "$(dirname "$0")/.." && pwd)}"
SRC="$APP/supabase/functions/_shared"
test -d "$SRC/ark-will" || { echo "no ark-will in $SRC"; exit 1; }

python3 - "$APP" "$WEB" <<'PY'
import hashlib, json, os, re, subprocess, sys

APP, WEB = sys.argv[1], sys.argv[2]
SRC = os.path.join(APP, "supabase/functions/_shared")


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def last_commit(rel: str) -> str:
    out = subprocess.run(["git", "-C", APP, "log", "-1", "--format=%h", "--", f"supabase/functions/_shared/{rel}"], capture_output=True, text=True)
    return out.stdout.strip() or "uncommitted"


def write(path: str, data: bytes) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if os.path.exists(path) and open(path, "rb").read() == data:
        return
    open(path, "wb").write(data)


# ---------------------------------------------------------------------------------------------------- the lib twins
ALIASES = [
    (re.compile(r"^ark-will/([\w-]+)\.ts$"), lambda m: f"@/ark-scene/will/{m.group(1)}"),
    (re.compile(r"^ark-orders/([\w-]+)\.ts$"), lambda m: f"@/lib/ask-animaldex/ark-orders/{m.group(1)}"),
    # (lane ARK-AWARE: the chat's pointing/negotiation modules, and the two engine files they read that the web carries under other names)
    (re.compile(r"^ark-aware/([\w-]+)\.ts$"), lambda m: f"@/lib/ask-animaldex/ark-aware/{m.group(1)}"),
    (re.compile(r"^ark-positions/positions\.ts$"), lambda m: "@/ark-scene/positions/positions"),
    (re.compile(r"^ark-ecology/search\.ts$"), lambda m: "@/ark-scene/senses"),
    (re.compile(r"^(animal-order-[\w-]+)\.ts$"), lambda m: f"@/lib/ask-animaldex/{m.group(1)}"),
    (re.compile(r"^(ark-chat-self|ark-chat-mention|ark-kin-activity|ark-bond|ark-together-chain)\.ts$"), lambda m: f"@/lib/ask-animaldex/{m.group(1)}"),
    # (lane FABLE-AWARENESS, 2026-12-22: what happened to the animal lately, and the injuries read it tells its open injuries from)
    (re.compile(r"^(ark-self-recent|ark-injuries)\.ts$"), lambda m: f"@/lib/ask-animaldex/{m.group(1)}"),
    (re.compile(r"^ark-ecology/injury-effects\.ts$"), lambda m: "@/lib/ask-animaldex/ark-injury-effects"),
    (re.compile(r"^safe-log\.ts$"), lambda m: "@/lib/ask-animaldex/safe-log"),
    (re.compile(r"^call-order-read\.ts$"), lambda m: "@/lib/ask-animaldex/call-order-read"),
    (re.compile(r"^trial-ask\.ts$"), lambda m: "@/lib/ask-animaldex/trial-ask"),
    (re.compile(r"^identity-private-matters\.ts$"), lambda m: "@/lib/ask-animaldex/private-matters"),
]


# What the live room's own code says of every kind: this repo generates both (scripts/ark-order-{seen,body}.mts) and the app carries copies.
# (The chat reads them through ark-orders/order-tables.ts, a file each repo has of its own: the app's is packed.)
FROM_THE_ROOM = ("order-seen.json", "order-body.json")


def alias_for(source_rel_dir: str, spec: str) -> str:
    """The web specifier for a relative `.ts` specifier of a file in `source_rel_dir` (relative to _shared/)."""
    target = os.path.normpath(os.path.join(source_rel_dir, spec))
    if os.path.basename(spec) in FROM_THE_ROOM:
        return f"@/ark-control/{os.path.basename(spec)}"
    if spec.endswith(".json"):
        return spec
    for rx, make in ALIASES:
        m = rx.match(target)
        if m:
            return make(m)
    raise SystemExit(f"no web location for import {spec!r} in {source_rel_dir!r} (resolves to {target}); extend ALIASES")


def lib_text(rel: str) -> bytes:
    text = open(os.path.join(SRC, rel), encoding="utf-8").read()
    rel_dir = os.path.dirname(rel)

    def swap(m):
        spec = m.group(2)
        if not spec.startswith("."):
            return m.group(0)
        return f'{m.group(1)}"{alias_for(rel_dir, spec)}"'

    text = re.sub(r'(from\s+)"([^"]+)"( with \{ type: "json" \})?', lambda m: (swap(m) if True else m.group(0)), text)
    text = text.replace(' with { type: "json" }', "")
    # (a type-only `import("./reach.ts")`: this repo's TypeScript 4.9.5 cannot read the extension; the web's reach.ts is its own twin)
    text = re.sub(r'(import\(")(\.{1,2}/[^"]+?)\.ts("\))', r"\1\2\3", text)
    header = (
        f"// Web twin of AnimalDex supabase/functions/_shared/{rel} (app commit {last_commit(rel)}). Written by scripts/sync-orders-from-app.sh:\n"
        "// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.\n"
    )
    return (header + text).encode("utf-8")


lib_files = {}
# (mentions: the @mention binding, the aimed order and the mention's lines; web-match-2 prompt-copy, 2026-12-19. Its `reach.ts` import is a
#  type only: the web's reach.ts is its own twin (web atlas), hand-adapted.)
for name in ["acts", "befriend", "parse", "gate", "resolve", "store", "turn", "mentions", "can-be-seen", "kept-offers", "order-offers", "chip-order", "survival-talk"]:
    lib_files[f"ark-orders/{name}.ts"] = f"src/lib/ask-animaldex/ark-orders/{name}.ts"
# What the person points at on their screen, and negotiation (lane ARK-AWARE, 2026-12-19): the chat's three steps and their words.
for name in ["chat", "seen", "negotiate", "strings"]:
    lib_files[f"ark-aware/{name}.ts"] = f"src/lib/ask-animaldex/ark-aware/{name}.ts"
# The Bond diary (lane web-chat-port): the diary's Orders facts, the practice line and the friendship rows. It was a hand copy; it is a sync now.
lib_files["ark-bond.ts"] = "src/lib/ask-animaldex/ark-bond.ts"
# Friends together (app 9717c9a58): the help chain's closed words and the chat's chain facts, which ark-bond.ts imports.
lib_files["ark-together-chain.ts"] = "src/lib/ask-animaldex/ark-together-chain.ts"
# What happened to it lately (lane FABLE-AWARENESS: the app's CHAT-ARK-MEMORY line `ark_my_recent`, which the web chat never had), with
# the two pure injury modules it reads its open injuries through.
lib_files["ark-self-recent.ts"] = "src/lib/ask-animaldex/ark-self-recent.ts"
lib_files["ark-injuries.ts"] = "src/lib/ask-animaldex/ark-injuries.ts"
lib_files["ark-ecology/injury-effects.ts"] = "src/lib/ask-animaldex/ark-injury-effects.ts"
# What a log line may say of an error (never its words): the synced modules above write theirs through it.
lib_files["safe-log.ts"] = "src/lib/ask-animaldex/safe-log.ts"
lib_files["animal-order-words.ts"] = "src/lib/ask-animaldex/animal-order-words.ts"
# VOICE-CONTROL (2026-12-22): the small read of an order said on a call (the route asks it; ark-chat.ts takes its answer).
lib_files["call-order-read.ts"] = "src/lib/ask-animaldex/call-order-read.ts"
# The owner, 26 December: a typed message is asked the same small question beside its turn read, and both answers are put together there.
lib_files["typed-order-read.ts"] = "src/lib/ask-animaldex/typed-order-read.ts"
# "Let's do a Trial together" is no order (both reads and the chat ask it).
lib_files["trial-ask.ts"] = "src/lib/ask-animaldex/trial-ask.ts"
# "Your answers": which message may be the answer to its lesson's question, and how it is kept.
lib_files["lesson-answers.ts"] = "src/lib/ask-animaldex/lesson-answers.ts"
# The same day: what a model hangs on its answer in a shape of its own (raw code under an answer) is never shown.
lib_files["reply-shape.ts"] = "src/lib/ask-animaldex/reply-shape.ts"
for f in sorted(os.listdir(SRC)):
    if re.fullmatch(r"animal-order-lexicon[\w-]*\.ts", f):
        lib_files[f] = f"src/lib/ask-animaldex/{f}"
for rel, dest in lib_files.items():
    write(os.path.join(WEB, dest), lib_text(rel))
# The generated catalog, byte for byte (the landing's own src/ark-control/order-acts.json is its source).
catalog = open(os.path.join(WEB, "src/ark-control/order-acts.json"), "rb").read()
write(os.path.join(WEB, "src/lib/ask-animaldex/ark-orders/order-acts.json"), catalog)
assert sha(catalog) == sha(open(os.path.join(SRC, "ark-orders/order-acts.json"), "rb").read()), \
    "the app's order-acts.json is not this repo's src/ark-control/order-acts.json: regenerate (npx tsx scripts/ark-order-acts.mts) and copy it to the app, or the other way round"
for name in FROM_THE_ROOM:
    assert open(os.path.join(WEB, "src/ark-control", name), "rb").read() == open(os.path.join(SRC, "ark-orders", name), "rb").read(), \
        f"the app's ark-orders/{name} is not this repo's src/ark-control/{name}: regenerate it here and copy it to the app"


# ------------------------------------------------------------------------------------------------ the will engine
def will_forward(text: str) -> str:
    # 1. relative `.ts` specifiers lose the extension; 2. JSON import attributes go; 3. `export type *` becomes `export *`.
    text = re.sub(r'(from\s+")(\.{1,2}/[^"]+?)\.ts(")', r"\1\2\3", text)
    text = re.sub(r'(import\(")(\.{1,2}/[^"]+?)\.ts("\))', r"\1\2\3", text)
    text = text.replace('.json" with { type: "json" }', '.json"')
    text = text.replace("export type * from", "export * from")
    return text


pin = {"files": {}}
will_dir = os.path.join(SRC, "ark-will")
copies = []
for f in sorted(os.listdir(will_dir)):
    # (the snapshot of every Ark kind's slug is for the app's generator and its coverage test: the web has no use for it)
    if f.endswith(".test.ts") or f == "golden-roblox.json" or f == "voyage-species-slugs.json":
        continue
    copies.append((os.path.join(will_dir, f), f"src/ark-scene/will/{f}", f"will/{f}"))
for f in ["rng.ts", "temperament.ts"]:
    copies.append((os.path.join(SRC, "ark-ecology", f), f"src/ark-scene/ark-ecology/{f}", f"ark-ecology/{f}"))
for source, dest, key in copies:
    raw = open(source, "rb").read()
    web = will_forward(raw.decode("utf-8")).encode("utf-8") if source.endswith(".ts") else raw
    write(os.path.join(WEB, dest), web)
    pin["files"][key] = {"web": sha(web), "source": sha(raw)}
# The stand-in for the engine's types.ts (see the header): only what temperament.ts reads.
write(os.path.join(WEB, "src/ark-scene/ark-ecology/types.ts"), b"""// Web stand-in for AnimalDex supabase/functions/_shared/ark-ecology/types.ts (95 KB, the whole engine's types). Written by
// scripts/sync-orders-from-app.sh: temperament.ts (copied byte for byte apart from its `.ts` specifier) only reads these two
// shapes, and the web only calls temperamentOf(id). Not pinned: it is not a copy.
export interface Animal {
  id: string;
}
export interface World {
  config: { temperament?: { flee: number; persist: number; roam: number; mate: number } | null };
}
""")
# (A file dropped from the app is dropped here too.)
for sub in ["will", "ark-ecology"]:
    d = os.path.join(WEB, "src/ark-scene", sub)
    if not os.path.isdir(d):
        continue
    for f in os.listdir(d):
        if f not in ("PIN.json",) and not (sub == "ark-ecology" and f == "types.ts") and f"{sub}/{f}" not in pin["files"]:
            os.remove(os.path.join(d, f))
pin = {
    "about": "The web's copy of the Ark will engine (AnimalDex supabase/functions/_shared/ark-will/) and the two ark-ecology files it imports "
             "(rng.ts, temperament.ts; the web's types.ts beside them is a small stand-in, not a copy). The web's TypeScript is 4.9.5, which cannot read the Deno "
             "source's `.ts` import specifiers, `with { type: \"json\" }` or `export type *`, so scripts/sync-orders-from-app.sh rewrites exactly "
             "those three things and nothing else; `web` is the hash of this repo's file, `source` the hash of the Deno source. "
             "src/lib/ark-will-pin.test.ts undoes the rewrites and checks both. Change the source in AnimalDex, then re-run the script and commit.",
    "source": {"repo": "lennybeadle/animaldex", "branch": "orders-will / orders-chat", "path": "supabase/functions/_shared/ark-will/",
               "commit": last_commit("ark-will")},
    "files": pin["files"],
}
write(os.path.join(WEB, "src/ark-scene/will/PIN.json"), (json.dumps(pin, indent=2) + "\n").encode("utf-8"))
print(f"orders twin: {len(lib_files)} lib modules, {len(pin['files'])} will/ecology files (will commit {pin['source']['commit']})")
PY

# The app's Deno tests of the pure modules, ported to node:test (mechanical rewrites only).
python3 "$WEB/scripts/port-orders-tests-from-app.py" "$APP" "$WEB"
