import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";

test("embed: the sound button sits at the end side (logical inset), so in right-to-left it moves clear of the app's close button", () => {
    const html = readFileSync("public/ark/embed.html", "utf8");
    const rules = html.match(/[^\n}]*#ark-sound\s*\{[^}]*\}/g) ?? [];
    assert.ok(rules.length >= 2, "the button's rules");
    for (const rule of rules) assert.ok(!/(^|[\s;{])(right|left)\s*:/.test(rule), `no physical side: ${rule}`);
    assert.ok(rules.some((rule) => /^\s*#ark-sound\s*\{[^}]*inset-inline-end:\s*calc\(10px \+ env\(safe-area-inset-right\)\)/.test(rule)));
    assert.ok(rules.some((rule) => /\[dir="rtl"\]\s*#ark-sound\s*\{[^}]*inset-inline-end:\s*calc\(10px \+ env\(safe-area-inset-left\)\)/.test(rule)));
    // The embed sets dir from the app's language for the four right-to-left languages.
    assert.ok(/RTL = \/\^\(ar\|he\|iw\|fa\|ur\)/.test(html));
});

test("embed: no request for icon art the bucket does not hold (UI clean-up 12-05: a 400 and a console error on every load)", async () => {
    const html = readFileSync("public/ark/embed.html", "utf8");
    // The read's noIcon entries are a slug or [slug, file]: an alias asks for its file, a slug with no art for nothing.
    assert.match(html, /var entry = \[\]\.concat\(body\.noIcon\[n\]\);\s*iconless\[entry\[0\]\] = entry\[1\] \|\| "";/);
    assert.match(html, /iconUrl: function \(slug\) \{ return iconFor\(slug\); \}/);
    // The panel and card (ark-ui.js) are told too, at mount and on each read.
    assert.match(html, /if \(noIcon && ui\.noIcon\) ui\.noIcon\(noIcon, Object\.keys\(spokenFor\)\);\s*ui\.snapshot\(shown \|\| snapshot\);/);
    assert.match(html, /if \(ui && ui\.noIcon\) ui\.noIcon\(noIcon, Object\.keys\(spokenFor\)\);/);
    assert.match(readFileSync("src/ark-scene/embed-ui/embed-ui-entry.tsx", "utf8"), /noIcon: \(list, aboard = \[\]\) => \{\s*noteArkIcons\(list, aboard/);
    // The same rule in the bundle's own module: an alias asks for its file.
    const {noteArkIconless, arkIconUrl} = await import("@/ark-scene/placeholder-icon");
    noteArkIconless([["domestic-pigeon", "rock-pigeon"], "no-art-kind"]);
    assert.match(arkIconUrl("domestic-pigeon"), /rock-pigeon/);
    assert.match(arkIconUrl("no-art-kind"), /^data:image\/svg/);
    noteArkIconless([]);
});
