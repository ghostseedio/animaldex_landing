/**
 * Every animal on the Ark opens its own chat, in the panel and by its link. The Ark knows an animal by the name of its 3D
 * model, the website by its page name; so for each model name this asks what the panel and the link ask. Which animal a
 * model is, is in data/ark/behaviour-profiles.json. The lookups are the real ones; only the network is stood in for.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import arkStats from "@/ark-scene/species-stats.json";
import chatEntries from "@/data/ark-chat-entries.json";
import chatNames from "@/data/ark-chat-names.json";
import taken from "@/data/ark-chat-taken.json";
import {arkChatName} from "@/lib/ark-chat-name";
import {arkTalkHref} from "@/lib/ark-selection-extras";

process.env.SUPABASE_URL = "https://testref.supabase.co";
process.env.SUPABASE_ANON_KEY = "anon-key";
delete process.env.ADEX_SEO_SSG_NO_REMOTE;

const stub = (name: string, exports: unknown) => {
    const id = require.resolve(name);
    require.cache[id] = {id, filename: id, loaded: true, exports} as unknown as NodeModule;
};
stub("server-only", {});
stub("next/headers", {cookies: () => ({getAll: () => [], get: () => undefined, set() {}}), headers: () => new Headers()});

/** The catalogue as far as these lookups read it: the animals without a page, by id, and nothing written about them. */
const withoutPage = new Map(Object.entries(chatEntries.entries).map(([slug, [id, name]]) => [id, {
    species_profile_id: id, animaldex_number: 1007, display_name: name, animal_name: name, scientific_name: "Testus testus",
    normalized_identity_key: slug.replace(/-/g, "_"), landing_page_slug: null, catalog_status: "active", identity_kind: "breed"
}]));
let requests: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    assert.equal(url.host, "testref.supabase.co", `an unexpected request: ${url}`);
    requests.push(url.pathname);
    const table = url.pathname.split("/").at(-1);
    const page = url.searchParams.get("landing_page_slug");
    const row = withoutPage.get((url.searchParams.get("species_profile_id") ?? "").replace("eq.", ""));
    // The Talk page's catalogue has to hold somebody, or it is read again for every name.
    const rows = table !== "species_catalog_v1" ? []
        : page === "not.is.null" ? [{landing_page_slug: "red-fox", display_name: "Red Fox"}]
            : page && Object.keys(taken).includes(page.replace("eq.", "")) ? [{landing_page_slug: page.replace("eq.", ""), display_name: "Another animal"}]
                : row ? [row] : [];
    return new Response(JSON.stringify(rows));
}) as typeof fetch;

const {buildAskSpeciesGrounding} = require("@/data/ask-grounding") as typeof import("@/data/ask-grounding");
const {getArkChatSpecies} = require("@/data/ark-chat-species") as typeof import("@/data/ark-chat-species");
const {getResolvedSpeciesBySlug} = require("@/data/database-species-pages") as typeof import("@/data/database-species-pages");
const {resolveTalkPage} = require("@/data/talk-animals") as typeof import("@/data/talk-animals");

const profiles = new Map((JSON.parse(readFileSync("data/ark/behaviour-profiles.json", "utf8")) as {profiles: Array<{slug: string; id: string; name: string}>}).profiles
    .map((profile) => [profile.slug, profile]));
/** The list of models in the files, and those the table has from the Ark itself. */
const models = Array.from(new Set([...Object.keys(arkStats.species), ...Object.keys(chatNames.names)])).sort();
const REFRESH = "Run `npm run refresh:ark-chat-names`, or name them here.";

/** A plant that was taken out of the catalogue: there is no animal to talk to. */
const WITHOUT_A_CHAT = ["venus-flytrap"];

