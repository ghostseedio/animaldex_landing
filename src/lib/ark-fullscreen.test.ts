import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import en from "@/data/locales/en.json";

/**
 * FULL SCREEN (owner via coordinator 70, 12-05): a toolbar button puts the world and its HUD alone on the screen (the
 * Fullscreen API on the world's section), or on an iPhone's Safari an immersive layout over the page's chrome with a
 * hint that the Home Screen app opens full screen. Not in the apps' embeds (full already); no F key (fly and land).
 */
const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const view = read("src/app/[locale]/(composited)/ark/ark-view.tsx");

test("the world's section goes full screen, and it holds the HUD: toolbar, card, herd band, steering", () => {
    assert.match(view, /world\.requestFullscreen\(\{navigationUI: "hide"\}\)/);
    assert.match(view, /document\.exitFullscreen\(\)/);
    assert.match(view, /addEventListener\("fullscreenchange", sync\)/);
    const section = view.indexOf("<section ref={worldRef}");
    const end = view.indexOf("</section>", section);
    for (const part of ["<ArkWorldTools", "<ArkAnimalCard", "<ArkHerdBand", "<practice.Host"]) {
        const at = view.indexOf(part, section);
        assert.ok(at > section && at < end, `${part} inside the full-screen section`);
    }
});

test("no element full screen (an iPhone): the immersive layout over the chrome, safe areas, the Home Screen hint", () => {
    assert.match(view, /\.catch\(\(\) => setFull\("immersive"\)\)/);
    assert.match(view, /else setFull\("immersive"\);/);
    assert.match(view, /full === "immersive" \? "fixed inset-0 z-\[80\] h-\[100dvh\]"/);
    assert.match(view, /env\(safe-area-inset-top\)/);
    assert.match(view, /\/iP\(hone\|od\|ad\)\/\.test\(navigator\.userAgent\) && !standalone/);
});

test("the button: the toolbar's, only where the page asks for it (never the apps' embeds); no F key", () => {
    assert.match(view, /fullscreen=\{\{on: Boolean\(full\), onToggle: toggleFull/);
    assert.doesNotMatch(read("src/ark-scene/embed-ui/embed-ui-entry.tsx"), /fullscreen=/);
    assert.doesNotMatch(view, /KeyF|key === "f"|key === "F"/);
    const words = (en as unknown as {ark: {fullscreen: Record<string, string>}}).ark.fullscreen;
    assert.deepEqual(Object.keys(words), ["label", "hint", "exit", "homeHint"]);
});
