import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {askFieldAlone, type AskBarParts} from "@/lib/ask-animaldex/field-alone";

const PLAIN: AskBarParts = {
    talkTab: true, panel: false, gone: false, zoo: false, asleep: false, spent: false, ageCheck: false,
    strip: false, dictating: false, note: false, ideas: false, underLine: false
};

test("only the field at the foot of an animal's chat: it floats, with no background and no line", () => {
    assert.equal(askFieldAlone(PLAIN), true);
    // Anywhere but the Talk tab the bar keeps its place under the thread.
    assert.equal(askFieldAlone({...PLAIN, talkTab: false}), false);
});

test("any other words there keep the background, so words never lie on words", () => {
    for (const part of Object.keys(PLAIN) as (keyof AskBarParts)[]) {
        if (part !== "talkTab") assert.equal(askFieldAlone({...PLAIN, [part]: true}), false, part);
    }
});

test("the thread keeps room for the field, and the chat runs down behind the phone's tab bar", () => {
    const chat = readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8");
    assert.match(chat, /style=\{\{height: threadFoot\}\} data-testid="thread-foot"/);
    assert.match(chat, /observer\.observe\(bar, \{box: "border-box"\}\)/);
    // The field itself is opaque there.
    assert.match(chat, /rootBar \? "border-white\/15 bg-\[#161e1a\]"/);
    const frame = readFileSync("src/app/[locale]/(authenticated)/app/companions/companions-chat.tsx", "utf8");
    assert.match(frame, /"--chat-foot": "var\(--app-tabbar-h, 0px\)"/);
    assert.match(frame, /calc\(100dvh - \$\{top\}px\)/);
    // No words of the thread behind the tab bar's labels: it fades out under the field, by the bar's own height (none on a desktop).
    const fade = chat.slice(chat.indexOf("{fieldAlone ? (\n                    <div\n                        aria-hidden"), chat.indexOf('data-testid="thread-fade"'));
    assert.match(fade, /pointer-events-none absolute inset-x-0 bottom-0 z-10 h-\[calc\(var\(--chat-foot,0px\)\*1\.5\)\]/);
    assert.ok(chat.indexOf('data-testid="thread-fade"') < chat.indexOf('data-testid="ask-bar"'), "under the field, never over it");
    // What rests on the chat's foot stays above the tab bar.
    for (const file of ["src/components/companions/name-sheet.tsx", "src/components/ask-animaldex/animal-post-sheet.tsx", "src/components/ask-animaldex/ask-messenger.tsx"]) {
        assert.match(readFileSync(file, "utf8"), /pb-\[var\(--chat-foot,0px\)\]/, file);
    }
});
