import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {hostCover} from "@/ark-scene/runtime/camera";

const html = readFileSync("public/ark/embed.html", "utf8");
const BOTTOM = /env\(safe-area-inset-bottom, 0px\)\s*\+\s*var\(--ark-inset-bottom, 0px\)/;

test("embed: ?insetTop / ?insetBottom become the --ark-inset-* variables (whole px, 0 to 400, anything else 0)", () => {
    assert.ok(/:root\s*\{[^}]*--ark-inset-top:\s*0px;[^}]*--ark-inset-bottom:\s*0px;/.test(html), "defaults of 0");
    const fn = html.match(/function insetPx\(name\) \{[\s\S]*?\n {2}\}/)?.[0];
    assert.ok(fn, "the parser");
    assert.ok(/setProperty\("--ark-inset-top", insetPx\("insetTop"\)\)/.test(html));
    assert.ok(/setProperty\("--ark-inset-bottom", insetPx\("insetBottom"\)\)/.test(html));
    const parse = (query: string) => vm.runInNewContext(`var params = new URLSearchParams(${JSON.stringify(query)}); ${fn}; insetPx("insetTop")`, {URLSearchParams}) as string;
    assert.equal(parse("insetTop=52"), "52px", "the iOS panel's");
    assert.equal(parse("insetTop=52.6"), "53px");
    assert.equal(parse(""), "0px");
    assert.equal(parse("insetTop=-20"), "0px");
    assert.equal(parse("insetTop=abc"), "0px");
    assert.equal(parse("insetTop=9000"), "400px");
    assert.equal(parse("insetTop=1px;color:red"), "0px", "never CSS from the query");
});

