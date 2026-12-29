import {test} from "node:test";
import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import {join} from "node:path";
import {closedSeoRedirectPath} from "./closed-seo-namespaces";
import publishedSeoSlugs from "../data/published-seo-slugs.json";
import animalPages from "../data/published-seo-animal-pages.json";
import lessonPages from "../data/published-seo-lesson-pages.json";
import oldAnimalNames from "../data/old-animal-names.json";
import renamedSpecies from "../data/renamed-species-slugs.json";
import {isCollapsedEnglishDetailPath, matchCollapsedIdDetailPath} from "./english-detail-routes";
import {collectOldAnimalNames} from "./old-animal-names";
import {analyticsEventParameters} from "./analytics";

// Oct 2026 Search Console: 1,322 404s, mostly retired /qualities slugs and
// lesson URLs that kept their catalog number. They now 308 to a live page.

test("retired qualities go to the hub, numbered animal and lesson slugs to their base", () => {
    assert.equal(closedSeoRedirectPath("/qualities/distinctive-design"), "/qualities");
    assert.equal(closedSeoRedirectPath("/id/qualities/acceleration"), "/id/qualities");
    const lesson = publishedSeoSlugs.lessons.find((slug) => !/-\d+$/.test(slug))!;
    assert.equal(closedSeoRedirectPath(`/animal-powers/${lesson}-1674`), `/animal-powers/${lesson}`);
    const animal = publishedSeoSlugs.animals.find((slug) => !/-\d+$/.test(slug))!;
    assert.equal(closedSeoRedirectPath(`/animals/${animal}-42`), `/animals/${animal}`);
    assert.equal(closedSeoRedirectPath("/animals/no-such-animal-at-all"), null);
    assert.equal(closedSeoRedirectPath(`/animals/${animal}`), null);
});


test("UI labels never reach GA4 as traffic-source parameters", () => {
    assert.deepEqual(analyticsEventParameters({source: "drawer", species: "cheetah", medium: "x"}), {ui_source: "drawer", species: "cheetah", ui_medium: "x"});
});

// getAbsoluteUrl(locale, path): a path passed as the only argument is read as
// the locale and comes out as "https://animals/lion", or throws on "/" (every
// /videos watch page 500'd on Oct 28 2026). The path is optional, so tsc allows it.
test("getAbsoluteUrl always gets a locale first", () => {
    const walk = (dir: string): string[] => readdirSync(dir, {withFileTypes: true}).flatMap((entry) =>
        entry.isDirectory() ? walk(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) && !entry.name.endsWith(".test.ts") ? [join(dir, entry.name)] : []);
    const misuse = walk(join(__dirname, "..")).flatMap((file) =>
        Array.from(readFileSync(file, "utf8").matchAll(/getAbsoluteUrl\((?:["'`]\/|path\)|articlePath\)|sourcePath\()/g), () => file));
    assert.deepEqual(misuse, []);
});

test("an animal's old address, the catalogue's own name for it, leads to the page it has now (Dec 2026)", () => {
    const taken = new Set([...publishedSeoSlugs.animals, ...Object.keys(renamedSpecies.redirects), ...renamedSpecies.removed]);
    const names = oldAnimalNames.names as Record<string, string>;
    // Made with the snapshots: run `npx tsx scripts/refreshRenamedSpeciesSlugs.mts` when this fails.
    assert.deepEqual(names, collectOldAnimalNames([...animalPages.entries, ...lessonPages.entries], taken));
    const pages = {animals: new Set(publishedSeoSlugs.animals), "animal-powers": new Set(publishedSeoSlugs.lessons)};
    for (const [old, now] of Object.entries(names)) {
        assert.ok(!pages.animals.has(old), `${old} is a page of its own`);
        for (const [asked, other] of [["animals", "animal-powers"], ["animal-powers", "animals"]] as const) {
            if (pages[asked].has(old)) continue;
            assert.ok(pages[asked].has(now) || pages[other].has(now), `${old} leads to ${now}, which is no page`);
            assert.equal(closedSeoRedirectPath(`/${asked}/${old}`), `/${pages[asked].has(now) ? asked : other}/${now}`);
        }
    }
    assert.equal(closedSeoRedirectPath("/animals/python-regius"), "/animals/ball-python");
    assert.equal(closedSeoRedirectPath("/animal-powers/death-s-head-hawkmoth-1535"), "/animal-powers/deaths-head-hawkmoth");
    // One name for two animals, or a name the catalogue made up for itself, leads nowhere.
    const page = (slug: string, normalizedIdentityKey: string) => ({slug, normalizedIdentityKey});
    assert.deepEqual(collectOldAnimalNames([page("a-frog", "frog"), page("b-frog", "frog"), page("c-frog", "frog_capture_1"), page("d-frog", "rana_d"), page("e-frog", "taken_frog"), page("f-frog", "f_frog")], new Set(["taken-frog"])), {"rana-d": "d-frog"});
});

test("video pages are English: the Indonesian address leads there, and no link offers it (Dec 2026)", () => {
    for (const path of ["/videos", "/videos/blog/wolf-symbolism", "/videos/you_vs/lion", "/videos/ark/first-night"]) {
        assert.equal(isCollapsedEnglishDetailPath(path), true, path);
        assert.deepEqual(matchCollapsedIdDetailPath(`/id${path}`), {family: "videos", englishPath: path});
    }
    assert.equal(matchCollapsedIdDetailPath("/id/videos/")?.englishPath, "/videos");
    // The pages of players' clips are there in both languages; other addresses are not touched.
    for (const path of ["/videos/ark-moment/7d7bdda9", "/videos/card-video/7d7bdda9", "/videos/blog", "/videos-of-cats", "/videos/blog/a/b"]) {
        assert.equal(isCollapsedEnglishDetailPath(path), false, path);
        assert.equal(matchCollapsedIdDetailPath(`/id${path}`), null, path);
    }
});

test("a picture's address in the page data carries no language (Dec 2026)", () => {
    const app = join(__dirname, "../app");
    for (const file of readdirSync(app, {recursive: true}) as string[]) {
        if (!file.endsWith(".tsx")) continue;
        assert.doesNotMatch(readFileSync(join(app, file), "utf8"), /\b(image|logo|contentUrl|thumbnailUrl): ?\[?getAbsoluteUrl\(/, file);
    }
});