/** Who answers for these is their kind: looks that are hidden in the catalogue, and four chats that always opened so. */
const AS_THEIR_KIND: Record<string, string> = {
    "african-lion": "Lion",
    "albino-ball-python": "Ball Python",
    "american-curl-cat": "Domestic Cat",
    "domestic-cat-ginger-tabby": "Domestic Cat",
    "domestic-cat-grey": "Domestic Cat",
    "domestic-cat-grey-tabby": "Domestic Cat",
    "domestic-cat-tuxedo": "Domestic Cat",
    "domestic-cat-white": "Domestic Cat",
    "eastern-tiger-swallowtail-caterpillar": "Eastern Tiger Swallowtail",
    "egyptian-spiny-tailed-lizard": "Spiny-tailed Lizard",
    "fruit-piercing-moth": "Common Fruit-piercing Moth",
    "grizzly-bear": "Brown Bear",
    "lutino-green-iguana": "Green Iguana",
    "mini-lop": "Mini Lop Rabbit",
    "village-dog-black": "Domestic Dog",
    "village-dog-black-tan": "Domestic Dog",
    "village-dog-brown": "Domestic Dog",
    "village-dog-fawn": "Domestic Dog",
    "village-dog-white": "Domestic Dog",
    "village-dog-white-tan": "Domestic Dog"
};

test("every animal on the Ark answers as itself in the panel", async () => {
    const without: string[] = [];
    const asAnother: Record<string, string> = {};
    for (const model of models) {
        const animal = await buildAskSpeciesGrounding(arkChatName(model), {withDynamics: false});
        const profile = profiles.get(model);
        if (!animal) without.push(model);
        else if (profile && animal.speciesProfileId !== profile.id && animal.name.toLowerCase() !== profile.name.toLowerCase()) asAnother[model] = animal.name;
    }
    assert.deepEqual(without, WITHOUT_A_CHAT, `Models without a chat: ${without.join(", ")}. ${REFRESH}`);
    assert.deepEqual(asAnother, AS_THEIR_KIND, `A chat opens as another animal. ${REFRESH}`);
});

test("its link opens the same animal's chat", async () => {
    const animalOf = async (slug: string) => (await getResolvedSpeciesBySlug(slug) ?? await getArkChatSpecies(slug))?.slug ?? null;
    const wrong: string[] = [];
    for (const model of models) {
        let page = await resolveTalkPage(arkTalkHref(model).replace("/talk/", ""));
        if (page.kind === "redirect") page = await resolveTalkPage(page.slug);
        const opened = page.kind === "catalog" || page.kind === "species" ? await animalOf(page.slug) : null;
        if (!opened || opened !== await animalOf(arkChatName(model))) wrong.push(model);
    }
    assert.deepEqual(wrong, WITHOUT_A_CHAT, `Links without the animal's chat: ${wrong.join(", ")}. ${REFRESH}`);
});

test("a chat that opened under the model's name keeps it, and with it its thread", async () => {
    const moved: string[] = [];
    for (const model of models) if (arkChatName(model) !== model && await getResolvedSpeciesBySlug(model)) moved.push(model);
    assert.deepEqual(moved, [], `Their threads are kept as species:<name>. ${REFRESH}`);
    const panel = readFileSync("src/components/ark/ark-talk-chat.tsx", "utf8");
    const names = panel.match(/const slug = .*;/g) ?? [];
    assert.equal(names.length, 3, "the animal's own chat, your own animal's and its kind's");
    for (const name of names) assert.match(name, /arkChatName\(/);
});

test("an animal without a page answers from its catalogue entry, and from nothing that only says that it is empty", async () => {
    const dog = await buildAskSpeciesGrounding("golden-retriever");
    assert.equal(dog?.name, "Golden Retriever");
    assert.equal(dog.speciesProfileId, chatEntries.entries["golden-retriever"][0]);
    assert.deepEqual([dog.summary, dog.habitat, dog.nativeRange, dog.identification, dog.behaviorTraits], [null, null, null, [], []]);
});

test("the pages of other animals stay theirs, and a made-up name costs no read", async () => {
    for (const [model, name] of Object.entries(taken)) {
        assert.equal(arkTalkHref(model, "id"), `/id/talk/${name}`);
        assert.equal((await resolveTalkPage(model)).kind, "catalog");
        assert.equal(await getArkChatSpecies(model), null);
    }
    requests = [];
    assert.equal(await getArkChatSpecies("no-such-animal"), null);
    assert.deepEqual(requests, []);
});
