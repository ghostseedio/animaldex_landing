import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import test from "node:test";

/**
 * The /ark toolbar and left column (the owner's UI clean-up, coordinator 70's plan, 12-05): on the screen only the
 * island switch, sound and "More"; behind More, View (lighter view, lines, full screen, photo), Watch (Watch, Clip,
 * Lost / Alone / Endangered) and About the Ark (the site's Ark menu). No "On the prowl" chip (the log says it). The
 * left column holds the log and the notices that come and go: Watch and Clip show there only while they run.
 */
const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const DIR = "src/app/[locale]/(composited)/ark/";

test("on the screen: the islands, sound and More; the rest behind More, grouped", () => {
    const tools = read(`${DIR}ark-world-tools.tsx`);
    const withMore = tools.slice(tools.indexOf("    if (more) {"), tools.indexOf("    return (\n        <div className=\"pointer-events-none col-span-1", tools.indexOf("    if (more) {")));
    assert.match(withMore, /<IslandSwitch /);
    assert.match(withMore, /<SoundIcon /);
    assert.match(withMore, /<MoreMenu /);
    // Full screen is its own icon button between sound and More (the owner, 2026-12-18), not a row of the menu.
    assert.ok(withMore.indexOf("<SoundIcon ") < withMore.indexOf("{fullscreenButton}") && withMore.indexOf("{fullscreenButton}") < withMore.indexOf("<MoreMenu "), "sound, full screen, More");
    assert.doesNotMatch(withMore, /<LiteIcon|<CameraIcon|<FullscreenIcon|<LinesIcon/, "nothing else on the toolbar");
    const menu = tools.slice(tools.indexOf("function MoreMenu("), tools.indexOf("export function ArkWorldTools("));
    // The rows: a lazy chunk with the first opening (the page's first JS budget), the toolbar's icons handed in.
    assert.match(tools, /const ArkMorePanel = lazy\(\(\) => import\("@\/app\/\[locale\]\/\(composited\)\/ark\/ark-more-panel"\)\);/);
    assert.match(menu, /\{everOpen \? \(\n\s*<Suspense fallback=\{null\}>\n\s*<ArkMorePanel /);
    const panel = read(`${DIR}ark-more-panel.tsx`);
    assert.doesNotMatch(panel, /^import (?!type)[^\n]*ark-world-tools/m, "types only from the toolbar");
    const order = ["<Group title={t.view}>", "icons.lite", "icons.lines", "icons.camera", "<Group title={t.watch}>", "<EyeIcon", "<ClipIcon />", "{more.footer}", "{t.about}"].map((part) => panel.indexOf(part));
    assert.ok(order.every((at) => at > 0), `all in the menu: ${order}`);
    assert.deepEqual([...order].sort((a, b) => a - b), order, "in this order");
    assert.doesNotMatch(panel, /fullscreen/i, "full screen is not hidden in the menu");
    // Opaque and square (no blur over the world's glass, the square-design rule), closed by Esc and a press outside.
    assert.match(menu, /data-testid="ark-more-panel"\n\s*className="absolute [^"]*bg-\[#0e140e\]/);
    assert.doesNotMatch(menu.slice(menu.indexOf('data-testid="ark-more-panel"')), /rounded|backdrop-blur/);
    // On a phone a band across the screen, so it never runs off the edge; the button is its icon, "More" to a screen reader.
    assert.match(menu, /data-testid="ark-more-panel"\n\s*className="absolute inset-x-0 top-[^ ]+ [^"]* md:start-0 md:top-full /);
    assert.match(menu, /<span ref=\{box\} className="inline-flex shrink-0 md:relative">/);
    assert.match(menu, /aria-label=\{t\.label\}/);
    // Every button of the row is finger-sized on a phone.
    assert.equal(tools.match(/h-11 w-11 items-center justify-center rounded-full [^`]*md:h-9 md:w-9/g)?.length, 2);
    assert.match(menu, /event\.key !== "Escape"/);
    assert.match(menu, /addEventListener\("pointerdown", outside\)/);
});

test("the page: More filled, no prowl chip, Watch and Clip on the screen only while they run, the list's foot in the menu", () => {
    const view = read(`${DIR}ark-view.tsx`);
    assert.match(view, /more=\{\{\n\s*words: \{label: words\.more\?\.label \?\? "More", view: words\.more\?\.view \?\? "View", watch: words\.watch\?\.start \?\? "Watch", about: words\.seo\.aboutEyebrow\}/);
    assert.match(view, /footer: <ArkAboardFooter words=\{words\} locale=\{locale\} \/>/);
    assert.match(view, /about: \{href: aboutHref, onOpen: openArkMenu\}/);
    assert.match(view, /footer=\{false\}/);
    assert.doesNotMatch(view, /liveHunt|arkHuntLine/, "the On the prowl chip is gone");
    assert.match(view, /\{ready && !replay && !reducedMotion && watching \? \(\n\s*<button\n\s*type="button"\n\s*data-testid="ark-watch"/);
    assert.match(view, /clipAsk=\{clipAsk\}/);
    const clip = read(`${DIR}ark-moment-clip-button.tsx`);
    assert.match(clip, /\{ask !== undefined && !busy \? null : <button/);
    assert.match(clip, /if \(ask === undefined \|\| ask === asked\.current\) return;/);
    // The apps' embed keeps its own toolbar and the list's foot (no More there).
    const embed = read("src/ark-scene/embed-ui/embed-ui-entry.tsx");
    assert.doesNotMatch(embed, /more=|footer=\{false\}/);
    assert.match(read(`${DIR}ark-population-hud.tsx`), /\{footer \? <ArkAboardFooter words=\{words\} locale=\{locale\} \/> : null\}/);
});

test("About the Ark opens the site's Ark menu where its button shows, and a kept page takes the link's bar down", () => {
    const header = read("src/app/[locale]/(composited)/_components/header-ark-section.tsx");
    assert.match(header, /export function openArkMenu\(\): boolean \{\n\s*return opener\?\.\(\) \?\? false;/);
    assert.match(header, /if \(!box\.current \|\| box\.current\.offsetParent === null\) return false;/);
    assert.match(read(`${DIR}ark-more-panel.tsx`), /if \(more\.about\.onOpen\(\)\) event\.preventDefault\(\);/);
    assert.match(read("src/app/[locale]/_components/link.tsx"), /if \(event\.defaultPrevented && feedbackStartedByPointerRef\.current\) cancelNavigationFeedback\(\);/);
});

test("More and View in every Ark bundle, in its own language", () => {
    const en = JSON.parse(read("src/data/locales/en.json")).ark.more;
    assert.deepEqual(en, {label: "More", view: "View"});
    const files = ["src/data/locales/id.json", ...readdirSync(new URL("../../src/data/locales/ark/", import.meta.url)).map((name) => `src/data/locales/ark/${name}`)];
    assert.equal(files.length, 44);
    for (const file of files) {
        const more = JSON.parse(read(file)).ark.more;
        assert.ok(more?.label && more?.view, file);
        assert.notEqual(more.label, en.label, file);
        assert.notEqual(more.view, en.view, file);
    }
});

test("the reader's own animals: faces under the toolbar while nothing else is open, their own chunk, no words of their own", () => {
    const view = read(`${DIR}ark-view.tsx`);
    assert.match(view, /const ArkMineFaces = lazy\(\(\) => import\(/);
    assert.match(view, /\{ready && snapshot && showMineToggle && !selected && !herd && [^\n]*\? \(\n\s*<Suspense fallback=\{null\}>\n\s*<ArkMineFaces /);
    const faces = read(`${DIR}ark-mine-faces.tsx`);
    assert.match(faces, /filter\(\(animal\) => animal\.mine\)/, "never anyone else's");
    assert.match(faces, /aria-label=\{`\$\{animal\.name\}, \$\{words\.hud\.yours\}`\}/);
    assert.match(faces, /h-11 w-11/);
    assert.match(faces, /motion-reduce:transition-none/);
    // On a phone they step aside only while the list is open; the view is told, never a page-wide :has() (style work on every change).
    assert.match(view, /<ArkMineFaces className=\{listOpen \? "hidden md:flex" : "flex"\}/);
    assert.match(view, /onOpen=\{setListOpen\}/);
    assert.doesNotMatch(read("src/app/[locale]/_assets/globals.css"), /:has\(> \[data-testid="ark-animal-card"\]|body:has\(#ark-aboard/);
    // Under Ark Lite the 3D Ark's own controls are nobody's to tab through.
    assert.match(view, /\$\{liteShown \? "invisible" : ""\} pointer-events-none absolute inset-0 z-\[2\] grid/);
});
