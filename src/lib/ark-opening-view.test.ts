import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {OPENING_DEFAULT, openingStart} from "@/ark-scene/opening-light";
import {sunAzimuth, sunElevation} from "@/lib/ark-daylight";

// Lane LOOK brief 4 (coordinator 70, 2026-12-04): a phone newcomer's first seconds. The flight starts once the first
// frame is up (it played behind the poster), the home view fits the part the page's chrome leaves uncovered, and with
// the sun low the flight starts facing the light.

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const scene = read("src/ark-scene/index.ts");
const view = read("src/app/[locale]/(composited)/ark/ark-view.tsx");
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

test("with the sun low the opening starts facing it, a little to the side nearer home; high or at night as before", () => {
    let low = 0;
    for (let h = 0; h < 24; h += 0.25) {
        const start = openingStart(h, 0);
        const elevation = sunElevation(h);
        if (elevation < -3 || elevation > 20) {
            assert.deepEqual(start, {...OPENING_DEFAULT, facingLight: false}, `hour ${h}`);
            continue;
        }
        low++;
        assert.equal(start.facingLight, true);
        assert.equal(start.polar, 0.9);
        // Opposite the sun, 0.6 rad to one side.
        const off = Math.abs(wrap(start.azimuth - ((sunAzimuth(h) * Math.PI) / 180 + Math.PI)));
        assert.ok(Math.abs(off - 0.6) < 1e-9, `hour ${h}: ${off}`);
        // The side nearer home.
        const other = wrap(2 * ((sunAzimuth(h) * Math.PI) / 180 + Math.PI) - start.azimuth);
        assert.ok(Math.abs(wrap(start.azimuth)) <= Math.abs(other) + 1e-9, `hour ${h}`);
    }
    assert.ok(low > 0, "some hours have a low sun");
    assert.match(scene, /const start = openingStart\(hoursNow\(\), home\.azimuth\);\n\s+spherical\.set\(maxDistance \* 0\.98, start\.polar, start\.azimuth\);/);
});

test("the opening flight waits for the first frame (and a moment), and a touch first cancels it", () => {
    assert.match(scene, /const OPENING_AFTER_READY = 0\.35;/);
    assert.match(scene, /if \(openingPending && startedAt \/ 1000 - readyAt >= OPENING_AFTER_READY\) \{/);
    assert.match(scene, /openingPending = null;\n\s+opening = false;/);
});

test("the page's top chrome is reported to the scene; at home the view moves below it and backs out by the share covered", () => {
    assert.match(scene, /const coveredTop = \(\) => \(insetBottom > 0 \? 0 : Math\.min\(chromeTop, height \* 0\.45\)\);/);
    assert.match(scene, /const fit = height > 0 \? height \/ Math\.max\(height - coveredTop\(\), 1\) : 1;/);
    assert.match(scene, /: -coveredTop\(\);/);
    assert.match(scene, /setViewTop: \(topPixels(: number)?\) => \{/);
    // A negative inset is applied (it was cleared as "none"), and the runtime's bottom bar never goes below the screen.
    assert.match(scene, /if \(Math\.abs\(inset\) < 0\.5\) camera\.clearViewOffset\(\);/);
    assert.match(scene, /runtime\.drawnFrame\(startedAt, Math\.max\(inset, 0\)\);/);
    assert.match(scene, /inset: Math\.max\(insetTarget, 0\)/);
    // The page: where its notices column starts is where the chrome ends.
    assert.match(view, /<div ref=\{notesRef\} className="pointer-events-none col-span-2 row-start-3/);
    assert.match(view, /const top = \(\) => sceneRef\.current\?\.setViewTop\?\.\(notes\.offsetTop\);/);
});

test("on a phone the chrome is slim (at least 80% of the screen is world): one band row, one toolbar row, the loader a capsule at the foot", () => {
    const dir = "src/app/[locale]/(composited)/ark/";
    const intro = read(`${dir}ark-intro.tsx`);
    const tools = read(`${dir}ark-world-tools.tsx`);
    const hud = read(`${dir}ark-population-hud.tsx`);
    const loader = read(`${dir}ark-loader.tsx`);
    // The band: none over the world (the owner, 12-05: "this entire top bar could be put into the main menu"): the heading and
    // its line for crawlers and screen readers only, the figures and "How the Ark works" in the site's menu; no ticker.
    assert.match(intro, /ARK_INTRO_HEIGHT = "\[--ark-intro-h:0px\]"/);
    assert.match(intro, /<h1 id="ark-title" className="sr-only">\{words\.title\}<\/h1>/);
    assert.match(intro, /<ArkMenuFill title=\{words\.title\} how=\{words\.how\} howHref=\{howHref\} figures=\{figures\} \/>/);
    assert.doesNotMatch(intro, /figures\.map|ARK_TICKER_SLOT|id="ark-ticker"|<Link /);
    const header = read("src/app/[locale]/(composited)/_components/header.tsx");
    assert.match(header, /<HeaderArkButton \/>\s*<LocaleToggle/, "from xl up: a button beside the language switch");
    assert.match(header, /<HeaderArkSection \/>\s*<HeaderMobileNav/, "the phone drawer: the Ark's section first");
    const menu = read("src/app/[locale]/(composited)/_components/header-ark-section.tsx");
    assert.match(menu, /if \(!state\) return null;[\s\S]*if \(!state\) return null;/, "off the Ark, nothing in the menu");
    assert.match(menu, /return \(\) => setArkMenu\(null\);/, "leaving the Ark empties it");
    // Who is aboard folded beside the toolbar, under it only when open.
    assert.match(tools, /className="pointer-events-none col-span-1 row-start-1 flex/);
    // Open on a phone: rows 2 and 3 with the grid's height at most, so the list scrolls inside and its footer (Lost, Alone,
    // Endangered) stays on the screen (UI clean-up 12-05; it ran off the bottom in the apps' embed).
    assert.match(hud, /const place = open \? "-mx-3 md:mx-0 col-span-2 row-start-2 max-h-\[calc\(100svh-12\.5rem-var\(--ark-card-h,0px\)\)\] justify-self-stretch" : "col-start-2 row-start-1 justify-self-end";/);
    // (NIGHT-5, 12-23: there a band to both edges of the screen, solid; its one line is the total.)
    assert.match(hud, /flex-col overflow-hidden border-x-0 md:border-x md:w-\[19rem\]/);
    assert.doesNotMatch(hud, /subline/);
    assert.doesNotMatch(hud, /ARK_TICKER_SLOT|ArkHudTicker|createPortal/, "no ticker anywhere (gone from the embed too)");
    assert.doesNotMatch(read("src/ark-scene/embed-ui/embed-ui-entry.tsx"), /ARK_TICKER_SLOT|id="ark-ticker"/);
    // (This project's Tailwind makes no `max-md:` variants: phone first, md overrides.)
    assert.match(loader, /pointer-events-auto absolute bottom-3 left-3 flex .* md:static md:block md:w-full md:max-w-\[20rem\]/);
    for (const file of [intro, tools, hud, loader, view]) assert.doesNotMatch(file, /max-md:/);
});
