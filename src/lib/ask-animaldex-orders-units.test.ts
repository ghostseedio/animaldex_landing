// Web port of AnimalDex supabase/functions/_shared/ark-orders/ark-orders.test.ts (node:test; written by scripts/port-orders-tests-from-app.py: assert calls and import specifiers only).
import {loadOrderSpeciesSlug, orderAskFor, orderVocabularyFor, resetOrderSlugCache} from "@/lib/ask-animaldex/ark-orders-chat";
import assert from "node:assert/strict";
import test from "node:test";
import { actInVocabulary, VOCABULARY_MOST, vocabularyOf } from "@/lib/ask-animaldex/ark-orders/acts";
import { ordersAllowed, ownerOrdersGate, resetOrdersGateCache } from "@/lib/ask-animaldex/ark-orders/gate";
import { isKindName, resolveKind } from "@/lib/ask-animaldex/ark-orders/resolve";
import { orderRequestId, putAct, putParams, putSlug } from "@/lib/ask-animaldex/ark-orders/store";
import { speciesSlugs } from "@/ark-scene/will/species";
import { buildOrder } from "@/lib/ask-animaldex/ark-orders/turn";

test("vocabulary: at most 40 ids, no duplicates, its own acts first, only what its body allows", () => {
  for (const slug of ["sea-otter", "african-lion", "plains-zebra", "emperor-penguin", "european-hedgehog", "aardvark", "goldfish"]) {
    const v = vocabularyOf(slug);
    if (!v) continue;
    assert.ok(v.ids.length > 5 && v.ids.length <= VOCABULARY_MOST, `${slug}: ${v.ids.length}`);
    assert.deepEqual(new Set(v.ids).size, v.ids.length, slug);
    assert.ok(v.line.split(", ").length === v.ids.length, slug);
  }
  const otter = vocabularyOf("sea-otter")!;
  assert.deepEqual(otter.ids[0], "shell_tool");
  // The kind's own word stands in for the fixed one.
  assert.deepEqual(otter.stands.groom, "groom_self");
  assert.ok(otter.ids.includes("groom_self") && !otter.ids.includes("groom"));
  assert.ok(!otter.ids.includes("go_to_water"));
  // A fish is not offered what its body cannot do (a land animal's roll, a climb, a flight).
  const fish = vocabularyOf("goldfish");
  if (fish) {
    for (const act of ["climb", "fly", "roll", "dig"]) assert.ok(!fish.ids.includes(act), `a goldfish is offered ${act}`);
    assert.ok(fish.ids.includes("swim"));
  }
  // A kind the will engine has no row for is asked nothing.
  assert.deepEqual(vocabularyOf("no-such-animal"), null);
  assert.deepEqual(vocabularyOf(null), null);
});

test("an act the model names is the animal's own id, or 'other'", () => {
  const otter = vocabularyOf("sea-otter")!;
  assert.deepEqual(actInVocabulary("Spin", otter), "spin");
  assert.deepEqual(actInVocabulary("go to", otter), "go_to");
  assert.deepEqual(actInVocabulary("groom", otter), "groom_self");
  assert.deepEqual(actInVocabulary("shell_tool", otter), "shell_tool");
  assert.deepEqual(actInVocabulary("preen_stretch", vocabularyOf("emperor-penguin")!), "preen_stretch");
  assert.deepEqual(actInVocabulary("moonwalk", otter), "other");
  assert.deepEqual(actInVocabulary(42, otter), "other");
  assert.deepEqual(actInVocabulary("", otter), "other");
});

test("names: a kind, a group word, a qualifier; the nearest kind wins; nonsense is nothing", () => {
  assert.deepEqual(resolveKind("brown bear")?.slug, "brown-bear");
  assert.deepEqual(resolveKind("the lion")?.name.toLowerCase().includes("lion"), true);
  assert.deepEqual(resolveKind("lions")?.name.toLowerCase().includes("lion"), true);
  assert.ok(resolveKind("bear")?.name.toLowerCase().endsWith("bear"));
  // Of several bears, one that lives where the animal does.
  assert.deepEqual(resolveKind("bear", "polar")?.name.toLowerCase().endsWith("bear"), true);
  assert.deepEqual(resolveKind("zzzzz"), null);
  assert.deepEqual(resolveKind(""), null);
  assert.deepEqual(resolveKind("x".repeat(200)), null);
  assert.ok(isKindName("polar bear"));
  assert.deepEqual(isKindName("river"), false);
  // Deterministic: the same word the same kind.
  assert.deepEqual(resolveKind("bear", "rainforest")?.slug, resolveKind("bear", "rainforest")?.slug);
  assert.ok(speciesSlugs().length > 2000);
});

test("names (lane will-tune): a bare group word means the plainest kinds of the main family, never the water bear or a sea lion", () => {
  // before: "bear" by a river was the water bear (a tardigrade), "lion" anywhere but the grassland the California sea lion
  for (const zone of [null, "river_lake", "farm_garden", "seashore", "grassland", "woodland"] as const) {
    assert.deepEqual(resolveKind("bear", zone)?.family, "Ursidae", `bear in ${zone}`);
    assert.deepEqual(resolveKind("lion", zone)?.slug, "african-lion", `lion in ${zone}`);
    assert.deepEqual(resolveKind("lions", zone)?.slug, "african-lion");
  }
  assert.deepEqual(resolveKind("bear", "polar")?.slug, "polar-bear");
  assert.deepEqual(resolveKind("bear", "rainforest")?.slug, "sun-bear");
  // an exact name still wins
  assert.deepEqual(resolveKind("water bear")?.slug, "water-bear");
  assert.deepEqual(resolveKind("sea lion")?.family, "Otariidae");
  assert.deepEqual(resolveKind("california sea lion")?.slug, "california-sea-lion");
});

