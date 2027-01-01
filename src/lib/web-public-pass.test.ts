import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readdirSync, readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {resolveSpeciesBehaviorProfileForPage} from "@/data/species-behavior-lessons";
import {getCatalogSpeciesPower} from "@/lib/species-power";
import {CATALOG_ANIMAL_COUNT, formatAnimalCount, ROUNDED_ANIMAL_COUNT} from "@/lib/animal-count";
import {speciesTalkHref} from "@/lib/species-talk-href";
import {withIndefiniteArticle} from "@/data/blog/symbolism/_helpers";
import {animalsWorkPointBody, getAnimalsWorkPoints} from "@/data/animal-perspective";
import {getNativeRangeOverlayAssetPath, NATIVE_RANGE_WORLD_BASE_ASSET} from "@/data/native-range";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const readRepo = (...parts: string[]) => readFileSync(join(repoRoot, ...parts), "utf8");

test("a species page shows the Power Talk and the chat answer from, not its browse cluster (WEB-7)", () => {
    // The Talk catalog (species_catalog_v1.principle_name) calls these The Guard Who Stays,
    // Spring-Loaded Spine and Which Kind of Bad (Cunning and Memory Path until the new lessons
    // of 1 January 2027); the local clusters were Adaptability and Precision.
    assert.equal(getCatalogSpeciesPower("red-fox")?.name, "The Guard Who Stays");
    assert.equal(resolveSpeciesBehaviorProfileForPage("red-fox")?.principle, "The Guard Who Stays");
    assert.equal(resolveSpeciesBehaviorProfileForPage("cheetah")?.principle, "Spring-Loaded Spine");
    assert.equal(resolveSpeciesBehaviorProfileForPage("african-bush-elephant")?.principle, "Which Kind of Bad");
    // The cluster stays for grouping only.
    assert.ok(resolveSpeciesBehaviorProfileForPage("red-fox")?.browseCluster);
    // The Lion page stands for the catalog's African Lion: Keep No List on the page and in the chat.
    assert.equal(getCatalogSpeciesPower("lion")?.name, "Keep No List");
    assert.equal(resolveSpeciesBehaviorProfileForPage("lion")?.principle, "Keep No List");
    // A group page with no catalog profile keeps its local profile, as its chat does.
    assert.equal(getCatalogSpeciesPower("fox"), null);
});

test("one animal count, rounded for copy (WEB-29)", () => {
    assert.ok(CATALOG_ANIMAL_COUNT >= 2000);
    assert.equal(ROUNDED_ANIMAL_COUNT % 100, 0);
    assert.ok(ROUNDED_ANIMAL_COUNT <= CATALOG_ANIMAL_COUNT);
    assert.match(formatAnimalCount("en"), /^\d,\d00$/);
    assert.match(formatAnimalCount("id"), /^\d\.\d00$/);
    for (const file of [
        "src/app/[locale]/(composited)/(home)/page.tsx",
        "src/data/how-it-works.ts",
        "src/lib/og/static-og-cards.ts"
    ]) {
        assert.doesNotMatch(readRepo(file), /2[,.]500\+?/, `${file} should quote the shared count`);
    }
});

test("the header's Talk button talks to the animal on its own species page (JRN-5)", () => {
    assert.equal(speciesTalkHref("/animals/red-fox"), "/talk/red-fox");
    assert.equal(speciesTalkHref("/animals/red-fox/"), "/talk/red-fox");
    assert.equal(speciesTalkHref("/animals"), null);
    assert.equal(speciesTalkHref("/animals/red-fox/extra"), null);
    assert.equal(speciesTalkHref("/blog/owl-symbolism"), null);
});

