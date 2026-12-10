import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";

/**
 * The motto rule (owner, 2026-12-10): "Every animal has a lesson." is the ONLY tagline, slogan and sign-off.
 * Feature descriptions may still describe features; the slots below are the slogan slots, so they carry the
 * motto and nothing else. The Indonesian bundle uses its existing translation of the line.
 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const MOTTO = {en: "Every animal has a lesson.", id: "Setiap hewan punya pelajaran."};

test("every tagline and slogan slot in the site bundles is the motto, and nothing else", () => {
    for (const lang of ["en", "id"] as const) {
        const bundle = JSON.parse(read(`src/data/locales/${lang}.json`));
        const motto = MOTTO[lang];
        const slots: Record<string, unknown> = {
            "nav.description": bundle.nav.description,
            "home.tagline": bundle.home.tagline,
            "home.heroTalkAccent": bundle.home.heroTalkAccent,
            "landing.hero.slogan": bundle.landing.hero.slogan,
            "account.welcomeHeadline": bundle.account.welcomeHeadline,
            "pages.about.tagline": bundle.pages.about.tagline,
            "branding type sample": findKey(bundle, "brandingTypeDisplaySample")
        };
        for (const [slot, value] of Object.entries(slots)) assert.equal(value, motto, `${lang}: ${slot}`);
        assert.equal(findKey(bundle, "brandingTypeDisplaySubSample"), undefined, `${lang}: the branding page has no second tagline sample`);
        assert.equal(typeof findKey(bundle, "brandingMottoLabel"), "string", `${lang}: the branding page labels the motto`);
        // The default meta description may describe the app, but the motto closes it.
        assert.ok(bundle.meta.description.endsWith(motto), `${lang}: meta.description ends with the motto`);
    }
});

test("the web manifest, the default share card and the generated cards say the motto, not another line", () => {
    const manifest = JSON.parse(read("public/site.webmanifest"));
    assert.equal(manifest.description, MOTTO.en);
    const cards = read("src/lib/og/og-cards.ts");
    assert.match(cards, /title: "Every animal has a lesson\.",/);
    assert.doesNotMatch(cards, /Talk to animals\. Every animal/);
    assert.doesNotMatch(cards, /subtitle: "Every animal has a lesson\. It answers/);
    const html = read("scripts/og-default/og.html");
    assert.match(html, /Every animal<br>has a lesson\./);
    assert.doesNotMatch(html, /Talk to animals|Each answers from its own Power/);
    const svg = read("public/images/og-animaldex-v2.svg");
    assert.match(svg, />Every animal has a lesson\.</);
    assert.doesNotMatch(svg, /Discover what animals can teach you|Every encounter is a chance/);
});

test("no retired tagline survives anywhere a slogan goes", () => {
    const retired = [/Discover what animals can teach you/i, /Pemindai hewan AI dan aplikasi koleksi satwa liar/];
    for (const path of ["src/data/locales/en.json", "src/data/locales/id.json", "public/site.webmanifest", "src/lib/og/og-cards.ts", "src/lib/og/static-og-cards.ts"]) {
        for (const pattern of retired) assert.doesNotMatch(read(path), pattern, `${path}: ${pattern}`);
    }
});

/** The first value stored under `key` anywhere in the bundle. */
function findKey(node: unknown, key: string): unknown {
    if (!node || typeof node !== "object") return undefined;
    const record = node as Record<string, unknown>;
    if (key in record) return record[key];
    for (const value of Object.values(record)) {
        const found = findKey(value, key);
        if (found !== undefined) return found;
    }
    return undefined;
}