test("the order for the judge: target and predator resolved to kinds, count and place kept", () => {
  const order = buildOrder({ act: "fight", verb: "go fight", target: "brown bear", count: 3, tone: "harmful", from: "read" }, "rainforest");
  assert.deepEqual(order.target_kind, "brown-bear");
  assert.deepEqual(order.target?.slug, "brown-bear");
  assert.deepEqual(order.count, 3);
  assert.deepEqual(order.tone, "harmful");
  const warn = buildOrder({ act: "warn_group", claim: { kind: "danger", predator: "african lion" }, tone: "kind", from: "words" }, null);
  assert.ok(warn.claim?.predator?.includes("lion"));
  // A warning is always a claim of danger; a "go" with nowhere said is a wander.
  assert.deepEqual(buildOrder({ act: "warn_group", tone: "kind", from: "read" }, null).claim, { kind: "danger" });
  assert.deepEqual(buildOrder({ act: "go_to", tone: "neutral", from: "read" }, null).act, "explore");
  assert.deepEqual(buildOrder({ act: "go_to", place: "water", tone: "neutral", from: "read" }, null).place, "water");
  // A name the engine does not know is kept as written, never invented into a kind.
  const odd = buildOrder({ act: "fight", target: "the moon", tone: "neutral", from: "words" }, null);
  assert.deepEqual(odd.target, undefined);
  assert.deepEqual(odd.target_kind, "the moon");
});

test("the gate: the database's word, cached a minute per account, false on anything unreadable", async () => {
  resetOrdersGateCache();
  let calls = 0;
  const admin = (data: unknown, error: { message: string } | null = null) => ({
    rpc: (fn: string, args: Record<string, unknown>) => {
      calls++;
      assert.deepEqual(fn, "ark_orders_allowed");
      assert.ok(typeof args.p_user === "string");
      return Promise.resolve({ data, error });
    },
  });
  assert.deepEqual(await ordersAllowed(admin(true), "u1", 1000), true);
  assert.deepEqual(await ordersAllowed(admin(false), "u1", 2000), true, "cached within the minute");
  assert.deepEqual(calls, 1);
  assert.deepEqual(await ordersAllowed(admin(false), "u1", 70_000), false);
  assert.deepEqual(await ordersAllowed(admin(true, { message: "boom" }), "u2", 70_000), false);
  assert.deepEqual(await ordersAllowed(admin("true"), "u3", 70_000), false);
  assert.deepEqual(await ordersAllowed(admin(true), null), false);
  assert.deepEqual(await ordersAllowed({ rpc: () => Promise.reject(new Error("down")) }, "u4", 70_000), false);
});

test("the slug: the Ark's own model slug, else the packet's, cached; the question the read is asked", async () => {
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

test("the put's shapes: act ids, slugs, params (closed keys), and a request id that is a uuid", async () => {
  assert.deepEqual(putAct("defence.curl"), "defence_curl");
  assert.deepEqual(putAct("Spin"), "spin");
  assert.deepEqual(putAct("3d"), "other");
  assert.deepEqual(putSlug("Polar Bear!"), "polar-bear");
  assert.deepEqual(putSlug("???"), undefined);
  const params = putParams(buildOrder({ act: "fight", verb: "go   fight\n the bear please do it now", target: "polar bear", count: 99, place: "water", tone: "harmful", from: "read" }, null));
  assert.deepEqual(Object.keys(params).sort(), ["count", "place", "raw_verb", "target_kind", "tone"]);
  assert.deepEqual(params.tone, "harmful");
  assert.deepEqual(putParams(buildOrder({ act: "go_to_biome", biome: "the snowy biome!", tone: "neutral", from: "read" }, null)).biome, "the snowy biome");
  assert.deepEqual(params.count, 50);
  assert.deepEqual(params.target_kind, "polar-bear");
  assert.ok(String(params.raw_verb).length <= 40);
  assert.deepEqual(typeof (await orderRequestId("x")), "string");
  assert.deepEqual(await orderRequestId("x"), await orderRequestId("x"));
  assert.ok((await orderRequestId("x")) !== (await orderRequestId("y")));
});

test("the gate (lane will-tune): only the owner's own card thread; a visitor is never asked the order question", async () => {
  assert.deepEqual(await ownerOrdersGate(Promise.resolve(true), Promise.resolve("owner"), "owner"), true);
  assert.deepEqual(await ownerOrdersGate(Promise.resolve(true), Promise.resolve("owner"), "visitor"), false);
  assert.deepEqual(await ownerOrdersGate(Promise.resolve(false), Promise.resolve("owner"), "owner"), false);
  assert.deepEqual(await ownerOrdersGate(Promise.resolve(true), Promise.resolve(null), "owner"), false);
  assert.deepEqual(await ownerOrdersGate(Promise.resolve(true), Promise.reject(new Error("down")), "owner"), false);
  assert.deepEqual(await ownerOrdersGate(Promise.reject(new Error("down")), Promise.resolve("owner"), "owner"), false);
  assert.deepEqual(await ownerOrdersGate(Promise.resolve(true), Promise.resolve("owner"), null), false);
});
