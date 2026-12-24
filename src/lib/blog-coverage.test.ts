import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {type CoveragePage, coveringPage, ideaSearches, searchMeaning} from "@/lib/blog-generator/coverage";
import {isWritableQuery} from "@/lib/blog-generator/search-console-topics";
import {LESSON_TOPICS, nextLessonTopic, nextSeoTopic, SEO_TOPICS} from "@/lib/blog-generator/seo-topics";
import {buildStaticCatalog} from "@/lib/blog-generator/static-catalog";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (path: string) => readFileSync(join(repoRoot, path), "utf8");

// The pages that ship in the code. The daily writer's own posts live in the
// database, so nothing here is skipped because the writer already wrote it.
const site = buildStaticCatalog();
const row = (query: string) => ({query, impressions: 400, clicks: 4, position: 9.5, page: null});

/** Every search the daily writer published a post for between 15 Nov and Dec 2026, and our page that already answered it. */
const WRITTEN_ANYWAY: Array<[string, string]> = [
    ["what is the strongest animal in the world", "/tier-list/strongest-animals"],
    ["smartest animals in the world", "/tier-list/smartest-animals"],
    ["honey badger vs snake", "/comparisons/honey-badger-vs-snake"],
    ["most powerful animal in the world", "/tier-list/strongest-animals"],
    ["most intelligent animals", "/tier-list/smartest-animals"],
    ["what is the strongest animal", "/tier-list/strongest-animals"],
    ["what is the smartest animal in the world", "/tier-list/smartest-animals"],
    ["jaguar vs leopard", "/comparisons/leopard-vs-jaguar"],
    ["leopard vs jaguar", "/comparisons/leopard-vs-jaguar"],
    ["top 25 ugliest animals", "/tier-list/ugliest-animals"],
    ["what is the most dangerous animal in the world", "/tier-list/most-dangerous-animals"],
    ["top 1 strongest animal in the world", "/tier-list/strongest-animals"],
    ["strongest land animal", "/tier-list/strongest-animals"],
    ["dangerous animals in the world", "/tier-list/most-dangerous-animals"],
    ["honey badger vs wolverine", "/comparisons/honey-badger-vs-wolverine"],
    ["jaguar vs tiger", "/comparisons/tiger-vs-jaguar"],
    ["the most dangerous animal in the world", "/tier-list/most-dangerous-animals"],
    ["what is the smartest animal", "/tier-list/smartest-animals"],
    ["top 10 smartest animals", "/tier-list/smartest-animals"],
    ["ugliest animals in the world", "/tier-list/ugliest-animals"],
    ["ugliest animal in the world", "/tier-list/ugliest-animals"],
    ["polar bear vs hippo", "/comparisons/hippopotamus-vs-polar-bear"],
    ["most dangerous animals in the world", "/tier-list/most-dangerous-animals"]
];

test("every search the writer repeated is skipped, for the list or matchup that already answers it", () => {
    for (const [search, href] of WRITTEN_ANYWAY) {
        assert.equal(coveringPage(search, site)?.href, href, search);
        assert.equal(isWritableQuery(row(search), site), false, search);
    }
});

test("real gaps still pass", () => {
    for (const search of ["how do bees choose a new home", "do squirrels remember where they bury nuts", "how do hermit crabs change shells"]) {
        assert.equal(coveringPage(search, site), null, search);
        assert.equal(isWritableQuery(row(search), site), true, search);
    }
});

test("a narrower search than any page of ours is a gap, not a repeat", () => {
    for (const search of ["most dangerous animals in australia", "strongest animal for its size", "loudest animal in the world", "snow leopard vs jaguar", "why do lions roar"]) {
        assert.equal(coveringPage(search, site), null, search);
    }
});

test("searches are compared by meaning: order, wording and everyday names do not matter", () => {
    const same = (...searches: string[]) => assert.equal(new Set(searches.map(searchMeaning)).size, 1, searches.map((search) => `${search} = ${searchMeaning(search)}`).join("; "));
    same("strongest animal", "what is the strongest animal in the world", "top 1 strongest animal", "most powerful animal", "strongest animals on Earth ranked");
    same("leopard vs jaguar", "jaguar vs leopard", "difference between leopard and jaguar", "who would win a jaguar or a leopard", "Jaguars versus Leopards: who wins?");
    same("polar bear vs hippo", "hippopotamus vs polar bear", "can a polar bear beat a hippo");
    same("smartest animal after humans", "most intelligent animals", "animal with the highest IQ");
    same("deadliest animal to humans", "most dangerous animals", "animal that kills the most people");
    same("strongest bite", "animals with the strongest bite force");
    assert.notEqual(searchMeaning("strongest animal"), searchMeaning("strongest bite"));
    assert.equal(searchMeaning("the"), null);
});

test("species pages and existing posts count too", () => {
    assert.equal(coveringPage("what is a cheetah", site)?.href, "/animals/cheetah");
    assert.equal(coveringPage("how smart are crows", site)?.href, "/blog/what-makes-crows-so-intelligent");
    const post: CoveragePage = {kind: "blog", title: "Why Do Lions Roar? Lionesses Are Counting the Voices", href: "/blog/why-do-lions-roar-lionesses-count-voices", slug: "why-do-lions-roar-lionesses-count-voices"};
    assert.equal(coveringPage("why do lions roar", [post])?.href, post.href);
});

test("the queued topics are checked the same way, and the next open one is taken", () => {
    const post: CoveragePage = {kind: "blog", title: "How Fast Is a Peregrine Falcon? 389 km/h, Then It Stops", href: "/blog/how-fast-is-a-peregrine-falcon", slug: "how-fast-is-a-peregrine-falcon"};
    assert.equal(nextLessonTopic(new Set())?.id, LESSON_TOPICS[0].id);
    assert.equal(nextLessonTopic(new Set(), [post])?.id, LESSON_TOPICS[1].id);
    const agree: CoveragePage = {kind: "blog", title: "Wild Dogs Vote by Sneezing. Your AI Just Votes Yes.", href: "/blog/ai-that-doesnt-just-agree-with-you", slug: "ai-that-doesnt-just-agree-with-you"};
    assert.equal(nextSeoTopic(new Set(), [agree])?.id, SEO_TOPICS[1].id);
    assert.deepEqual(ideaSearches({title: "Jaguar vs Tiger: Can the Cat That Bites Skulls Win?", primaryKeyword: "jaguar vs tiger"}), ["jaguar vs tiger", "Jaguar vs Tiger"]);
});

test("every topic source of the writer goes through the check, and it writes nothing when our posts cannot be read", () => {
    const source = read("src/lib/blog-generator/auto-generate.ts");
    assert.match(source, /LANES\[lane\]\(catalog\.items\)/);
    assert.match(source, /if \(!catalog\.postsLoaded\) return \{ok: true, acted: false/);
    assert.match(source, /coveringPage\(ideaSearches\(topic\.idea\), pages\)/);
    for (const key of ["lessonTopic", "seoTopic", "guideTopic", "gscQuery"]) assert.match(source, new RegExp(`writtenTopics\\("${key}"\\), pages\\)`), key);
    // The topic Claude picks for a focus (the last fallback, and the Search Console lane's own brief).
    assert.match(read("src/lib/blog-generator/jobs.ts"), /coveringPage\(ideaSearches\(candidate\), catalog\.items\)/);
});