test("no generic Ask AnimalDex launcher on public pages (WEB-8, DECISIONS §8)", () => {
    const surface = readRepo("src/components/ask-animaldex/ask-animaldex-surface.tsx");
    const en = JSON.parse(readRepo("src/data/locales/en.json"));
    assert.equal(en.askAnimalDex.launcher, "Talk to an animal");
    assert.equal(en.askAnimalDex.aboutAnimal, "Talking with {animal}");
    // The generic pill links to the picker, only where the header hides its own Talk button.
    assert.match(surface, /<Link href="\/talk"/);
    assert.match(surface, /className="xl:hidden"/);
    // And it never rests over something tappable.
    assert.match(surface, /coversTappable/);
    assert.match(surface, /elementsFromPoint/);
});

test("one lockup, and the chrome wordmark is retired from the UI (DECISIONS §5)", () => {
    for (const file of [
        "src/app/[locale]/(composited)/_components/header.tsx",
        "src/app/[locale]/(composited)/_components/header-menu.tsx",
        "src/app/[locale]/(composited)/_components/footer.tsx",
        "src/app/[locale]/talk/talk-sidebar.tsx"
    ]) {
        const source = readRepo(file);
        assert.match(source, /BrandLockup/, file);
        assert.doesNotMatch(source, /animaldex-logo-text\.webp/, file);
    }
    const lockup = readRepo("src/components/brand/brand-lockup.tsx");
    assert.match(lockup, /brand-word-animal">Animal</);
    assert.match(lockup, /brand-word-dex">Dex</);
});

test("the watermarks and renderers wear the flat lockup, not the retired chrome wordmark (3.4 brand)", () => {
    for (const file of [
        "src/app/[locale]/(composited)/ark/ark-moment-clip-button.tsx",
        "src/ark-scene/photo-mode.ts",
        "src/ark-scene/seen/index.ts",
        "src/lib/ark-clips/recorder.ts",
        "src/lib/content-video/runner.ts",
        "src/lib/social-content/render.tsx"
    ]) {
        const source = readRepo(file);
        assert.doesNotMatch(source, /animaldex-logo-text\.webp/, file);
        assert.match(source, /lockup-watermark\.webp/, file);
    }
});

test("articles say a/an correctly (WEB-30)", () => {
    assert.equal(withIndefiniteArticle("Owl"), "an Owl");
    assert.equal(withIndefiniteArticle("Eagle"), "an Eagle");
    assert.equal(withIndefiniteArticle("Elephant"), "an Elephant");
    assert.equal(withIndefiniteArticle("Wolf"), "a Wolf");
    assert.equal(withIndefiniteArticle("Unicorn Fish"), "a Unicorn Fish");
});

test("a card that shows a point's title does not repeat it in the body (WEB-43)", () => {
    const step = getAnimalsWorkPoints("en").find((point) => point.id === "step")!;
    assert.equal(animalsWorkPointBody(step), "Bring it a real problem and it gives you one Trial to try. Do it, and its lesson is yours.");
    const power = getAnimalsWorkPoints("en").find((point) => point.id === "power")!;
    assert.equal(animalsWorkPointBody(power), power.text);
});

test("side by side, not who would win, on the comparison page itself (WEB-9)", () => {
    const article = readRepo("src/app/[locale]/(composited)/comparisons/_components/comparison-article.tsx");
    assert.doesNotMatch(article, /Watch the battle/);
    assert.doesNotMatch(article, /winnerLabel=\{/);
    // Both animals are there to talk to.
    assert.match(article, /\{\[animalA, animalB\]\.map\(\(species\) => \([\s\S]*href=\{`\/talk\/\$\{species\.slug\}`\}/);
    const en = JSON.parse(readRepo("src/data/locales/en.json"));
    assert.equal(en.comparisons.sideBySideTitle, "{animalA} and {animalB}, side by side");
    assert.ok(!en.meta.keywords.some((keyword: string) => /Pokemon|Top Trumps|grading/i.test(keyword)));
});

test("people are captures: the human species page and lesson are published like any animal (owner, 2026-11-17)", async () => {
    const {isPublishedAnimalSlug, isPublishedLessonSlug} = await import("@/lib/published-seo-slugs");
    const {getPublishedEnglishAnimalStaticParams} = await import("@/lib/published-seo-page-data");

    assert.equal(isPublishedAnimalSlug("human"), true);
    assert.equal(isPublishedLessonSlug("human"), true);
    assert.ok(getPublishedEnglishAnimalStaticParams().some((param) => param.slug === "human"));
});

test("Back keeps what a reader typed, picked and unfolded", () => {
    const pages = "src/app/[locale]/(composited)";
    assert.match(readRepo(pages, "layout.tsx"), /<KeepPlace \/>/);
    // The router writes an address of its own on every Back, while the page before still stands: that is not a page left.
    assert.match(readRepo(pages, "_components/keep-place.tsx"), /if \(navigationType !== "replace"/);
    // A browser from before the Navigation API: the page is noted when a link is pressed.
    assert.match(readRepo(pages, "_components/keep-place.tsx"), /replaceState\(\{\.\.\.window\.history\.state, entry\}/);
    for (const file of [
        "(answers)/animal-powers/a-z/lesson-index-list.tsx",
        "animal-hybrids/animal-hybrid-grid.tsx",
        "animals/[slug]/species-detail-tabs.tsx",
        "legendary-earth-beasts/_components/legendary-earth-beasts-hub-grid.tsx",
        "locations/_components/locations-directory.tsx",
        "pokemon-animals/pokemon-animal-index.tsx",
        "qualities/qualities-library-client.tsx",
        "rankings/_components/ranking-table-view.tsx",
        "rankings/_components/tier-list-filters.tsx"
    ]) assert.match(readRepo(pages, file), /= useKept\(/, file);
});

test("Back brings the page back after a link to a place on it, and such a link opens the fold the place lies in", () => {
    // Next 13.5 passes over an entry of the browser's history without its state, and a plain `#` link makes one.
    const entries = readRepo("src/app/_components/jump-entries.tsx");
    assert.match(entries, /addEventListener\("hashchange", pass\)/);
    assert.match(entries, /if \(window\.history\.state \|\| pressedOn\?\.page !== page\(\)\) return;/);
    assert.match(entries, /window\.history\.replaceState\(\{\.\.\.pressedOn\.state, entry: undefined\}, ""\);/);
    for (const layout of ["src/app/[locale]/layout.tsx", "src/app/legal/layout.tsx"]) assert.match(readRepo(layout), /<JumpEntries \/>/, layout);
    // Gliding starts with the first press: always on, it carries a page that is loaded again off from the reader's spot.
    assert.match(entries, /document\.documentElement\.dataset\.glides = "";/);
    assert.deepEqual(readRepo("src/app/[locale]/_assets/globals.css").match(/^.*scroll-behavior: smooth.*$/gm), ["    html[data-glides] { scroll-behavior: smooth; }"]);
    // Pressed just now, the page glides to the place; after Back it stands where the reader left it.
    const keepPlace = readRepo("src/app/[locale]/(composited)/_components/keep-place.tsx");
    assert.match(keepPlace, /if \(!event\.state\) return showNamedPlace\(\);\n\s+cameBackTo = event\.state\.entry;/);
    assert.match(keepPlace, /if \(!was\) \{\n\s+showNamedPlace\(INSTANT\);\n\s+return goWhenItComes\(\);/);
    // While a fold slides open the browser cannot go to a place in it: such a fold opens at once.
    assert.match(keepPlace, /fold\.dataset\.atOnce = "";/);
    assert.match(readRepo("src/app/[locale]/_assets/globals.css"), /\.fold\[data-at-once\]::details-content \{ transition: none; \}/);
    // On Back to an address that names a place, Chrome goes to the place: put right in the next frame, before it is painted.
    assert.match(keepPlace, /if \(was\) requestAnimationFrame\(/);
    // The Ark's card links to a part of the animal's page that is drawn once its answer is in.
    assert.match(readRepo("src/components/animal-detail/system-dynamics/system-dynamics-section.tsx"), /if \(window\.location\.hash === "#system-dynamics" && window\.scrollY < window\.innerHeight\) place\.current\?\.scrollIntoView\(\);/);
});

/** The opening tag of every form in a public page, with the names of its fields. */
function publicForms(folder: string): {file: string; tag: string; fields: string[]}[] {
    return readdirSync(join(repoRoot, folder), {withFileTypes: true}).flatMap((entry) => {
        const path = `${folder}/${entry.name}`;
        if (entry.isDirectory()) return ["admin", "dev", "(authenticated)"].includes(entry.name) ? [] : publicForms(path);
        if (!entry.name.endsWith(".tsx")) return [];
        return readRepo(path).split(/<form\b/).slice(1).map((rest) => {
            const form = rest.split("</form>")[0];
            // (The tag ends at the first ">" that is no arrow.)
            return {file: path, tag: form.split(/(?<!=)>/)[0], fields: Array.from(form.matchAll(/\bname="([^"]+)"/g), ([, name]) => name)};
        });
    });
}

test("what a reader types for us alone never lands in the address, not even before the script has loaded", () => {
    const forms = ["src/app/[locale]", "src/components"].flatMap(publicForms);
    assert.ok(forms.length > 25, String(forms.length));
    // Sent without a method, a form writes its fields into the page's address, and the statistics read that.
    const quiet = forms.filter(({tag}) => /method="dialog"/.test(tag)).map(({file}) => file.split("/").pop());
    for (const file of ["nearby-wildlife-explorer.tsx", "support-search.tsx", "inline-ask-box.tsx", "merch-notify-form.tsx", "what-animal-quiz.tsx"]) assert.ok(quiet.includes(file), file);
    for (const {file, tag, fields} of forms) {
        if (/method="dialog"/.test(tag)) continue;
        // The checkout is drawn by the script itself, after "Buy" was pressed.
        if (file.endsWith("/shop-product-client.tsx")) continue;
        assert.deepEqual(fields.filter((field) => /mail|name|phone|line\d|city|post|place|message|question|birth/i.test(field)), [], file);
    }
    // Signing in loads a page of its own: the header knows the reader, and nothing of the visit before is left in memory.
    assert.match(readRepo("src/app/[locale]/(composited)/account/account-login-form.tsx"), /window\.location\.assign\(redirectTo\);/);
});

test("the framed parts of an article get the site's fonts from an address that lets a frame without an origin read them", async () => {
    const config: {
        headers: () => Promise<{source: string; headers: {key: string; value: string}[]}[]>;
        rewrites: () => Promise<{source: string; destination: string}[]>;
    } = createRequire(__filename)(join(repoRoot, "next.config.js"));
    const [, fonts] = readRepo("src/app/_components/rendered-code-frame.tsx").match(/^const FRAME_FONTS = "([^"]+)";$/m) ?? [];
    assert.deepEqual((await config.headers()).find(({source}) => source.startsWith(`${fonts}/`))?.headers, [{key: "Access-Control-Allow-Origin", value: "*"}]);
    assert.equal((await config.rewrites()).find(({source}) => source.startsWith(`${fonts}/`))?.destination, "/_next/static/media/:file");
});

test("a range drawing that changes gets a new address, or readers keep the old one for a week", () => {
    const folder = join(repoRoot, "public", "images", "native-range");
    const drawings = createHash("sha256");
    for (const file of readdirSync(folder).sort()) drawings.update(file).update(readFileSync(join(folder, file)));
    assert.equal(drawings.digest("hex").slice(0, 16), "886abc70773d32cb", "raise DRAWINGS in src/data/native-range.ts, then write the new number here");
    assert.match(NATIVE_RANGE_WORLD_BASE_ASSET, /\.svg\?v=2$/);
    assert.match(getNativeRangeOverlayAssetPath("north_america") ?? "", /range_north_america\.svg\?v=2$/);
});
