import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {
    ADVICE_FATIGUE_HREF,
    AI_AND_SAFETY_HREF,
    ANIMAL_FREQUENCIES_HREF,
    ANIMAL_MAP_HREF,
    animalWisdomLinks,
    blogNavLink,
    ANIMAL_TRIALS_HREF,
    drawerExploreLinks,
    drawerExploreTitleKey,
    ARK_HREF,
    EARN_ON_ANIMALDEX_HREF,
    exploreAnimalLinks,
    FIND_YOUR_ANIMALS_HREF,
    footerColumns,
    footerLegalLinks,
    headerNavLinks,
    HOW_IT_WORKS_HREF,
    howItWorksNavLink,
    INSTAGRAM_WILDLIFE_ARCHIVE_HREF,
    LOCATIONS_HREF,
    PINNED_DRAWER_HREFS,
    productLinks,
    resourceLinks,
    START_COLLECTION_HREF,
    TALK_HREF,
    WEB_APP_HREF,
    WILDLIFE_GUIDES_HREF
} from "@/data/public-navigation";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function readRepo(...parts: string[]) {
    return readFileSync(join(repoRoot, ...parts), "utf8");
}

test("public navigation keeps existing SEO routes", () => {
    // The product menu, trimmed to exactly How it works · Talk to an animal · Get the app (R7, owner 2026-12-09).
    assert.deepEqual(productLinks.map((link) => link.href), [HOW_IT_WORKS_HREF, WEB_APP_HREF, START_COLLECTION_HREF]);
    assert.deepEqual(productLinks.map((link) => link.labelKey), ["howItWorks", "webApp", "getTheApp"]);
    assert.deepEqual(exploreAnimalLinks.map((link) => link.href), [
        "/animals",
        "/comparisons",
        "/tier-list",
        "/animal-hybrids",
        LOCATIONS_HREF,
        ANIMAL_MAP_HREF,
        WILDLIFE_GUIDES_HREF
    ]);
    // /talk-to-animals (a search landing for /talk) no longer sits beside the real Talk page (WEB-33).
    assert.deepEqual(animalWisdomLinks.map((link) => link.href), [
        "/animal-wisdom",
        "/animal-powers",
        "/qualities",
        ANIMAL_FREQUENCIES_HREF,
        ANIMAL_TRIALS_HREF,
        "/what-animal-am-i"
    ]);
    assert.deepEqual(resourceLinks.map((link) => link.href), [
        "/blog",
        "/animal-symbolism",
        "/support",
        "/contact",
        "/sponsor-a-challenge",
        "/branding"
    ]);
    assert.equal(START_COLLECTION_HREF, "/#download");
    assert.equal(TALK_HREF, "/talk");
    assert.equal(HOW_IT_WORKS_HREF, "/how-it-works");
    assert.equal(ADVICE_FATIGUE_HREF, "/advice-fatigue");
    assert.equal(INSTAGRAM_WILDLIFE_ARCHIVE_HREF, "/use-cases/import-instagram-wildlife-photos");

    // Retired from public navigation by an explicit product decision: Creator
    // Rewards is reachable by URL and in-page links only. The in-person pages
    // (/become-a-wildlife-guide, /wildlife-experiences) were removed and now
    // redirect to /wildlife-guides, which returned to Explore Animals in Oct 2026
    // once guides became virtual.
    const everyNavHref = [
        ...productLinks, ...exploreAnimalLinks, ...animalWisdomLinks, ...resourceLinks,
        ...headerNavLinks, ...footerColumns.flatMap((column) => column.links), ...footerLegalLinks
    ].map((link) => link.href);
    for (const retired of ["/become-a-wildlife-guide", "/wildlife-experiences", "/creator-rewards"]) {
        assert.ok(!everyNavHref.includes(retired), `${retired} should not be in public navigation`);
    }
});