test("embed: the top overlays keep clear of the safe area and the host's top inset, in both directions", () => {
    const sound = html.match(/^\s*#ark-sound\s*\{[^}]*\}/m)?.[0] ?? "";
    assert.ok(/top:\s*calc\(10px \+ env\(safe-area-inset-top\) \+ var\(--ark-inset-top, 0px\)\)/.test(sound), sound);
    // Right to left only moves the button's side (runtime's layout test); its top is the same rule.
    assert.ok(!/\[dir="rtl"\]\s*#ark-sound\s*\{[^}]*top:/.test(html));
    const bars = readFileSync("src/ark-scene/live/bars-view.ts", "utf8");
    assert.ok(/top: "calc\(10px \+ env\(safe-area-inset-top, 0px\) \+ var\(--ark-inset-top, 0px\)\)"/.test(bars));
    const height = bars.match(/maxHeight: "[^"]*"/)?.[0] ?? "";
    for (const part of ["env(safe-area-inset-top, 0px)", "var(--ark-inset-top, 0px)", "env(safe-area-inset-bottom, 0px)", "var(--ark-inset-bottom, 0px)"]) {
        assert.ok(height.includes(`- ${part}`), `the panel's height leaves ${part} out: ${height}`);
    }
    assert.ok(!/\b(top|bottom): "\d+px"/.test(bars), "no bare pixel top or foot");
});

test("embed: the foot overlays (the log, the reset button) keep clear of the home indicator and the host's bottom inset", () => {
    const log = readFileSync("src/ark-scene/live/log-view.ts", "utf8");
    assert.ok(BOTTOM.test(log.match(/ARK_BOTTOM_CLEAR = "[^"]*"/)?.[0] ?? ""));
    // (The log's foot is that clear plus the guide bar's height (0 where there is none: the embed has none): `arkLogBottom`.)
    assert.ok(/bottom: arkLogBottom\(false\)/.test(log));
    const layout = readFileSync("src/lib/ark-guide-bar-layout.ts", "utf8");
    assert.ok(BOTTOM.test(layout.match(/const clear = "[^"]*"/)?.[0] ?? ""), "the log's foot keeps clear of the home indicator and the host's inset");
    assert.ok(/insetInlineStart: "12px"/.test(log), "the start side, logical: right in right-to-left");
    const ui = readFileSync("src/ark-scene/runtime/ui.ts", "utf8");
    assert.ok(BOTTOM.test(ui.match(/RESET_BOTTOM = "[^"]*"/)?.[0] ?? ""));
    assert.ok(/bottom: RESET_BOTTOM/.test(ui));
    assert.ok(/next > 0 \? `\$\{12 \+ next\}px` : RESET_BOTTOM/.test(ui), "over a tap band the band keeps the safe area; without one the button does");
    assert.ok(/insetInlineEnd: "12px"/.test(ui), "the end side, logical");
});

test("the app's panel (ark:inset): the watched animal keeps a clear part of the view, however high the panel", () => {
    assert.equal(hostCover(0, 270, 844), 0);
    assert.equal(hostCover(200, 270, 844), 200);
    for (const bottom of [473, 740, 4000]) assert.ok(844 - 270 - hostCover(bottom, 270, 844) >= 100, `${bottom}`);
    assert.ok(hostCover(4000, 9000, 300) >= 0);
    assert.ok(/message\.type === "ark:inset"/.test(html));
    assert.equal((html.match(/if \([^\n]*panelHides\(\)\)/g) ?? []).length, 2, "nothing to see it in, in either view: not played, still owed");
    assert.ok(/if \(hostVisible && raisedFor\) \{\s*raise\(raisedFor\)/.test(html), "shown: what covers the top is measured again");
    assert.ok(/if \(id && called && target\.called\) target\.called\(id, called\)/.test(html), "the person's own name comes with any choice of it");
    assert.ok(/stepEntranceDepth\(now\);/.test(readFileSync("src/ark-scene/index.ts", "utf8")), "a swimmer's view keeps to its depth");
    assert.ok(/raise\(null\)/.test(html), "another animal: the plain framing again");
});

test("the app's panel (ark:inset): the animal the app opened the Ark on is framed clear of it, however high it is", () => {
    assert.equal(hostCover(0, 270, 844), 0);
    assert.equal(hostCover(200, 270, 844), 200);
    for (const bottom of [473, 740, 4000]) assert.ok(844 - 270 - hostCover(bottom, 270, 844) >= 100, `${bottom}`);
    assert.ok(hostCover(4000, 9000, 300) >= 0);
    const raise = html.match(/function raise\(id\) \{[\s\S]*?\n {2}\}/)?.[0];
    assert.ok(raise);
    const told = vm.runInNewContext(`var told = [], mounting = null, raisedFor = null, hostBottom = 489, scene = {setHostInset: function (b, t) { told.push([b, t]); }}; function hostTop() { return 147; } ${raise}; raise("wolf"); raise(null); told`) as unknown;
    assert.deepEqual(JSON.parse(JSON.stringify(told)), [[489, 147], [0, 147]], "on its animal; not once another is chosen");
    assert.ok(/function seeIt\(target, message\) \{\s*var id = message\.id \|\| null;\s*raise\(id\);/.test(html), "counted before the camera sets off");
    assert.ok(/if \(raisedFor && animal && animal\.id !== raisedFor\) raise\(null\)/.test(html));
    assert.ok(/if \(hostVisible && raisedFor\) \{\s*raise\(raisedFor\)/.test(html), "shown: what covers the top is measured again");
});

test("an animal held for its arrival keeps its day, so the camera lands where it is and not at its home", () => {
    const scene = readFileSync("src/ark-scene/index.ts", "utf8");
    const held = scene.match(/if \(entry\.held \|\| entry\.act\?\.hidden\) \{[\s\S]*?continue;/)?.[0] ?? "";
    assert.ok(/selectedId === entry\.animal\.id \|\| followId === entry\.animal\.id/.test(held), "the chosen one alone: the rest cost nothing");
    assert.ok(held.indexOf("stepNow(entry, kept") >= 0 && held.indexOf("stepNow(entry, kept") < held.indexOf("entry.middle = null"), "stepped, still not drawn");
});

test("over the app's panel the view rests a little above the ground, so a standing animal's head is clear of its box", () => {
    const scene = readFileSync("src/ark-scene/index.ts", "utf8");
    const share = Number(scene.match(/const HOST_REST = ([\d.]+);/)?.[1]);
    // (Not so far up that its feet, or the ring round them, go behind the panel.)
    assert.ok(share >= 0.05 && share <= 0.12, `${share}`);
    assert.ok(/const rest = hostInset\.bottom > 0 && !diving && !underFresh/.test(scene), "only with the app's panel up, and not in the water");
});
