import {test} from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {storePlatformFromUserAgent} from "./store-platform";
import {DEFAULT_THEME, THEME_STORAGE_KEY, themeBootScript} from "./theme";

function runBoot(stored: string | null, throws = false, navigator: {userAgent: string; maxTouchPoints?: number} | undefined = undefined, attribute = "data-theme") {
    const attributes: Record<string, string> = {};
    vm.runInNewContext(themeBootScript, {
        localStorage: {
            getItem: (key: string) => {
                if (throws) throw new Error("blocked");
                return key === THEME_STORAGE_KEY ? stored : null;
            }
        },
        ...(navigator ? {navigator} : {}),
        document: {documentElement: {setAttribute: (name: string, value: string) => { attributes[name] = value; }}}
    });
    return attributes[attribute];
}

test("the site is dark unless the reader chose light", () => {
    assert.equal(DEFAULT_THEME, "dark");
    assert.equal(runBoot(null), undefined);
    assert.equal(runBoot("dark"), undefined);
    assert.equal(runBoot("system"), undefined);
    assert.equal(runBoot("light"), "light");
});

test("blocked storage leaves the page dark instead of throwing", () => {
    assert.equal(runBoot("light", true), undefined);
});

test("the boot script names a phone's own store as lib/store-platform does, and none on a computer", () => {
    for (const [userAgent, maxTouchPoints] of [
        ["Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15", 5],
        ["Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)", 5],
        ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15", 5],
        ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15", 0],
        ["Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 Mobile", 5],
        ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143", 0]
    ] as Array<[string, number]>) {
        assert.equal(runBoot(null, false, {userAgent, maxTouchPoints}, "data-store") ?? null, storePlatformFromUserAgent(userAgent, maxTouchPoints), userAgent);
    }
    // Blocked storage takes nothing from it.
    assert.equal(runBoot(null, true, {userAgent: "Android"}, "data-store"), "google_play");
});