test("the header's primary action opens the web app, with Get the app beside it (owner 12-11)", () => {
    const header = readRepo("src/app/[locale]/(composited)/_components/header.tsx");
    assert.match(header, /ctaHref=\{WEB_APP_HREF\}/);
    assert.match(header, /t\("webApp"\)/);
    assert.match(header, /secondaryCtaHref=\{START_COLLECTION_HREF\}/);
    // Desktop: the get-the-app outline comes before the lime web-app button.
    const getApp = header.indexOf("{getAppLabel}");
    const webApp = header.indexOf("href={WEB_APP_HREF}");
    assert.ok(getApp > -1 && webApp > getApp);
    assert.doesNotMatch(header, /meetYourFirstAnimal/);
    assert.equal(WEB_APP_HREF, "/app");
});

test("the header is The Ark · Browse animals · How it works, Get the app and Talk (R7), with the search hubs in the footer", () => {
    // Talk and Get the app are the header's two buttons; with How it works they are the product menu (R7, 2026-12-09).
    // The Ark leads (SEO lane S3, 2026-11-12: the world was in no navigation), then Find your animals.
    assert.deepEqual(headerNavLinks.map((link) => link.href), [ARK_HREF, FIND_YOUR_ANIMALS_HREF, HOW_IT_WORKS_HREF, "/shop"]);
    // Every product-menu entry is in the header once: the links in the nav, Talk and Get the app as its buttons.
    const header = readRepo("src/app/[locale]/(composited)/_components/header.tsx");
    for (const link of productLinks) {
        const inNav = headerNavLinks.some((nav) => nav.href === link.href);
        const asButton = (link.href === WEB_APP_HREF && /ctaHref=\{WEB_APP_HREF\}/.test(header)) || (link.href === START_COLLECTION_HREF && /secondaryCtaHref=\{START_COLLECTION_HREF\}/.test(header));
        assert.ok(inNav !== asButton, `${link.href} is in the header exactly once`);
    }
    assert.equal(FIND_YOUR_ANIMALS_HREF, "/animals"); // "Browse animals" opens the catalog (owner, 2026-11-27)
    for (const hub of ["/comparisons", "/tier-list", "/pokemon-animals", "/talk-to-animals", ADVICE_FATIGUE_HREF, "/use-cases", INSTAGRAM_WILDLIFE_ARCHIVE_HREF, EARN_ON_ANIMALDEX_HREF, "/what-animal-am-i", "/blog"]) {
        assert.ok(!headerNavLinks.some((link) => link.href === hub), `${hub} should not be in the header`);
    }
    // The pages stay live and in the footer: the search hubs most people arrive through.
    const footerHrefs = footerColumns.flatMap((column) => column.links).map((link) => link.href);
    for (const hub of ["/animals", ANIMAL_MAP_HREF, "/animal-powers", "/comparisons", "/tier-list", "/animal-hybrids", "/what-animal-am-i", HOW_IT_WORKS_HREF, ARK_HREF, "/ark/how-it-works", "/ark/food-chain", "/about"]) {
        assert.ok(footerHrefs.includes(hub), `${hub} should stay in the footer`);
    }
    assert.ok(!footerHrefs.includes("/talk-to-animals"), "one Talk entry in the footer");
    assert.equal(new Set(footerHrefs).size, footerHrefs.length, "the footer lists each page once");
    assert.ok(footerHrefs.length <= 18, "the footer is cut to essentials (13 with the lessons index, owner 12-14, plus the Ark's four and the animal map)");
    // The legal row carries the AI & safety page (SPEC 3.1).
    assert.deepEqual(footerLegalLinks.map((link) => link.href), ["/legal/privacy", "/legal/terms", "/legal/refunds", AI_AND_SAFETY_HREF]);
    assert.equal(AI_AND_SAFETY_HREF, "/legal/ai-and-safety");
});

test("header and footer consume the shared public navigation data", () => {
    const header = readRepo("src/app/[locale]/(composited)/_components/header.tsx");
    const footer = readRepo("src/app/[locale]/(composited)/_components/footer.tsx");
    assert.match(header, /headerNavLinks/);
    assert.match(header, /HeaderMobileNav/);
    assert.match(header, /drawerExploreLinks/);
    assert.match(footer, /footerColumns/);
    assert.match(footer, /footerLegalLinks/);
    assert.equal(footerColumns.length, 4);
});

