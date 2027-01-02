import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import {caseAddresses, fetchLessonCase} from "@/lib/lesson-case";
import {originalAnimalSlug, originalLessonSlug} from "@/lib/same-animal-pages";

/** A page shows the case of its lesson, also where the lesson comes from an animal with another address in the catalogue. */

test("the case lies under the page's own address, or under that of the animal its lesson comes from", () => {
    assert.deepEqual(caseAddresses("lion"), ["lion", "african-lion"]);
    assert.deepEqual(caseAddresses("spiny-tailed-lizard"), ["spiny-tailed-lizard", "egyptian-spiny-tailed-lizard"]);
    assert.deepEqual(caseAddresses("wombat"), ["wombat", "common-wombat"]);
    assert.deepEqual(caseAddresses("cat"), ["cat", "domestic-cat"]);
    assert.deepEqual(caseAddresses("zebra-mongoose"), ["zebra-mongoose", "banded-mongoose"]);
    // An animal under its own name, and a page about a whole group: nobody else's case.
    for (const slug of ["goldfish", "common-wombat", "fox", "not-an-animal"]) assert.deepEqual(caseAddresses(slug), [slug]);
    // The address of the page, and the one it names as the original, stay what they are.
    for (const slug of ["lion", "wombat", "spiny-tailed-lizard"]) assert.deepEqual([originalAnimalSlug(slug), originalLessonSlug(slug)], [slug, slug]);
});

test("the lion's pages show the African lion's case as long as they have none of their own that can be drawn", async () => {
    const row = (slug: string, word: string, whole = true) => ({
        slug, animal_name: slug, word, sentence: "It does its part.",
        sections: whole ? {behavior: {blocks: [{id: "b1", clue: "Who leads", label: "Fact", text: "The same ones led again.", sources: []}]}} : {article: "the old form"}
    });
    const [realFetch, kept, asked] = [globalThis.fetch, {url: process.env.SUPABASE_URL, key: process.env.SUPABASE_ANON_KEY}, [] as string[]];
    let rows = [row("african-lion", "Keep no list")];
    Object.assign(process.env, {SUPABASE_URL: "https://cases.example", SUPABASE_ANON_KEY: "public"});
    globalThis.fetch = (async (input: string) => {
        const search = new URL(String(input)).searchParams;
        if (search.get("select") === "slug") return new Response(JSON.stringify(rows.map(({slug}) => ({slug}))));
        asked.push(search.get("slug")!);
        return new Response(JSON.stringify(rows.filter(({slug}) => search.get("slug")!.replace(/^(?:eq|in)\.\(?|\)$/g, "").split(",").includes(slug))));
    }) as typeof fetch;
    const shown = async (slug: string) => (await fetchLessonCase(slug, {revalidate: 60}))?.word ?? null;
    try {
        assert.equal(await shown("lion"), "Keep no list");
        assert.deepEqual(asked, ["eq.african-lion"], "a page without a row of its own asks for none");
        rows = [row("lion", "Old", false), row("african-lion", "Keep no list")];
        assert.equal(await shown("lion"), "Keep no list", "a row with a hole in it does not stand in the way");
        rows = [row("lion", "Its own"), row("african-lion", "Keep no list")];
        assert.equal(await shown("lion"), "Its own");
        rows = [row("common-wombat", "Nobody at the door"), row("red-fox", "The guard")];
        assert.deepEqual([await shown("wombat"), await shown("lion"), await shown("fox")], ["Nobody at the door", null, null]);
    } finally {
        globalThis.fetch = realFetch;
        for (const [name, value] of [["SUPABASE_URL", kept.url], ["SUPABASE_ANON_KEY", kept.key]] as const) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    }
});

test("every page, card and copy asks this way", () => {
    const filesIn = (folder: string): string[] => readdirSync(folder, {withFileTypes: true}).flatMap((one) => one.isDirectory() ? filesIn(join(folder, one.name)) : [join(folder, one.name)]);
    const direct = filesIn("src").filter((file) => /(?<!\.test)\.tsx?$/.test(file) && readFileSync(file, "utf8").includes("fetchAnimalCase("));
    assert.deepEqual(direct.sort(), ["src/lib/animal-cases-server.ts", "src/lib/lesson-case.ts"]);
});