test("nav labels match the published category names", () => {
    const en = JSON.parse(readRepo("src/data/locales/en.json"));
    // Oct 2026: the category is "Animal Wisdom" again (it no longer holds a
    // Lessons page), and Blog is "Articles". Lessons → Powers, Traits →
    // Qualities, Behaviours → Frequencies, Challenge Yourself → Trials.
    // Sentence case (DECISIONS §1, 2026-11-01); Power and Trials stay capitalised.
    assert.equal(en.nav.animalWisdom, "Animal wisdom");
    assert.equal(en.nav.footerGroups.wisdom, "Animal wisdom");
    assert.equal(en.nav.blog, "Articles");
    assert.equal(en.nav.animalsNav, "Animals");
    assert.equal(en.nav.discoverAnimalWisdom, "Lessons from animals");
    assert.equal(en.nav.animalPowers, "Animal lessons");
    assert.equal(en.nav.animalQualities, "Animal qualities");
    assert.equal(en.nav.animalFrequencies, "Animal frequencies");
    assert.equal(en.nav.animalTrials, "Animal Trials");
    assert.equal(en.nav.instagramWildlifeArchive, "Import from Instagram");
    assert.equal(en.nav.animalSymbolism, "Animal symbolism");
    assert.equal(en.nav.support, "Help center");
    assert.equal(en.nav.compareAnimals, "Side by side");
    assert.equal(en.nav.wildlifeGuides, "Wildlife guides");
    assert.equal(en.nav.talkToAnAnimal, "Talk to an animal");
    assert.equal(en.nav.getTheApp, "Get the app");
    assert.equal(en.nav.adviceFatigue, "Advice fatigue");
    assert.equal(en.nav.howItWorks, "How it works");
    assert.equal(en.nav.findYourAnimals, "Browse animals");
    assert.equal(en.nav.aiAndSafety, "AI & safety");
    assert.equal(en.nav.footerGroups.help, "Help");
    assert.equal(en.nav.footerGroups.product, "AnimalDex");
    assert.notEqual(en.nav.animalWisdom, "Animal Guide");

    // Every label key the navigation renders must exist in both locales.
    const id = JSON.parse(readRepo("src/data/locales/id.json"));
    const keys = [
        ...productLinks, ...exploreAnimalLinks, ...animalWisdomLinks, ...resourceLinks,
        ...headerNavLinks, howItWorksNavLink, ...footerColumns.flatMap((column) => column.links), ...footerLegalLinks
    ].map((link) => link.labelKey).concat(footerColumns.map((column) => column.titleKey.replace(/^footerGroups\./, "")));
    const label = (messages: {nav: Record<string, unknown> & {footerGroups: Record<string, unknown>}}, key: string) =>
        messages.nav[key] ?? messages.nav.footerGroups[key];
    for (const key of Array.from(new Set(keys))) {
        assert.equal(typeof label(en, key), "string", `en.nav.${key} is missing`);
        assert.equal(typeof label(id, key), "string", `id.nav.${key} is missing`);
    }
});

test("the phone's menu shows every link exactly once", () => {
    // The header's pages, then a few of the footer's; the web app, then Get the app beside the account, pinned at the foot.
    const drawerHrefs = [...headerNavLinks, ...drawerExploreLinks].map((link) => link.href).concat(PINNED_DRAWER_HREFS);
    assert.deepEqual(PINNED_DRAWER_HREFS, [WEB_APP_HREF, START_COLLECTION_HREF]);
    assert.equal(new Set(drawerHrefs).size, drawerHrefs.length);
    assert.ok(productLinks.some((link) => link.href === START_COLLECTION_HREF));
    assert.ok(productLinks.some((link) => link.href === WEB_APP_HREF));
    // Still reachable from the footer, the sitemap and in-page links, only not in the menu.
    for (const href of [LOCATIONS_HREF, ANIMAL_FREQUENCIES_HREF, ANIMAL_TRIALS_HREF, blogNavLink.href, ADVICE_FATIGUE_HREF, EARN_ON_ANIMALDEX_HREF, INSTAGRAM_WILDLIFE_ARCHIVE_HREF]) {
        assert.ok(!drawerHrefs.includes(href), `${href} left the menu`);
    }
    // Under the header's own links, quieter, four of the footer's pages by the same names (owner 2026-12-29: a few of them, not all).
    assert.deepEqual(drawerExploreLinks.map((link) => link.href), [ANIMAL_MAP_HREF, "/comparisons", "/animal-powers", "/tier-list"]);
    const footerLinks = footerColumns.flatMap((column) => column.links ?? []);
    for (const link of drawerExploreLinks) {
        assert.equal(footerLinks.find((other) => other.href === link.href)?.labelKey, link.labelKey, `${link.href} has one name`);
    }
    const header = readRepo("src/app/[locale]/(composited)/_components/header.tsx");
    assert.match(header, /topLinks=\{headerNavLinks\} exploreTitle=\{t\(drawerExploreTitleKey\(locale\)\)\} exploreLinks=\{drawerExploreLinks\}/);
    // In every language the heading and the links are all different words.
    for (const locale of ["en", "id"]) {
        const {nav} = JSON.parse(readRepo(`src/data/locales/${locale}.json`));
        const word = (key: string): string => key.split(".").reduce((node, part) => node[part], nav);
        const words = [drawerExploreTitleKey(locale), ...[...headerNavLinks, ...drawerExploreLinks].map((link) => link.labelKey)].map(word);
        assert.ok(words.every(Boolean), `${locale}: ${words}`);
        assert.equal(new Set(words.map((text) => text.toLowerCase())).size, words.length, `${locale}: ${words}`);
    }
});

test("the phone's menu is the browser's own dialog, in the page from the start, the web app pinned over Get the app and the account", () => {
    const menu = readRepo("src/app/[locale]/(composited)/_components/header-menu.tsx");
    const id = JSON.parse(readRepo("src/data/locales/id.json"));
    // Opened and closed by the browser, before any script has run; the click handlers are for a browser that cannot.
    assert.match(menu, /<dialog ref=\{menu\} id=\{MENU_ID\} closedby="any" aria-label=\{mobileNavigationLabel\}/);
    assert.match(menu, /commandfor=\{MENU_ID\}\s+command="show-modal"/);
    assert.match(menu, /commandfor=\{MENU_ID\}\s+command="close"/);
    assert.match(menu, /menu\.current\?\.showModal\(\)/);
    assert.match(menu, /menu\.current\?\.close\(\)/);
    assert.doesNotMatch(menu, /createPortal|role="dialog"|addEventListener|body\.style/);
    const pinned = menu.indexOf("href={ctaHref}");
    assert.ok(pinned > -1);
    assert.ok(menu.indexOf("href={secondaryCtaHref}") > pinned);
    assert.ok(menu.indexOf("{mobileAuth}", pinned) > menu.indexOf("href={secondaryCtaHref}"));
    assert.equal(id.nav.talkToAnAnimal, "Bicara dengan hewan");
    assert.equal(id.nav.getTheApp, "Unduh aplikasi");
});

test("a link opens the new page at its very top: smooth scrolling never outranks Next's own switch", () => {
    // Next writes scroll-behavior: auto on <html> while it changes the page. An !important rule keeps the page gliding,
    // and it comes to rest at the first block under the top bar, with the heading half hidden.
    const css = readRepo("src", "app", "[locale]", "_assets", "globals.css");
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, "").match(/scroll-behavior:[^;}]*/g) ?? [];

    assert.ok(rules.length > 0);
    assert.deepEqual(rules.filter((rule) => rule.includes("smooth") && rule.includes("!important")), []);
});

test("the language menu and the Ark's are the browser's own popovers", () => {
    for (const [file, name] of [["locale-toggle.tsx", "language-menu"], ["header-ark-section.tsx", "ark-menu"]]) {
        const source = readRepo(`src/app/[locale]/(composited)/_components/${file}`);
        assert.match(source, new RegExp(`popovertarget="${name}"`), file);
        assert.match(source, new RegExp(`id="${name}" popover="auto"`), file);
        assert.doesNotMatch(source, /addEventListener\("(pointerdown|keydown)"/, file);
    }
});
